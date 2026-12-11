import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Plus,
  Search,
  KeyRound,
  Trash2,
  FileUp,
  Pencil,
  CheckCircle2,
  X,
  Users,
  ClipboardList,
  Award,
  Megaphone,
  Ban,
  ShieldCheck,
  Loader2,
  Sparkles,
  Eye,
  TrendingUp,
  Download,
  Printer,
  Share2,
  Clock,
  ExternalLink,
  Send,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import type {
  Announcement,
  Exam,
  ExamAttempt,
  ExamQuestion,
  SentStudentReport,
  UserProfile,
} from "../types";
import {
  createAnnouncement,
  createExam,
  deleteAnnouncement,
  deleteAttempt,
  deleteExam,
  deleteUserRecord,
  listAllUsers,
  seedSampleDrivingExams,
  sendStudentReportToStudent,
  subscribeAllUsers,
  toggleUserBlocked,
  updateExam,
} from "../services/db";
import {
  createServerAnnouncement,
  createServerExam,
  deleteServerAnnouncement,
  deleteServerAttempt,
  deleteServerExam,
  deleteServerUserRecord,
  fetchAdminBootstrap,
  seedServerSampleExams,
  sendServerStudentReport,
  toggleServerUserBlocked,
  updateServerExam,
} from "../services/portalApi";
import { MarkingKeysModal } from "./MarkingKeysModal";
import { ManualExamBuilderModal } from "./ManualExamBuilderModal";
import { PdfUploadPreview } from "./PdfUploadPreview";
import {
  ConfigureExamWorkspaceModal,
  type CurriculumParameters,
} from "./ConfigureExamWorkspaceModal";
import {
  formatLastLoginDetails,
  formatLastSeenLabel,
  isStudentOnline,
} from "../utils/studentPresence";
import {
  buildStudentPerformanceReport,
  downloadStudentReportPdf,
  shareStudentReportOnWhatsApp,
  type StudentPerformanceReport,
} from "../utils/studentReportPdf";

interface AdminDashboardProps {
  user: UserProfile;
  exams: Exam[];
  attempts: ExamAttempt[];
  announcements: Announcement[];
  sentReports?: SentStudentReport[];
  isPhoneMode: boolean;
  hasFirebaseSession: boolean;
  serverToken?: string | null;
  initialStudents?: UserProfile[];
  onServerDataChanged?: () => Promise<void>;
  onViewAttempt: (attempt: ExamAttempt) => void;
  onConnectFirebase: () => void;
}

type AdminTab = "exams" | "students" | "results" | "announcements";

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  exams,
  attempts,
  announcements,
  sentReports = [],
  isPhoneMode,
  hasFirebaseSession,
  serverToken,
  initialStudents,
  onServerDataChanged,
  onViewAttempt,
  onConnectFirebase,
}) => {
  const useServerMode = Boolean(!hasFirebaseSession && serverToken);
  const [activeTab, setActiveTab] = useState<AdminTab>("exams");
  const [searchTerm, setSearchTerm] = useState("");
  const [students, setStudents] = useState<UserProfile[]>(initialStudents || []);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<UserProfile | null>(null);
  const [studentStatusFilter, setStudentStatusFilter] = useState<
    "all" | "online" | "active" | "blocked"
  >("all");
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [printReports, setPrintReports] = useState<StudentPerformanceReport[]>([]);
  const [whatsappShareInfo, setWhatsappShareInfo] = useState<{
    studentName: string;
    filename: string;
    whatsappUrl: string;
  } | null>(null);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [reportNote, setReportNote] = useState("");
  const [sendingReport, setSendingReport] = useState(false);

  // Exam creation / editing
  const [showConfigureWorkspace, setShowConfigureWorkspace] = useState(false);
  const [showCreateExam, setShowCreateExam] = useState(false);
  const [showExtractor, setShowExtractor] = useState(false);
  const [editingQuestionsExam, setEditingQuestionsExam] = useState<Exam | null>(null);
  const [markingKeysExam, setMarkingKeysExam] = useState<Exam | null>(null);

  const [draftQuestions, setDraftQuestions] = useState<ExamQuestion[]>([]);
  const [draftInitialQuestionCount, setDraftInitialQuestionCount] = useState<number>(1);
  const [draftExamMeta, setDraftExamMeta] = useState<{
    title?: string;
    category?: string;
    description?: string;
    durationMinutes?: number;
  }>({});
  const [extractorInitialFile, setExtractorInitialFile] = useState<File | null>(null);

  const toDraftMeta = (params: CurriculumParameters) => ({
    title: params.title,
    category: params.subject || "Road Signs",
    description: [
      params.gradeClass ? `Grade/Class: ${params.gradeClass}` : "",
      params.term ? `Term: ${params.term}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
    durationMinutes: params.durationMinutes,
  });
  const [seeding, setSeeding] = useState(false);

  // Quick inline edit on exam row/card
  const [quickEditId, setQuickEditId] = useState<string | null>(null);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickDuration, setQuickDuration] = useState(30);
  const [quickPassMark, setQuickPassMark] = useState(75);

  // Announcements
  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");
  const [annCategory, setAnnCategory] = useState("Exam Notice");
  const [savingAnn, setSavingAnn] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 10_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleAfterPrint = () => setPrintReports([]);
    window.addEventListener("afterprint", handleAfterPrint);
    return () => window.removeEventListener("afterprint", handleAfterPrint);
  }, []);

  useEffect(() => {
    if (useServerMode && initialStudents) {
      setStudents(initialStudents);
    }
  }, [useServerMode, initialStudents]);

  const loadStudents = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingStudents(true);
      try {
        if (useServerMode && serverToken) {
          const data = await fetchAdminBootstrap(serverToken);
          setStudents(data.students);
        } else {
          const list = await listAllUsers();
          setStudents(list);
        }
      } catch (err) {
        if (!silent) {
          setNotice(err instanceof Error ? err.message : "Unable to load students.");
        }
      } finally {
        if (!silent) setLoadingStudents(false);
      }
    },
    [useServerMode, serverToken]
  );

  useEffect(() => {
    if (!hasFirebaseSession || useServerMode) return;
    setLoadingStudents(true);
    const unsub = subscribeAllUsers(
      (list) => {
        setStudents(list);
        setLoadingStudents(false);
      },
      (err) => {
        setNotice(err.message);
        setLoadingStudents(false);
      }
    );
    return () => unsub();
  }, [hasFirebaseSession, useServerMode]);

  useEffect(() => {
    if (!useServerMode) return;
    void loadStudents(true);
    const intervalId = window.setInterval(() => {
      void loadStudents(true);
    }, 5_000);
    return () => window.clearInterval(intervalId);
  }, [useServerMode, loadStudents]);

  const registeredStudents = useMemo(
    () => students.filter((s) => s.role !== "admin"),
    [students]
  );

  const activeSelectedStudent = useMemo(
    () =>
      selectedStudent
        ? registeredStudents.find((s) => s.uid === selectedStudent.uid) ?? selectedStudent
        : null,
    [registeredStudents, selectedStudent]
  );

  const onlineStudentsCount = useMemo(
    () => registeredStudents.filter((s) => isStudentOnline(s, nowMs)).length,
    [registeredStudents, nowMs]
  );

  const sortedStudentsByName = useMemo(
    () =>
      [...registeredStudents].sort((a, b) =>
        (a.displayName || "").localeCompare(b.displayName || "")
      ),
    [registeredStudents]
  );

  const filteredExams = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return exams;
    return exams.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q)
    );
  }, [exams, searchTerm]);

  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return registeredStudents.filter((s) => {
      if (studentStatusFilter === "online" && !isStudentOnline(s, nowMs)) return false;
      if (studentStatusFilter === "active" && s.blocked) return false;
      if (studentStatusFilter === "blocked" && !s.blocked) return false;
      if (!q) return true;
      return (
        s.displayName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
      );
    });
  }, [registeredStudents, searchTerm, studentStatusFilter, nowMs]);

  const filteredAttempts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return attempts;
    return attempts.filter(
      (a) =>
        a.studentName.toLowerCase().includes(q) ||
        a.studentEmail.toLowerCase().includes(q) ||
        a.examTitle.toLowerCase().includes(q)
    );
  }, [attempts, searchTerm]);

  const handleSaveNewExamBuilder = async (payload: {
    title: string;
    description: string;
    category: string;
    durationMinutes: number;
    passMarkPercent: number;
    published: boolean;
    questions: ExamQuestion[];
  }) => {
    if (useServerMode && serverToken) {
      await createServerExam(serverToken, payload);
      if (onServerDataChanged) await onServerDataChanged();
    } else {
      await createExam(payload, user.uid);
    }
    setDraftQuestions([]);
    setDraftInitialQuestionCount(1);
    setDraftExamMeta({});
    setShowCreateExam(false);
    setNotice(
      payload.published
        ? `Examination "${payload.title}" created and published (${payload.questions.length} questions).`
        : `Examination "${payload.title}" saved as draft (${payload.questions.length} questions).`
    );
  };

  const handleSaveQuickEdit = async (examId: string) => {
    try {
      const updates = {
        title: quickTitle,
        durationMinutes: quickDuration,
        passMarkPercent: quickPassMark,
      };
      if (useServerMode && serverToken) {
        await updateServerExam(serverToken, examId, updates);
        if (onServerDataChanged) await onServerDataChanged();
      } else {
        await updateExam(examId, updates);
      }
      setQuickEditId(null);
      setNotice("Examination details updated.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to update exam.");
    }
  };

  const handleTogglePublish = async (exam: Exam) => {
    try {
      if (useServerMode && serverToken) {
        await updateServerExam(serverToken, exam.id, { published: !exam.published });
        if (onServerDataChanged) await onServerDataChanged();
      } else {
        await updateExam(exam.id, { published: !exam.published });
      }
      setNotice(
        !exam.published
          ? `"${exam.title}" is now published to students.`
          : `"${exam.title}" moved back to draft.`
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to update status.");
    }
  };

  const handleDeleteExamItem = async (examId: string) => {
    try {
      if (useServerMode && serverToken) {
        await deleteServerExam(serverToken, examId);
        if (onServerDataChanged) await onServerDataChanged();
      } else {
        await deleteExam(examId);
      }
      setNotice("Examination deleted.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to delete exam.");
    }
  };

  const handleToggleBlockStudent = async (target: UserProfile) => {
    const nextBlocked = !target.blocked;
    try {
      if (useServerMode && serverToken) {
        await toggleServerUserBlocked(serverToken, target.uid, nextBlocked);
        if (onServerDataChanged) await onServerDataChanged();
      } else {
        await toggleUserBlocked(target.uid, nextBlocked);
      }
      setStudents((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, blocked: nextBlocked } : u))
      );
      if (selectedStudent?.uid === target.uid) {
        setSelectedStudent({ ...target, blocked: nextBlocked });
      }
      setNotice(
        nextBlocked
          ? `${target.displayName} has been blocked.`
          : `${target.displayName} has been unblocked.`
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to update user block status.");
    }
  };

  const handleDeleteStudent = async (uid: string) => {
    try {
      if (useServerMode && serverToken) {
        await deleteServerUserRecord(serverToken, uid);
        if (onServerDataChanged) await onServerDataChanged();
      } else {
        await deleteUserRecord(uid);
      }
      if (selectedStudent?.uid === uid) setSelectedStudent(null);
      setConfirmDeleteUid(null);
      await loadStudents();
      setNotice("Student account removed.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to remove user.");
    }
  };

  const handleDeleteAttemptItem = async (attemptId: string) => {
    try {
      if (useServerMode && serverToken) {
        await deleteServerAttempt(serverToken, attemptId);
        if (onServerDataChanged) await onServerDataChanged();
      } else {
        await deleteAttempt(attemptId);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to delete score.");
    }
  };

  const handleSaveEditedExamBuilder = async (
    examId: string,
    payload: {
      title: string;
      description: string;
      category: string;
      durationMinutes: number;
      passMarkPercent: number;
      published: boolean;
      questions: ExamQuestion[];
    }
  ) => {
    if (useServerMode && serverToken) {
      await updateServerExam(serverToken, examId, payload);
      if (onServerDataChanged) await onServerDataChanged();
    } else {
      await updateExam(examId, payload);
    }
    setEditingQuestionsExam(null);
    setNotice(`Saved "${payload.title}" (${payload.questions.length} questions & marking keys).`);
  };

  const handleSeedSamples = async () => {
    setSeeding(true);
    try {
      const count =
        useServerMode && serverToken
          ? await seedServerSampleExams(serverToken)
          : await seedSampleDrivingExams(user.uid);
      if (useServerMode && onServerDataChanged) await onServerDataChanged();
      setNotice(`Seeded ${count} Botswana driving theory practice tests.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to seed sample tests.");
    } finally {
      setSeeding(false);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim()) return;
    setSavingAnn(true);
    try {
      const payload = {
        title: annTitle,
        message: annMessage,
        category: annCategory,
        published: true,
      };
      if (useServerMode && serverToken) {
        await createServerAnnouncement(serverToken, payload);
        if (onServerDataChanged) await onServerDataChanged();
      } else {
        await createAnnouncement(payload, user.uid);
      }
      setAnnTitle("");
      setAnnMessage("");
      setNotice("Announcement posted.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to post announcement.");
    } finally {
      setSavingAnn(false);
    }
  };

  const handleDeleteAnnouncementItem = async (id: string) => {
    try {
      if (useServerMode && serverToken) {
        await deleteServerAnnouncement(serverToken, id);
        if (onServerDataChanged) await onServerDataChanged();
      } else {
        await deleteAnnouncement(id);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to delete announcement.");
    }
  };

  const triggerPrintReports = (reportsToPrint: StudentPerformanceReport[]) => {
    if (reportsToPrint.length === 0) {
      setNotice("No student performance records available to print yet.");
      return;
    }
    setPrintReports(reportsToPrint);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        window.print();
      });
    });
  };

  const handleDownloadIndividualPdf = (student: UserProfile) => {
    const { filename } = downloadStudentReportPdf(student, attempts);
    setNotice(`Downloaded ${student.displayName}'s PDF report: ${filename}`);
  };

  const handleShareWhatsApp = async (student: UserProfile) => {
    setSharingPdf(true);
    setWhatsappShareInfo(null);
    try {
      const res = await shareStudentReportOnWhatsApp(student, attempts);
      if (res.method === "native_share") {
        setNotice(`Shared ${student.displayName}'s PDF performance report (${res.filename}).`);
      } else {
        setWhatsappShareInfo({
          studentName: student.displayName,
          filename: res.filename,
          whatsappUrl: res.whatsappUrl,
        });
        setNotice(
          `Downloaded ${res.filename}. Click "Open WhatsApp" below to share the summary and attach the PDF.`
        );
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Unable to share PDF report.");
    } finally {
      setSharingPdf(false);
    }
  };

  const handleSendReportToStudent = async (
    student: UserProfile,
    studentReport: StudentPerformanceReport
  ) => {
    setSendingReport(true);
    const safeInstructorName =
      user.displayName && !user.displayName.includes("@")
        ? user.displayName
        : "Maranatha Academy Instructor";
    try {
      if (useServerMode && serverToken) {
        await sendServerStudentReport(serverToken, {
          studentUid: student.uid,
          studentName: student.displayName,
          studentEmail: student.email,
          rows: studentReport.rows,
          totalObtained: studentReport.totalObtained,
          totalPossible: studentReport.totalPossible,
          overallPercentage: studentReport.overallPercentage,
          passedCount: studentReport.passedCount,
          sentByName: safeInstructorName,
          note: reportNote,
        });
        if (onServerDataChanged) await onServerDataChanged();
      } else {
        await sendStudentReportToStudent({
          student,
          rows: studentReport.rows,
          totalObtained: studentReport.totalObtained,
          totalPossible: studentReport.totalPossible,
          overallPercentage: studentReport.overallPercentage,
          passedCount: studentReport.passedCount,
          adminUid: user.uid,
          adminName: safeInstructorName,
          note: reportNote,
        });
      }
      setReportNote("");
      setNotice(
        `Sent ${student.displayName}'s PDF performance report (${studentReport.totalObtained}/${studentReport.totalPossible}) directly to their Student Portal.`
      );
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Unable to send report to student."
      );
    } finally {
      setSendingReport(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#e9f3fb]">
            Instructor & Administration Portal
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#9cb4cb] mt-0.5">
            Manage Botswana driving theory tests, post-publish marking keys, students, and results.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setExtractorInitialFile(null);
              setShowExtractor(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2]"
          >
            <FileUp className="w-3.5 h-3.5 text-[#25afd2]" />
            Import PDF / Word (OCR)
          </button>
          <button
            type="button"
            onClick={() => {
              setDraftQuestions([]);
              setDraftInitialQuestionCount(1);
              setDraftExamMeta({});
              setExtractorInitialFile(null);
              setShowConfigureWorkspace(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1]"
          >
            <Plus className="w-3.5 h-3.5" />
            New Test
          </button>
        </div>
      </div>

      {!hasFirebaseSession && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-slate-800 dark:text-[#e9f3fb] flex flex-wrap items-center justify-between gap-3">
          <span>
            Local preview session active. Connect Google Sign-In for permanent Cloud Firestore storage and automatic sync across all phones and computers.
          </span>
          <button
            type="button"
            onClick={onConnectFirebase}
            className="px-3.5 py-1.5 rounded-lg font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1]"
          >
            Connect Google Cloud Sync
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-[#6de18b] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/80 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a]">
          {[
            { id: "exams" as const, label: "Examinations", icon: <ClipboardList className="w-3.5 h-3.5" /> },
            { id: "students" as const, label: "Students", icon: <Users className="w-3.5 h-3.5" /> },
            { id: "results" as const, label: "All Results Logs", icon: <Award className="w-3.5 h-3.5" /> },
            { id: "announcements" as const, label: "Announcements", icon: <Megaphone className="w-3.5 h-3.5" /> },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? "bg-[#132741] text-[#e9f3fb] border border-[#25afd2]/50"
                  : "text-slate-600 dark:text-[#9cb4cb] hover:text-slate-900 dark:hover:text-[#e9f3fb]"
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search..."
            className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-white dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
          />
        </div>
      </div>

      {activeTab === "exams" && (
        <div className="space-y-4">
          {exams.length === 0 ? (
            <div className="p-8 rounded-2xl groar-card-surface text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-[#9cb4cb]">
                No driving theory tests created yet.
              </p>
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedSamples}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#e2b000] text-[#020d20]"
              >
                {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Populate Botswana Sample Tests
              </button>
            </div>
          ) : isPhoneMode ? (
            <div className="space-y-3">
              {filteredExams.map((exam) => {
                const isQuick = quickEditId === exam.id;
                return (
                  <div key={exam.id} className="p-4 rounded-2xl groar-card-surface space-y-3">
                    {isQuick ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={quickTitle}
                          onChange={(e) => setQuickTitle(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg text-xs bg-[#091628] border border-[#2c394a] text-[#e9f3fb]"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            value={quickDuration}
                            onChange={(e) => setQuickDuration(Number(e.target.value))}
                            className="px-3 py-2 rounded-lg text-xs bg-[#091628] border border-[#2c394a] text-[#e9f3fb]"
                          />
                          <input
                            type="number"
                            value={quickPassMark}
                            onChange={(e) => setQuickPassMark(Number(e.target.value))}
                            className="px-3 py-2 rounded-lg text-xs bg-[#091628] border border-[#2c394a] text-[#e9f3fb]"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setQuickEditId(null)}
                            className="px-3 py-1.5 rounded-lg text-xs border border-[#2c394a] text-[#9cb4cb]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveQuickEdit(exam.id)}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#6de18b] text-[#020d20]"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-semibold text-sm text-slate-900 dark:text-[#e9f3fb]">
                              {exam.title}
                            </div>
                            <div className="text-xs font-mono text-slate-500 dark:text-[#9cb4cb] mt-0.5">
                              {exam.category} · {exam.questions.length} Qs · {exam.durationMinutes}m · Pass {exam.passMarkPercent}%
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleTogglePublish(exam)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                              exam.published
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-[#6de18b]"
                                : "bg-amber-500/15 text-amber-700 dark:text-[#e2b000]"
                            }`}
                          >
                            {exam.published ? "Published" : "Draft"}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-[#2c394a]">
                          <button
                            type="button"
                            onClick={() => {
                              setQuickEditId(exam.id);
                              setQuickTitle(exam.title);
                              setQuickDuration(exam.durationMinutes);
                              setQuickPassMark(exam.passMarkPercent);
                            }}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#132741] text-[#e9f3fb] border border-[#2c394a]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingQuestionsExam(exam)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#132741] text-[#e9f3fb] border border-[#2c394a]"
                          >
                            Edit Questions
                          </button>
                          <button
                            type="button"
                            onClick={() => setMarkingKeysExam(exam)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#e2b000] text-[#020d20]"
                          >
                            <KeyRound className="w-3 h-3" />
                            Marking Keys
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExamItem(exam.id)}
                            className="ml-auto p-1.5 rounded-lg text-red-500 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl groar-card-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm min-w-[680px]">
                  <thead className="bg-slate-100 dark:bg-[#091628] border-b border-slate-200 dark:border-[#2c394a] text-xs text-slate-600 dark:text-[#9cb4cb]">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">Examination</th>
                    <th className="px-5 py-3.5 font-semibold">Category</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Questions</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Duration</th>
                    <th className="px-5 py-3.5 font-semibold">Status</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#2c394a]">
                  {filteredExams.map((exam) => {
                    const isQuick = quickEditId === exam.id;
                    return (
                      <tr key={exam.id} className="hover:bg-slate-100/50 dark:hover:bg-[#091628]/50">
                        <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-[#e9f3fb]">
                          {isQuick ? (
                            <input
                              type="text"
                              value={quickTitle}
                              onChange={(e) => setQuickTitle(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-[#091628] border border-[#2c394a] text-[#e9f3fb]"
                            />
                          ) : (
                            exam.title
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-[#9cb4cb]">
                          {exam.category}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-right tabular-nums text-xs">
                          {exam.questions.length}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-right tabular-nums text-xs">
                          {isQuick ? (
                            <input
                              type="number"
                              value={quickDuration}
                              onChange={(e) => setQuickDuration(Number(e.target.value))}
                              className="w-16 px-2 py-1 rounded-lg text-xs bg-[#091628] border border-[#2c394a] text-[#e9f3fb] text-right"
                            />
                          ) : (
                            `${exam.durationMinutes}m`
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <button
                            type="button"
                            onClick={() => handleTogglePublish(exam)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                              exam.published
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-[#6de18b]"
                                : "bg-amber-500/15 text-amber-700 dark:text-[#e2b000]"
                            }`}
                          >
                            {exam.published ? "Published" : "Draft"}
                          </button>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-2">
                            {isQuick ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleSaveQuickEdit(exam.id)}
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#6de18b] text-[#020d20]"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setQuickEditId(null)}
                                  className="px-2.5 py-1.5 rounded-lg text-xs border border-[#2c394a] text-[#9cb4cb]"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuickEditId(exam.id);
                                    setQuickTitle(exam.title);
                                    setQuickDuration(exam.durationMinutes);
                                    setQuickPassMark(exam.passMarkPercent);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-600 dark:text-[#9cb4cb] hover:bg-slate-200 dark:hover:bg-[#132741]"
                                  title="Edit Exam Details"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingQuestionsExam(exam)}
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2]"
                                >
                                  Edit Questions
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMarkingKeysExam(exam)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#e2b000] text-[#020d20] hover:bg-[#f0bf14]"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                  Marking Keys
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteExamItem(exam.id)}
                                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10"
                                  title="Delete Exam"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === "students" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 p-4 rounded-2xl groar-card-surface">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className="font-mono text-slate-600 dark:text-[#9cb4cb]">
                  Registered Students:{" "}
                  <strong className="text-slate-900 dark:text-[#e9f3fb]">
                    {registeredStudents.length}
                  </strong>
                </span>
                <span className="text-slate-400">·</span>
                <span className="inline-flex items-center gap-1.5 font-mono text-emerald-700 dark:text-[#6de18b]">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Active now: {onlineStudentsCount}
                </span>
                <span className="text-slate-400">·</span>
                <span className="font-mono text-slate-600 dark:text-[#9cb4cb]">
                  Offline: {Math.max(0, registeredStudents.length - onlineStudentsCount)}
                </span>
                <span className="text-slate-400">·</span>
                <span className="font-mono text-red-600 dark:text-red-400">
                  Blocked: {registeredStudents.filter((s) => s.blocked).length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="admin-student-select"
                    className="text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] whitespace-nowrap"
                  >
                    Student:
                  </label>
                  <select
                    id="admin-student-select"
                    value={activeSelectedStudent?.uid || ""}
                    onChange={(e) => {
                      const picked =
                        registeredStudents.find((s) => s.uid === e.target.value) || null;
                      setSelectedStudent(picked);
                      setConfirmDeleteUid(null);
                      setWhatsappShareInfo(null);
                    }}
                    className="min-w-[190px] max-w-xs px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                  >
                    <option value="">Select student by name...</option>
                    {sortedStudentsByName.map((st) => (
                      <option key={st.uid} value={st.uid}>
                        {st.displayName} ({isStudentOnline(st, nowMs) ? "Active now" : "Offline"})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/80 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a]">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "online", label: "Online" },
                      { id: "active", label: "Active" },
                      { id: "blocked", label: "Blocked" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStudentStatusFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        studentStatusFilter === f.id
                          ? "bg-[#132741] text-[#e9f3fb]"
                          : "text-slate-600 dark:text-[#9cb4cb]"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (activeSelectedStudent) {
                      handleDownloadIndividualPdf(activeSelectedStudent);
                    }
                  }}
                  disabled={!activeSelectedStudent}
                  title={
                    activeSelectedStudent
                      ? `Download PDF report for ${activeSelectedStudent.displayName}`
                      : "Select a student first to download their PDF report"
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Report
                </button>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-700 dark:text-[#6de18b] px-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Live status active
                </span>
              </div>
            </div>
          </div>

          <div className={`grid gap-5 ${isPhoneMode ? "grid-cols-1" : "lg:grid-cols-12"}`}>
            <div className={isPhoneMode ? "" : "lg:col-span-6"}>
              {loadingStudents && registeredStudents.length === 0 ? (
                <div className="p-8 rounded-2xl groar-card-surface flex items-center justify-center gap-2 text-sm text-[#9cb4cb]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading registered students...
                </div>
              ) : filteredStudents.length === 0 ? (
                <div className="p-8 rounded-2xl groar-card-surface text-center text-sm text-slate-500 dark:text-[#9cb4cb]">
                  No registered students match the current filter.
                </div>
              ) : isPhoneMode ? (
                <div className="space-y-3">
                  {filteredStudents.map((s) => {
                    const sAttempts = attempts.filter((a) => a.studentUid === s.uid);
                    const sAvg =
                      sAttempts.length > 0
                        ? Math.round(
                            sAttempts.reduce((acc, a) => acc + a.percentage, 0) / sAttempts.length
                          )
                        : null;
                    const online = isStudentOnline(s, nowMs);
                    const lastSeenLabel = formatLastSeenLabel(s, nowMs);
                    const lastLoginLabel = formatLastLoginDetails(s);
                    return (
                      <div
                        key={s.uid}
                        onClick={() => {
                          setSelectedStudent(s);
                          setConfirmDeleteUid(null);
                          setWhatsappShareInfo(null);
                        }}
                        className={`p-4 rounded-2xl groar-card-surface space-y-2.5 cursor-pointer ${
                          activeSelectedStudent?.uid === s.uid ? "border-[#25afd2]" : ""
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-slate-900 dark:text-[#e9f3fb] truncate">
                              {s.displayName}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-[#9cb4cb] truncate">
                              {s.email.replace(/@learners\.maranatha\.local$/i, "")}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1.5 text-[11px]">
                              <span
                                className={`inline-flex items-center gap-1.5 font-semibold ${
                                  online
                                    ? "text-emerald-700 dark:text-[#6de18b]"
                                    : "text-slate-500 dark:text-[#9cb4cb]"
                                }`}
                              >
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    online ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                                  }`}
                                />
                                {online ? "Active now" : "Offline"}
                              </span>
                              {!online && (
                                <span className="text-slate-500 dark:text-[#9cb4cb]">
                                  · {lastSeenLabel}
                                </span>
                              )}
                              <span className="font-mono text-[#25afd2]">
                                · {sAttempts.length} {sAttempts.length === 1 ? "test" : "tests"}
                                {sAvg !== null ? ` · Avg ${sAvg}%` : ""}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-[#9cb4cb] mt-0.5">
                              Last login: {lastLoginLabel}
                            </div>
                          </div>
                          <span
                            className={`text-xs font-semibold shrink-0 ${
                              s.blocked ? "text-red-400" : "text-[#6de18b]"
                            }`}
                          >
                            {s.blocked ? "Blocked" : "Active"}
                          </span>
                        </div>
                        <div
                          className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-[#2c394a]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleBlockStudent(s)}
                            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold ${
                              s.blocked
                                ? "bg-emerald-500/15 text-[#6de18b]"
                                : "bg-amber-500/15 text-[#e2b000]"
                            }`}
                          >
                            {s.blocked ? "Unblock" : "Block"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadIndividualPdf(s)}
                            className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#25afd2] text-[#020d20]"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedStudent(s);
                              setConfirmDeleteUid(null);
                              setWhatsappShareInfo(null);
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a]"
                          >
                            Performance ({sAttempts.length})
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-2xl groar-card-surface overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm min-w-[580px]">
                      <thead className="bg-slate-100 dark:bg-[#091628] border-b border-slate-200 dark:border-[#2c394a] text-xs text-slate-600 dark:text-[#9cb4cb]">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Student</th>
                          <th className="px-4 py-3 font-semibold">Presence &amp; Last Login</th>
                          <th className="px-4 py-3 font-semibold text-right">Tests</th>
                          <th className="px-4 py-3 font-semibold text-right">Avg</th>
                          <th className="px-4 py-3 font-semibold">Account</th>
                          <th className="px-4 py-3 font-semibold text-right">Manage</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#2c394a]">
                        {filteredStudents.map((s) => {
                          const sAttempts = attempts.filter((a) => a.studentUid === s.uid);
                          const sAvg =
                            sAttempts.length > 0
                              ? Math.round(
                                  sAttempts.reduce((acc, a) => acc + a.percentage, 0) /
                                    sAttempts.length
                                )
                              : null;
                          const online = isStudentOnline(s, nowMs);
                          const lastSeenLabel = formatLastSeenLabel(s, nowMs);
                          const lastLoginLabel = formatLastLoginDetails(s);
                          return (
                            <tr
                              key={s.uid}
                              onClick={() => {
                                setSelectedStudent(s);
                                setConfirmDeleteUid(null);
                                setWhatsappShareInfo(null);
                              }}
                              className={`cursor-pointer hover:bg-slate-100/50 dark:hover:bg-[#091628]/50 ${
                                activeSelectedStudent?.uid === s.uid ? "bg-[#132741]/40" : ""
                              }`}
                            >
                              <td className="px-4 py-3">
                                <div className="font-medium text-slate-900 dark:text-[#e9f3fb]">
                                  {s.displayName}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">
                                  {s.email.replace(/@learners\.maranatha\.local$/i, "")}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-xs">
                                <div className="flex items-center gap-1.5 font-semibold whitespace-nowrap">
                                  <span
                                    className={`w-2 h-2 rounded-full shrink-0 ${
                                      online ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                                    }`}
                                  />
                                  <span
                                    className={
                                      online
                                        ? "text-emerald-700 dark:text-[#6de18b]"
                                        : "text-slate-600 dark:text-[#9cb4cb]"
                                    }
                                  >
                                    {online ? "Active now" : "Offline"}
                                  </span>
                                  {!online && (
                                    <span className="font-normal text-slate-500 dark:text-[#9cb4cb]">
                                      · {lastSeenLabel}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-[#9cb4cb] mt-0.5 whitespace-nowrap">
                                  Last login: {lastLoginLabel}
                                </div>
                              </td>
                              <td className="px-4 py-3 font-mono text-xs text-right tabular-nums text-[#25afd2]">
                                {sAttempts.length}
                              </td>
                              <td className="px-4 py-3 font-mono text-xs text-right tabular-nums text-slate-700 dark:text-[#e9f3fb]">
                                {sAvg !== null ? `${sAvg}%` : "—"}
                              </td>
                              <td className="px-4 py-3 text-xs font-semibold">
                                <span className={s.blocked ? "text-red-400" : "text-[#6de18b]"}>
                                  {s.blocked ? "Blocked" : "Active"}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div
                                  className="inline-flex items-center gap-1.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadIndividualPdf(s)}
                                    className="p-1.5 rounded-lg text-[#25afd2] hover:bg-[#25afd2]/15"
                                    title="Download Student PDF Report"
                                  >
                                    <Download className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleBlockStudent(s)}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                                      s.blocked
                                        ? "bg-emerald-500/15 text-[#6de18b]"
                                        : "bg-amber-500/15 text-[#e2b000]"
                                    }`}
                                    title={s.blocked ? "Unblock Student" : "Block Student"}
                                  >
                                    {s.blocked ? (
                                      <>
                                        <ShieldCheck className="w-3.5 h-3.5" />
                                        Unblock
                                      </>
                                    ) : (
                                      <>
                                        <Ban className="w-3.5 h-3.5" />
                                        Block
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDeleteUid((prev) =>
                                        prev === s.uid ? null : s.uid
                                      )
                                    }
                                    className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10"
                                    title="Delete Student Account"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                                {confirmDeleteUid === s.uid && (
                                  <div
                                    className="mt-1.5 flex items-center justify-end gap-1.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteStudent(s.uid)}
                                      className="px-2 py-1 rounded text-[11px] font-semibold bg-red-600 text-white"
                                    >
                                      Confirm Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteUid(null)}
                                      className="px-2 py-1 rounded text-[11px] border border-[#2c394a] text-[#9cb4cb]"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className={`${isPhoneMode ? "" : "lg:col-span-6"} p-5 rounded-2xl groar-card-surface space-y-4 h-fit`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-[#e9f3fb] flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#25afd2]" />
                  Student Performance &amp; Progress
                </h3>
                {activeSelectedStudent && (
                  <span
                    className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold ${
                      activeSelectedStudent.blocked
                        ? "bg-red-500/15 text-red-400"
                        : "bg-emerald-500/15 text-[#6de18b]"
                    }`}
                  >
                    {activeSelectedStudent.blocked ? "Blocked" : "Active Account"}
                  </span>
                )}
              </div>

              {activeSelectedStudent ? (
                (() => {
                  const studentReport = buildStudentPerformanceReport(
                    activeSelectedStudent,
                    attempts,
                    nowMs
                  );
                  const studentResults = [...attempts]
                    .filter((a) => a.studentUid === activeSelectedStudent.uid)
                    .sort(
                      (a, b) =>
                        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
                    );
                  const chronological = [...studentResults].reverse();
                  const avg =
                    studentResults.length > 0
                      ? Math.round(
                          studentResults.reduce((acc, r) => acc + r.percentage, 0) /
                            studentResults.length
                        )
                      : 0;
                  const best =
                    studentResults.length > 0
                      ? Math.max(...studentResults.map((r) => r.percentage))
                      : 0;
                  const passRate =
                    studentResults.length > 0
                      ? Math.round(
                          (studentResults.filter((r) => r.passed).length /
                            studentResults.length) *
                            100
                        )
                      : 0;
                  const trendDelta =
                    chronological.length >= 2
                      ? chronological[chronological.length - 1].percentage -
                        chronological[0].percentage
                      : null;
                  const chartData = chronological.map((r, i) => ({
                    name: `#${i + 1}`,
                    percentage: r.percentage,
                    marks: `${r.score}/${r.totalMarks}`,
                    examTitle: r.examTitle,
                    date: new Date(r.createdAt).toLocaleDateString(),
                  }));

                  const catTotals = new Map<string, { sum: number; count: number }>();
                  for (const r of studentResults) {
                    const cat = r.examCategory || "General";
                    const prev = catTotals.get(cat) || { sum: 0, count: 0 };
                    catTotals.set(cat, { sum: prev.sum + r.percentage, count: prev.count + 1 });
                  }
                  const categoryStats = Array.from(catTotals.entries()).map(([cat, v]) => ({
                    category: cat,
                    avg: Math.round(v.sum / v.count),
                    count: v.count,
                  }));

                  const onlineNow = isStudentOnline(activeSelectedStudent, nowMs);

                  return (
                    <div className="space-y-4 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a]">
                        <div className="space-y-1 min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-[#e9f3fb] truncate">
                            {activeSelectedStudent.displayName}
                          </div>
                          <div className="text-slate-500 dark:text-[#9cb4cb] truncate">
                            {activeSelectedStudent.email.replace(/@learners\.maranatha\.local$/i, "")}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span
                              className={`inline-flex items-center gap-1.5 font-semibold ${
                                onlineNow
                                  ? "text-emerald-700 dark:text-[#6de18b]"
                                  : "text-slate-600 dark:text-[#9cb4cb]"
                              }`}
                            >
                              {onlineNow ? (
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                              ) : (
                                <Clock className="w-3 h-3" />
                              )}
                              {studentReport.activityStatus}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-500 dark:text-[#9cb4cb]">
                              Last login: {studentReport.lastLoginLabel}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-[#9cb4cb]">
                            {activeSelectedStudent.targetLicenceClass || "Class B"} · Phone:{" "}
                            {activeSelectedStudent.phone || "Not set"} · Joined{" "}
                            {new Date(activeSelectedStudent.createdAt).toLocaleDateString()}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleBlockStudent(activeSelectedStudent)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                              activeSelectedStudent.blocked
                                ? "bg-emerald-500/15 text-[#6de18b]"
                                : "bg-amber-500/15 text-[#e2b000]"
                            }`}
                          >
                            {activeSelectedStudent.blocked ? (
                              <>
                                <ShieldCheck className="w-3.5 h-3.5" />
                                Unblock Student
                              </>
                            ) : (
                              <>
                                <Ban className="w-3.5 h-3.5" />
                                Block Student
                              </>
                            )}
                          </button>
                          {confirmDeleteUid === activeSelectedStudent.uid ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteStudent(activeSelectedStudent.uid)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-red-600 text-white"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUid(null)}
                                className="px-2 py-1.5 rounded-lg text-xs border border-[#2c394a] text-[#9cb4cb]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUid(activeSelectedStudent.uid)}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-500/15 text-red-400"
                            >
                              Delete Account
                            </button>
                          )}
                        </div>
                      </div>

                      {/* PDF Report, Send In-App & WhatsApp Share Actions */}
                      {(() => {
                        const studentSentHistory = sentReports.filter(
                          (rep) => rep.studentUid === activeSelectedStudent.uid
                        );
                        return (
                          <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="font-semibold text-slate-900 dark:text-[#e9f3fb]">
                                  Official Student Performance Report (PDF)
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-[#9cb4cb]">
                                  Includes {activeSelectedStudent.displayName}&apos;s Test 1–
                                  {Math.max(1, studentReport.rows.length)} marks, percentages, and overall score.
                                </div>
                              </div>
                              <div className="font-mono font-bold text-sm text-[#25afd2]">
                                Overall: {studentReport.totalObtained}/{studentReport.totalPossible} (
                                {studentReport.overallPercentage}%)
                              </div>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={reportNote}
                                onChange={(e) => setReportNote(e.target.value)}
                                placeholder="Optional instructor note to include when sending report..."
                                className="flex-1 px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0c1b2e] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                              />
                              <button
                                type="button"
                                disabled={sendingReport}
                                onClick={() =>
                                  void handleSendReportToStudent(
                                    activeSelectedStudent,
                                    studentReport
                                  )
                                }
                                className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-60 whitespace-nowrap shrink-0"
                              >
                                {sendingReport ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Send className="w-3.5 h-3.5" />
                                )}
                                {sendingReport ? "Sending..." : "Send PDF Report to Student"}
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleDownloadIndividualPdf(activeSelectedStudent)}
                                className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1]"
                              >
                                <Download className="w-3.5 h-3.5" />
                                Download Report
                              </button>
                              <button
                                type="button"
                                onClick={() => triggerPrintReports([studentReport])}
                                className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2]"
                              >
                                <Printer className="w-3.5 h-3.5 text-[#25afd2]" />
                                Print Report
                              </button>
                              <button
                                type="button"
                                disabled={sharingPdf}
                                onClick={() => void handleShareWhatsApp(activeSelectedStudent)}
                                className="min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-500/15 text-emerald-800 dark:text-[#6de18b] border border-emerald-500/35 hover:bg-emerald-500/25 disabled:opacity-60"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                {sharingPdf ? "Preparing..." : "Share WhatsApp"}
                              </button>
                            </div>

                            {studentSentHistory.length > 0 && (
                              <div className="text-[11px] text-slate-600 dark:text-[#9cb4cb] pt-1">
                                Sent in-app to {activeSelectedStudent.displayName}{" "}
                                {studentSentHistory.length}{" "}
                                {studentSentHistory.length === 1 ? "time" : "times"} · Latest:{" "}
                                {new Date(studentSentHistory[0].createdAt).toLocaleString()} (
                                {studentSentHistory[0].totalObtained}/
                                {studentSentHistory[0].totalPossible})
                              </div>
                            )}

                            {whatsappShareInfo && (
                              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="text-slate-800 dark:text-[#e9f3fb]">
                                  Saved <strong>{whatsappShareInfo.filename}</strong>. Open WhatsApp to send the summary and attach the PDF.
                                </span>
                                <div className="flex items-center gap-2">
                                  <a
                                    href={whatsappShareInfo.whatsappUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold bg-emerald-600 text-white hover:bg-emerald-500"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                    Open WhatsApp
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => setWhatsappShareInfo(null)}
                                    className="p-1 text-slate-500 dark:text-[#9cb4cb]"
                                    aria-label="Dismiss WhatsApp prompt"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a]">
                          <div className="text-[11px] text-slate-500 dark:text-[#9cb4cb]">
                            Completed Tests
                          </div>
                          <div className="font-mono font-bold text-lg text-[#25afd2] mt-0.5">
                            {studentResults.length}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a]">
                          <div className="text-[11px] text-slate-500 dark:text-[#9cb4cb]">
                            Average Score
                          </div>
                          <div className="font-mono font-bold text-lg text-slate-900 dark:text-[#e9f3fb] mt-0.5">
                            {avg}%
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a]">
                          <div className="text-[11px] text-slate-500 dark:text-[#9cb4cb]">
                            Best Score
                          </div>
                          <div className="font-mono font-bold text-lg text-[#6de18b] mt-0.5">
                            {best}%
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a]">
                          <div className="text-[11px] text-slate-500 dark:text-[#9cb4cb]">
                            Pass Rate
                          </div>
                          <div className="font-mono font-bold text-lg text-[#e2b000] mt-0.5">
                            {passRate}%
                          </div>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800 dark:text-[#e9f3fb]">
                            Progress Over Time
                          </span>
                          {trendDelta !== null && (
                            <span
                              className={`font-mono font-semibold ${
                                trendDelta >= 0 ? "text-[#6de18b]" : "text-red-400"
                              }`}
                            >
                              {trendDelta >= 0 ? `+${trendDelta}%` : `${trendDelta}%`} since first test
                            </span>
                          )}
                        </div>
                        {chartData.length === 0 ? (
                          <div className="h-36 flex items-center justify-center text-slate-500 dark:text-[#9cb4cb]">
                            No completed tests yet to chart progress.
                          </div>
                        ) : (
                          <div className="h-44 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <AreaChart data={chartData}>
                                <defs>
                                  <linearGradient id="adminStudentGrad" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="#25afd2" stopOpacity={0.45} />
                                    <stop offset="95%" stopColor="#25afd2" stopOpacity={0.02} />
                                  </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="#2c394a" opacity={0.4} />
                                <XAxis dataKey="name" stroke="#9cb4cb" fontSize={11} />
                                <YAxis domain={[0, 100]} stroke="#9cb4cb" fontSize={11} />
                                <Tooltip
                                  contentStyle={{
                                    backgroundColor: "#091628",
                                    borderColor: "#2c394a",
                                    color: "#e9f3fb",
                                    borderRadius: "10px",
                                    fontSize: "12px",
                                  }}
                                  formatter={(_value: unknown, _name: unknown, item: { payload?: { marks?: string; percentage?: number } }) => [
                                    `${item.payload?.marks ?? ""} (${item.payload?.percentage ?? 0}%)`,
                                    "Score",
                                  ]}
                                  labelFormatter={(_label, payload) => {
                                    const first = payload?.[0]?.payload as
                                      | { examTitle?: string; date?: string }
                                      | undefined;
                                    return first ? `${first.examTitle} · ${first.date}` : "";
                                  }}
                                />
                                <Area
                                  type="monotone"
                                  dataKey="percentage"
                                  stroke="#25afd2"
                                  strokeWidth={2}
                                  fillOpacity={1}
                                  fill="url(#adminStudentGrad)"
                                />
                              </AreaChart>
                            </ResponsiveContainer>
                          </div>
                        )}
                      </div>

                      {categoryStats.length > 0 && (
                        <div className="space-y-2">
                          <div className="font-semibold text-slate-700 dark:text-[#e9f3fb]">
                            Performance by Category
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {categoryStats.map((cat) => (
                              <div
                                key={cat.category}
                                className="p-2.5 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] space-y-1.5"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-medium text-slate-800 dark:text-[#e9f3fb] truncate">
                                    {cat.category} ({cat.count})
                                  </span>
                                  <span className="font-mono text-[#25afd2]">{cat.avg}%</span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#132741] overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-[#25afd2]"
                                    style={{ width: `${cat.avg}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-200 dark:border-[#2c394a] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-slate-700 dark:text-[#e9f3fb]">
                            Complete Test Results ({chronological.length})
                          </div>
                          {chronological.length > 0 && (
                            <div className="font-mono text-xs font-bold text-[#25afd2]">
                              Overall: {studentReport.totalObtained}/{studentReport.totalPossible} (
                              {studentReport.overallPercentage}%)
                            </div>
                          )}
                        </div>
                        {chronological.length === 0 ? (
                          <p className="text-slate-500 dark:text-[#9cb4cb]">
                            No test or exam attempts recorded for this student yet.
                          </p>
                        ) : isPhoneMode ? (
                          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                            {chronological.map((res, idx) => (
                              <div
                                key={res.id}
                                className="p-3 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="font-mono text-[11px] font-bold text-[#25afd2]">
                                    Test {idx + 1} · {new Date(res.createdAt).toLocaleDateString()}
                                  </div>
                                  <div className="font-medium text-slate-900 dark:text-[#e9f3fb] truncate">
                                    {res.examTitle}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500 dark:text-[#9cb4cb] flex flex-wrap items-center gap-2 mt-0.5">
                                    <span className="font-semibold text-slate-900 dark:text-[#e9f3fb]">
                                      {res.score}/{res.totalMarks} ({res.percentage}%)
                                    </span>
                                    <span
                                      className={
                                        res.passed ? "text-[#6de18b]" : "text-amber-400"
                                      }
                                    >
                                      {res.passed ? "Passed" : "Needs Practice"}
                                    </span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onViewAttempt(res)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2] shrink-0"
                                >
                                  <Eye className="w-3 h-3 text-[#25afd2]" />
                                  View
                                </button>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="rounded-xl border border-slate-200 dark:border-[#2c394a] overflow-hidden">
                            <div className="max-h-80 overflow-y-auto">
                              <table className="w-full text-left text-xs">
                                <thead className="bg-slate-100 dark:bg-[#091628] border-b border-slate-200 dark:border-[#2c394a] text-slate-600 dark:text-[#9cb4cb] sticky top-0">
                                  <tr>
                                    <th className="px-3 py-2.5 font-semibold">Test</th>
                                    <th className="px-3 py-2.5 font-semibold">Examination</th>
                                    <th className="px-3 py-2.5 font-semibold text-right">
                                      Marks
                                    </th>
                                    <th className="px-3 py-2.5 font-semibold text-right">%</th>
                                    <th className="px-3 py-2.5 font-semibold text-right">
                                      Action
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200 dark:divide-[#2c394a]">
                                  {chronological.map((res, idx) => (
                                    <tr
                                      key={res.id}
                                      className="hover:bg-slate-100/60 dark:hover:bg-[#091628]/60"
                                    >
                                      <td className="px-3 py-2.5 font-mono font-bold text-[#25afd2] whitespace-nowrap">
                                        Test {idx + 1}
                                      </td>
                                      <td className="px-3 py-2.5">
                                        <div className="font-medium text-slate-900 dark:text-[#e9f3fb]">
                                          {res.examTitle}
                                        </div>
                                        <div className="text-[11px] text-slate-500 dark:text-[#9cb4cb]">
                                          {new Date(res.createdAt).toLocaleDateString()} ·{" "}
                                          <span
                                            className={
                                              res.passed ? "text-[#6de18b]" : "text-amber-400"
                                            }
                                          >
                                            {res.passed ? "Passed" : "Needs Practice"}
                                          </span>
                                        </div>
                                      </td>
                                      <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-[#e9f3fb] whitespace-nowrap">
                                        {res.score}/{res.totalMarks}
                                      </td>
                                      <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-[#25afd2] whitespace-nowrap">
                                        {res.percentage}%
                                      </td>
                                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                        <button
                                          type="button"
                                          onClick={() => onViewAttempt(res)}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2]"
                                        >
                                          <Eye className="w-3 h-3 text-[#25afd2]" />
                                          View
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <p className="text-xs text-slate-500 dark:text-[#9cb4cb]">
                  Select any registered student from the list to monitor their scores, performance, progress over time, or block/unblock their account.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === "results" && (
        <div>
          {filteredAttempts.length === 0 ? (
            <div className="p-8 rounded-2xl groar-card-surface text-center text-sm text-slate-500 dark:text-[#9cb4cb]">
              No test submissions logged yet.
            </div>
          ) : isPhoneMode ? (
            <div className="space-y-3">
              {filteredAttempts.map((a) => (
                <div key={a.id} className="p-4 rounded-2xl groar-card-surface space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm text-slate-900 dark:text-[#e9f3fb]">
                        {a.studentName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">
                        {a.examTitle}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-sm text-[#25afd2]">
                      {a.percentage}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#2c394a] text-xs">
                    <span className="font-mono text-slate-500 dark:text-[#9cb4cb]">
                      {new Date(a.createdAt).toLocaleDateString()}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onViewAttempt(a)}
                        className="text-[#25afd2] font-semibold"
                      >
                        View Results
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAttemptItem(a.id)}
                        className="text-red-400 font-semibold"
                      >
                        Reset Score
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl groar-card-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm min-w-[660px]">
                  <thead className="bg-slate-100 dark:bg-[#091628] border-b border-slate-200 dark:border-[#2c394a] text-xs text-slate-600 dark:text-[#9cb4cb]">
                    <tr>
                      <th className="px-5 py-3.5 font-semibold">Student</th>
                      <th className="px-5 py-3.5 font-semibold">Examination</th>
                      <th className="px-5 py-3.5 font-semibold text-right">Score</th>
                      <th className="px-5 py-3.5 font-semibold">Date</th>
                      <th className="px-5 py-3.5 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#2c394a]">
                    {filteredAttempts.map((a) => (
                      <tr key={a.id}>
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-slate-900 dark:text-[#e9f3fb]">
                            {a.studentName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">
                            {a.studentEmail.replace(/@learners\.maranatha\.local$/i, "")}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-slate-700 dark:text-[#e9f3fb]">
                          {a.examTitle}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-right tabular-nums">
                          <span className={a.passed ? "text-[#6de18b]" : "text-red-400"}>
                            {a.score}/{a.totalMarks} ({a.percentage}%)
                          </span>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-500 dark:text-[#9cb4cb]">
                          {new Date(a.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onViewAttempt(a)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2]"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#25afd2]" />
                              View Results
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAttemptItem(a.id)}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-red-400 hover:bg-red-500/10"
                            >
                              Reset Score
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === "announcements" && (
        <div className={`grid gap-5 ${isPhoneMode ? "grid-cols-1" : "lg:grid-cols-3"}`}>
          <form
            onSubmit={handleCreateAnnouncement}
            className="p-5 rounded-2xl groar-card-surface space-y-3 h-fit"
          >
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-[#e9f3fb]">
              Post Notice
            </h3>
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Notice title"
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
            />
            <input
              type="text"
              value={annCategory}
              onChange={(e) => setAnnCategory(e.target.value)}
              placeholder="Category"
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
            />
            <textarea
              rows={4}
              required
              value={annMessage}
              onChange={(e) => setAnnMessage(e.target.value)}
              placeholder="Announcement details..."
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
            />
            <button
              type="submit"
              disabled={savingAnn}
              className="w-full py-2.5 rounded-xl text-xs font-semibold bg-[#25afd2] text-[#020d20]"
            >
              {savingAnn ? "Posting..." : "Publish Notice"}
            </button>
          </form>

          <div className={`space-y-3 ${isPhoneMode ? "" : "lg:col-span-2"}`}>
            {announcements.length === 0 ? (
              <div className="p-8 rounded-2xl groar-card-surface text-center text-sm text-slate-500 dark:text-[#9cb4cb]">
                No announcements posted.
              </div>
            ) : (
              announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="p-4 rounded-2xl groar-card-surface flex items-start justify-between gap-4"
                >
                  <div>
                    <div className="text-xs font-mono text-[#25afd2]">
                      {ann.category} · {new Date(ann.createdAt).toLocaleDateString()}
                    </div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-[#e9f3fb] mt-1">
                      {ann.title}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-[#9cb4cb] mt-1">
                      {ann.message}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAnnouncementItem(ann.id)}
                    className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {showConfigureWorkspace && (
        <ConfigureExamWorkspaceModal
          isPhoneMode={isPhoneMode}
          onStartManualOneByOne={(params) => {
            setDraftExamMeta(toDraftMeta(params));
            setDraftQuestions([]);
            setDraftInitialQuestionCount(1);
            setShowConfigureWorkspace(false);
            setShowCreateExam(true);
          }}
          onPrePopulate30={(params) => {
            setDraftExamMeta(toDraftMeta(params));
            setDraftQuestions([]);
            setDraftInitialQuestionCount(30);
            setShowConfigureWorkspace(false);
            setShowCreateExam(true);
          }}
          onSelectDocumentFile={(file, params) => {
            setDraftExamMeta(toDraftMeta(params));
            setExtractorInitialFile(file);
            setShowConfigureWorkspace(false);
            setShowExtractor(true);
          }}
          onClose={() => setShowConfigureWorkspace(false)}
        />
      )}

      {showCreateExam && (
        <ManualExamBuilderModal
          mode="create"
          initialQuestions={draftQuestions.length > 0 ? draftQuestions : undefined}
          initialQuestionCount={draftInitialQuestionCount}
          initialMeta={draftExamMeta}
          isPhoneMode={isPhoneMode}
          serverToken={useServerMode ? serverToken : null}
          onSave={handleSaveNewExamBuilder}
          onClose={() => {
            setShowCreateExam(false);
            setDraftQuestions([]);
            setDraftInitialQuestionCount(1);
            setDraftExamMeta({});
          }}
        />
      )}

      {editingQuestionsExam && (
        <ManualExamBuilderModal
          mode="edit"
          exam={editingQuestionsExam}
          isPhoneMode={isPhoneMode}
          serverToken={useServerMode ? serverToken : null}
          onSave={(payload) => handleSaveEditedExamBuilder(editingQuestionsExam.id, payload)}
          onClose={() => setEditingQuestionsExam(null)}
        />
      )}

      {markingKeysExam && (
        <MarkingKeysModal
          exam={markingKeysExam}
          editorUid={user.uid}
          editorEmail={user.email}
          serverToken={useServerMode ? serverToken : null}
          onClose={() => setMarkingKeysExam(null)}
          onQuestionsUpdated={async (examId, updatedQuestions) => {
            if (markingKeysExam.id === examId) {
              setMarkingKeysExam({ ...markingKeysExam, questions: updatedQuestions });
            }
            if (useServerMode && onServerDataChanged) {
              await onServerDataChanged();
            }
          }}
        />
      )}

      {showExtractor && (
        <PdfUploadPreview
          initialFile={extractorInitialFile}
          onClose={() => {
            setShowExtractor(false);
            setExtractorInitialFile(null);
          }}
          onApplyQuestions={(questions) => {
            setDraftQuestions(questions);
            setExtractorInitialFile(null);
            setShowCreateExam(true);
          }}
        />
      )}

      {printReports.length > 0 &&
        createPortal(
          <div className="print-report-root bg-white text-slate-900">
            {printReports.map((rep) => (
              <section key={rep.student.uid} className="print-student-page p-8 space-y-6">
                <div className="bg-[#091628] text-[#e9f3fb] p-5 border-b-4 border-[#25afd2] flex items-center justify-between">
                  <div>
                    <h1 className="text-xl font-bold tracking-tight">
                      MARANATHA ACADEMY DRIVING THEORY
                    </h1>
                    <p className="text-xs text-[#9cb4cb] mt-0.5">
                      Individual Student Performance Report - Botswana
                    </p>
                  </div>
                  <div className="text-right text-xs text-[#9cb4cb]">
                    Generated: {rep.generatedAtLabel}
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 border border-slate-300 grid grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-slate-900">
                      Student Name: {rep.student.displayName}
                    </div>
                    <div>Account: {rep.cleanIdentifier}</div>
                    <div>
                      Target Licence: {rep.student.targetLicenceClass || "Class B (Light Motor Vehicle)"}
                    </div>
                    <div>
                      Login Activity: {rep.activityStatus} · Last Login: {rep.lastLoginLabel}
                    </div>
                  </div>
                  <div className="text-right space-y-1">
                    <div className="font-bold">Completed Tests: {rep.rows.length}</div>
                    <div className={rep.student.blocked ? "text-red-700 font-semibold" : "text-emerald-700 font-semibold"}>
                      Account Status: {rep.student.blocked ? "Blocked" : "Active"}
                    </div>
                  </div>
                </div>

                <div>
                  <h2 className="text-sm font-bold text-slate-900 mb-2">
                    Completed Tests &amp; Examination Results
                  </h2>
                  {rep.rows.length === 0 ? (
                    <div className="p-4 border border-slate-300 text-xs text-slate-600">
                      No tests or examinations have been completed by this student yet.
                    </div>
                  ) : (
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#132741] text-[#e9f3fb]">
                          <th className="p-2.5 text-left border border-slate-300">Test</th>
                          <th className="p-2.5 text-left border border-slate-300">
                            Examination / Topic
                          </th>
                          <th className="p-2.5 text-left border border-slate-300">Date</th>
                          <th className="p-2.5 text-right border border-slate-300">Marks</th>
                          <th className="p-2.5 text-right border border-slate-300">Score</th>
                          <th className="p-2.5 text-right border border-slate-300">Outcome</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rep.rows.map((row, idx) => (
                          <tr
                            key={`${rep.student.uid}-${idx}`}
                            className={idx % 2 === 0 ? "bg-white" : "bg-slate-50"}
                          >
                            <td className="p-2.5 font-semibold border border-slate-300">
                              {row.sequenceLabel}
                            </td>
                            <td className="p-2.5 border border-slate-300">{row.examTitle}</td>
                            <td className="p-2.5 border border-slate-300">{row.dateLabel}</td>
                            <td className="p-2.5 text-right font-mono font-bold border border-slate-300">
                              {row.score}/{row.totalMarks}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold border border-slate-300">
                              {row.percentage}%
                            </td>
                            <td
                              className={`p-2.5 text-right font-semibold border border-slate-300 ${
                                row.passed ? "text-emerald-700" : "text-red-700"
                              }`}
                            >
                              {row.passed ? "Passed" : "Needs Practice"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div className="p-4 rounded-lg bg-[#132741] text-[#e9f3fb] flex items-center justify-between">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[#9cb4cb]">
                      Overall Performance
                    </div>
                    <div className="text-lg font-bold">
                      Overall Performance: {rep.totalObtained}/{rep.totalPossible} (
                      {rep.overallPercentage}%)
                    </div>
                  </div>
                  <div className="text-sm font-bold text-[#6de18b]">
                    {rep.passedCount}/{rep.rows.length} Passed
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-300 flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    Maranatha Academy Driving Theory (Botswana) | Private Report: {rep.student.displayName}
                  </span>
                  <span>Confidential Student Academic Record</span>
                </div>
              </section>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
};
