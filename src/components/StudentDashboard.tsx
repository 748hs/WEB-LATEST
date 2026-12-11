import React, { useMemo, useState } from "react";
import {
  LayoutDashboard,
  ClipboardCheck,
  Award,
  TrendingUp,
  BookOpen,
  User as UserIcon,
  Settings,
  HelpCircle,
  LogOut,
  Menu,
  X,
  Play,
  Eye,
  Bell,
  Sun,
  Moon,
  Shield,
  Car,
  TrafficCone,
  Gauge,
  CheckCircle2,
  AlertCircle,
  Megaphone,
  Lock,
  RotateCcw,
  Download,
  FileText,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";
import { auth } from "../firebase";
import type {
  Announcement,
  Exam,
  ExamAttempt,
  SentStudentReport,
  UserProfile,
} from "../types";
import { updateUserProfile } from "../services/db";
import {
  serverChangeStudentPassword,
  updateServerStudentProfile,
} from "../services/portalApi";
import { downloadPdfFromSentReport } from "../utils/studentReportPdf";

type StudentTab =
  | "dashboard"
  | "practice"
  | "results"
  | "progress"
  | "resources"
  | "profile"
  | "settings"
  | "help";

interface StudentDashboardProps {
  user: UserProfile;
  exams: Exam[];
  attempts: ExamAttempt[];
  announcements: Announcement[];
  sentReports?: SentStudentReport[];
  isDark: boolean;
  isPhoneMode: boolean;
  serverToken?: string | null;
  onToggleTheme: (nextDark: boolean) => void;
  onStartExam: (exam: Exam) => void;
  onViewAttempt: (attempt: ExamAttempt) => void;
  onProfileUpdated: (next: UserProfile) => void;
  onLogout: () => void;
}

const BOTSWANA_STUDY_MODULES = [
  {
    title: "Botswana Road Signs & Signals",
    summary:
      "Master SADC regulatory octagons, triangular hazard warnings, prohibitory circles, and road surface markings.",
    highlights: [
      "Red octagon STOP requires full halt behind the stop line.",
      "Keep-left arrows and solid white barrier lines prohibit overtaking.",
      "Yield triangles require giving way to traffic already on the priority road.",
    ],
  },
  {
    title: "Statutory Speed Limits & Right of Way",
    summary:
      "Understand Botswana urban (60 km/h) and highway speed limits, roundabout priority, and emergency vehicle yielding.",
    highlights: [
      "Default urban built-up area limit: 60 km/h unless posted otherwise.",
      "Roundabouts: yield to circulating traffic approaching from your right.",
      "Always pull safely left and stop if necessary for emergency sirens.",
    ],
  },
  {
    title: "Defensive Driving & Night Safety",
    summary:
      "Apply the 2-second following rule, wet-weather braking distances, headlight dipping, and livestock vigilance.",
    highlights: [
      "Dip high-beam headlights at least 150–200m before oncoming vehicles.",
      "Double following distance to 4 seconds in rain or on gravel roads.",
      "Watch for cattle, donkeys, and wildlife along rural Botswana highways.",
    ],
  },
  {
    title: "Vehicle Roadworthiness & Learner Rules",
    summary:
      "Pre-trip inspections, tyre tread minimums, safety belts, L-plates, and supervisor requirements.",
    highlights: [
      "Learner drivers must display red 'L' plates front and rear.",
      "Carry your valid learner's licence whenever operating a vehicle.",
      "Verify brakes, indicators, mirrors, horn, and tyre condition before driving.",
    ],
  },
];

const SUPPORT_FAQS = [
  {
    q: "How is my Botswana driving theory practice test scored?",
    a: "Every practice test is automatically graded as soon as you submit, showing your total marks out of the maximum marks (for example, 35/40) along with the correct answer for each question.",
  },
  {
    q: "Can I retake a practice test to improve my score?",
    a: "Yes. You can retake any published practice test as many times as needed. Each attempt is saved privately in My Results so you can track improvement over time.",
  },
  {
    q: "Who can see my test results and progress?",
    a: "Your results, marks, and progress are strictly private to your own account and your academy administrator. No other students can view your scores.",
  },
];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good Morning";
  if (hour < 18) return "Good Afternoon";
  return "Good Evening";
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  user,
  exams,
  attempts,
  announcements,
  sentReports = [],
  isDark,
  isPhoneMode,
  serverToken,
  onToggleTheme,
  onStartExam,
  onViewAttempt,
  onProfileUpdated,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<StudentTab>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  // Profile & Settings Form State
  const [displayName, setDisplayName] = useState(user.displayName);
  const [phone, setPhone] = useState(user.phone || "");
  const [bio, setBio] = useState(user.bio || "");
  const [photoURL, setPhotoURL] = useState(user.photoURL || "");
  const [targetLicenceClass, setTargetLicenceClass] = useState(
    user.targetLicenceClass || "Class B (Light Motor Vehicle)"
  );
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    user.notificationsEnabled ?? true
  );
  const [studyReminders, setStudyReminders] = useState(user.studyReminders ?? true);
  const [showExplanations] = useState(user.showExplanations ?? true);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<string | null>(null);
  const [passwordFeedback, setPasswordFeedback] = useState<string | null>(null);

  const navItems: Array<{ id: StudentTab; label: string; icon: React.ReactNode }> = [
    { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: "practice", label: "Practice Tests", icon: <ClipboardCheck className="w-4 h-4" /> },
    { id: "results", label: "My Results", icon: <Award className="w-4 h-4" /> },
    { id: "progress", label: "Progress", icon: <TrendingUp className="w-4 h-4" /> },
    { id: "resources", label: "Learning Resources", icon: <BookOpen className="w-4 h-4" /> },
    { id: "profile", label: "Profile", icon: <UserIcon className="w-4 h-4" /> },
    { id: "settings", label: "Settings", icon: <Settings className="w-4 h-4" /> },
    { id: "help", label: "Help & Support", icon: <HelpCircle className="w-4 h-4" /> },
  ];

  const todayFormatted = useMemo(
    () =>
      new Date().toLocaleDateString("en-BW", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
    []
  );

  const averageScore = useMemo(() => {
    if (attempts.length === 0) return 0;
    const sum = attempts.reduce((acc, a) => acc + a.percentage, 0);
    return Math.round(sum / attempts.length);
  }, [attempts]);

  const bestScore = useMemo(() => {
    if (attempts.length === 0) return 0;
    return Math.max(...attempts.map((a) => a.percentage));
  }, [attempts]);

  const passRate = useMemo(() => {
    if (attempts.length === 0) return 0;
    const passed = attempts.filter((a) => a.passed).length;
    return Math.round((passed / attempts.length) * 100);
  }, [attempts]);

  const trendData = useMemo(() => {
    return [...attempts]
      .reverse()
      .slice(-10)
      .map((a, idx) => ({
        name: `Test ${idx + 1}`,
        score: a.percentage,
        title: a.examTitle,
      }));
  }, [attempts]);

  const categoryData = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    for (const a of attempts) {
      const cat = a.examCategory || "General";
      const prev = map.get(cat) || { total: 0, count: 0 };
      map.set(cat, { total: prev.total + a.percentage, count: prev.count + 1 });
    }
    return Array.from(map.entries()).map(([category, val]) => ({
      category,
      average: Math.round(val.total / val.count),
    }));
  }, [attempts]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsFeedback(null);
    try {
      const nextTheme = isDark ? "dark" : "light";
      const profileUpdates = {
        displayName,
        phone,
        bio,
        photoURL,
        targetLicenceClass,
        notificationsEnabled,
        studyReminders,
        showExplanations,
        theme: nextTheme as "dark" | "light",
      };
      if (serverToken) {
        const updatedUser = await updateServerStudentProfile(serverToken, profileUpdates);
        onProfileUpdated(updatedUser);
      } else {
        await updateUserProfile(user.uid, profileUpdates);
        onProfileUpdated({
          ...user,
          ...profileUpdates,
        });
      }
      setSettingsFeedback("Profile and preferences saved.");
    } catch (err) {
      setSettingsFeedback(
        err instanceof Error ? err.message : "Unable to update settings."
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) {
      setPasswordFeedback("Please enter both your current and new password.");
      return;
    }
    if (newPassword.length < 6) {
      setPasswordFeedback("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback("New password confirmation does not match.");
      return;
    }

    if (serverToken) {
      try {
        await serverChangeStudentPassword(serverToken, currentPassword, newPassword);
        setPasswordFeedback("Your account password has been updated.");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } catch (err) {
        setPasswordFeedback(
          err instanceof Error
            ? err.message
            : "Unable to update password. Confirm your current password is correct."
        );
      }
      return;
    }

    const fbUser = auth.currentUser;
    const usesPasswordProvider = fbUser?.providerData.some(
      (p) => p.providerId === "password"
    );
    if (!fbUser || !fbUser.email || !usesPasswordProvider) {
      setPasswordFeedback(
        "Your account signs in via Google authentication. Password changes are managed securely through your Google Account settings."
      );
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      return;
    }

    try {
      const credential = EmailAuthProvider.credential(fbUser.email, currentPassword);
      await reauthenticateWithCredential(fbUser, credential);
      await updatePassword(fbUser, newPassword);
      setPasswordFeedback("Your account password has been updated.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setPasswordFeedback(
        err instanceof Error
          ? err.message
          : "Unable to update password. Confirm your current password is correct."
      );
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const size = 96;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, size, size);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.6);
          if (dataUrl.length <= 1000) {
            setPhotoURL(dataUrl);
          } else {
            setSettingsFeedback("Image too large for direct embedding; please paste a shorter image URL.");
          }
        }
      };
      if (typeof reader.result === "string") {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const renderAvatar = (sizeClass = "w-14 h-14") => {
    const initials = (user.displayName || "L")
      .split(" ")
      .map((n) => n[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();

    return photoURL || user.photoURL ? (
      <img
        src={photoURL || user.photoURL}
        alt={user.displayName}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-2xl object-cover border border-slate-300 dark:border-[#2c394a] shrink-0`}
      />
    ) : (
      <div
        className={`${sizeClass} rounded-2xl bg-[#132741] border border-[#2c394a] text-[#25afd2] font-display font-bold flex items-center justify-center shrink-0`}
      >
        {initials}
      </div>
    );
  };

  const selectTab = (tab: StudentTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6">
      {isPhoneMode && (
        <div className="mb-4 flex items-center justify-between gap-3 p-3 rounded-2xl groar-glass-surface border">
          <div className="flex items-center gap-2.5 min-w-0">
            {renderAvatar("w-9 h-9")}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-[#e9f3fb] truncate">
                {user.displayName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#9cb4cb] truncate">
                {navItems.find((n) => n.id === activeTab)?.label}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] shrink-0"
          >
            <Menu className="w-4 h-4 text-[#25afd2]" />
            Menu
          </button>
        </div>
      )}

      {isPhoneMode && mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#020d20]/75 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full groar-glass-surface border-r p-4 flex flex-col justify-between overflow-y-auto z-10">
            <div>
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-200 dark:border-[#2c394a]">
                <span className="font-display font-bold text-sm text-slate-900 dark:text-[#e9f3fb]">
                  Student Navigation
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-[#9cb4cb]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="space-y-1">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`min-h-[44px] w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      activeTab === item.id
                        ? "bg-[#132741] text-[#e9f3fb] border border-[#25afd2]/50"
                        : "text-slate-600 dark:text-[#9cb4cb] hover:bg-slate-200/70 dark:hover:bg-[#0d1928]"
                    }`}
                  >
                    <span className={activeTab === item.id ? "text-[#25afd2]" : ""}>
                      {item.icon}
                    </span>
                    {item.label}
                  </button>
                ))}
              </nav>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="mt-4 w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-red-600 dark:text-red-300 hover:bg-red-500/10 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </aside>
        </div>
      )}

      <div className={isPhoneMode ? "space-y-6" : "flex items-start gap-6"}>
        {!isPhoneMode && (
          <aside className="w-64 shrink-0 sticky top-22 rounded-2xl groar-glass-surface border p-4 flex flex-col justify-between min-h-[72vh]">
            <div className="space-y-1.5">
              <div className="flex items-center gap-3 p-2.5 mb-3 rounded-xl bg-slate-100/80 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a]">
                {renderAvatar("w-10 h-10")}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-[#e9f3fb] truncate">
                    {user.displayName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#9cb4cb] truncate">
                    {user.targetLicenceClass || "Class B Learner"}
                  </div>
                </div>
              </div>

              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    activeTab === item.id
                      ? "bg-[#132741] text-[#e9f3fb] border border-[#25afd2]/50"
                      : "text-slate-600 dark:text-[#9cb4cb] hover:text-slate-900 dark:hover:text-[#e9f3fb] hover:bg-slate-200/60 dark:hover:bg-[#0d1928]"
                  }`}
                >
                  <span className={activeTab === item.id ? "text-[#25afd2]" : ""}>
                    {item.icon}
                  </span>
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="mt-6 w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-red-600 dark:text-red-300 hover:bg-red-500/10 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </aside>
        )}

        <main className="flex-1 min-w-0 space-y-6">
          {activeTab === "dashboard" && (
            <div className="space-y-6">
              <section className="rounded-2xl groar-card-surface overflow-hidden">
                <div
                  className="h-1.5 w-full"
                  style={{
                    background:
                      "linear-gradient(90deg, #25afd2 0%, #6de18b 55%, #e2b000 100%)",
                  }}
                />
                <div className="p-6 sm:p-8 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      {renderAvatar("w-16 h-16")}
                      <div>
                        <div className="text-xs font-mono text-[#25afd2]">
                          {getTimeGreeting()}, {user.displayName} · {todayFormatted}
                        </div>
                        <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-[#e9f3fb] mt-1">
                          Welcome to Maranatha Academy Driving Theory!
                        </h1>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-[#25afd2]">
                      <Car className="w-5 h-5" />
                      <TrafficCone className="w-5 h-5 text-[#e2b000]" />
                    </div>
                  </div>

                  <div className="space-y-2.5 text-sm text-slate-700 dark:text-[#c7d8e8] leading-relaxed">
                    <p>
                      Preparing for your Botswana driving theory test doesn't have to be difficult. Maranatha Academy Driving Theory is designed specifically for learners in Botswana to help you study smarter, practice with confidence, and pass your learner's licence examination on your first attempt.
                    </p>
                    <p>
                      Our platform provides realistic practice tests, instant automatic marking, and learning resources based on Botswana road traffic rules.
                    </p>
                    <p>
                      Practice regularly, learn from your mistakes, track your progress, and build the confidence you need to succeed.
                    </p>
                    <p className="font-semibold text-slate-900 dark:text-[#e9f3fb]">
                      Your journey to becoming a safe and responsible driver starts here.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] text-sm italic text-slate-800 dark:text-[#6de18b]">
                    "Success on the road begins with knowledge, preparation, and practice."
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab("practice")}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] transition-colors"
                    >
                      <Play className="w-4 h-4" />
                      Start Practice Test
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("results")}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2] transition-colors"
                    >
                      <Eye className="w-4 h-4 text-[#6de18b]" />
                      View My Results
                    </button>
                  </div>
                </div>
              </section>

              <section
                className={`grid gap-4 ${
                  isPhoneMode ? "grid-cols-1" : "grid-cols-1 md:grid-cols-3"
                }`}
              >
                <div className="p-5 rounded-2xl groar-card-surface space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-[#9cb4cb]">
                    <span>Practice Tests Completed</span>
                    <ClipboardCheck className="w-4 h-4 text-[#25afd2]" />
                  </div>
                  <div className="font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-[#e9f3fb]">
                    {attempts.length}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">
                    {exams.length} published tests available
                  </div>
                </div>

                <div className="p-5 rounded-2xl groar-card-surface space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-[#9cb4cb]">
                    <span>Average Score</span>
                    <Gauge className="w-4 h-4 text-[#6de18b]" />
                  </div>
                  <div className="font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-[#e9f3fb]">
                    {averageScore}%
                  </div>
                  <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">
                    Pass rate: {passRate}% · Best: {bestScore}%
                  </div>
                </div>

                <div className="p-5 rounded-2xl groar-card-surface space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-[#9cb4cb]">
                    <span>Recent Activity</span>
                    <Award className="w-4 h-4 text-[#e2b000]" />
                  </div>
                  {attempts.length > 0 ? (
                    <>
                      <div className="text-sm font-semibold text-slate-900 dark:text-[#e9f3fb] truncate">
                        {attempts[0].examTitle}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#9cb4cb] font-mono">
                        {attempts[0].score}/{attempts[0].totalMarks} ({attempts[0].percentage}%) ·{" "}
                        {new Date(attempts[0].createdAt).toLocaleDateString()}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-sm font-semibold text-slate-900 dark:text-[#e9f3fb]">
                        No attempts yet
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">
                        Start your first practice test above
                      </div>
                    </>
                  )}
                </div>
              </section>

              {sentReports.length > 0 && (
                <section className="p-4 sm:p-5 rounded-2xl groar-card-surface border border-[#25afd2]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#25afd2]/15 text-[#25afd2] flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 dark:text-[#e9f3fb]">
                        You have {sentReports.length} official performance{" "}
                        {sentReports.length === 1 ? "report" : "reports"} from your instructor
                      </div>
                      <div className="text-xs text-slate-600 dark:text-[#9cb4cb]">
                        Latest overall score: {sentReports[0].totalObtained}/
                        {sentReports[0].totalPossible} ({sentReports[0].overallPercentage}%) · Sent{" "}
                        {new Date(sentReports[0].createdAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const file = downloadPdfFromSentReport(sentReports[0]);
                        setReportNotice(`Downloaded ${file}`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Latest PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("results")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2] whitespace-nowrap"
                    >
                      View All
                    </button>
                  </div>
                </section>
              )}

              <section className="p-5 rounded-2xl groar-card-surface space-y-3">
                <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-[#e9f3fb]">
                  <Megaphone className="w-4 h-4 text-[#e2b000]" />
                  Student Notice Board
                </div>

                <div className="p-4 rounded-xl bg-slate-100 dark:bg-[#091628] border border-amber-500/40 space-y-2">
                  <div className="font-display text-xs sm:text-sm font-bold tracking-wide text-amber-800 dark:text-[#e2b000]">
                    TRANSPORT BOTSWANA PASS MARK
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm font-semibold">
                    <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-[#6de18b]">
                      26 marks and above = PASS.
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300">
                      Below 26 marks = FAIL.
                    </div>
                  </div>
                </div>

                {announcements.length > 0 && (
                  <div className="space-y-2.5">
                    {announcements.slice(0, 3).map((ann) => (
                      <div
                        key={ann.id}
                        className="p-3.5 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a]"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#9cb4cb]">
                          <span>{ann.category}</span>
                          <span className="font-mono">
                            {new Date(ann.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="font-semibold text-sm text-slate-900 dark:text-[#e9f3fb] mt-1">
                          {ann.title}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-[#9cb4cb] mt-1">
                          {ann.message}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section
                className={`grid gap-5 ${
                  isPhoneMode ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-2"
                }`}
              >
                <div className="p-5 rounded-2xl groar-card-surface space-y-4">
                  <h2 className="font-display font-bold text-base text-slate-900 dark:text-[#e9f3fb]">
                    Score Trend Over Time
                  </h2>
                  {trendData.length === 0 ? (
                    <div className="h-56 flex items-center justify-center text-xs text-slate-500 dark:text-[#9cb4cb]">
                      Complete a practice test to view your score trend.
                    </div>
                  ) : (
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={trendData}>
                          <defs>
                            <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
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
                          />
                          <Area
                            type="monotone"
                            dataKey="score"
                            stroke="#25afd2"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#scoreGrad)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="p-5 rounded-2xl groar-card-surface space-y-4">
                  <h2 className="font-display font-bold text-base text-slate-900 dark:text-[#e9f3fb]">
                    Performance by Road Topic
                  </h2>
                  {categoryData.length === 0 ? (
                    <div className="h-56 flex items-center justify-center text-xs text-slate-500 dark:text-[#9cb4cb]">
                      Topic breakdown appears after your first completed test.
                    </div>
                  ) : (
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={categoryData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#2c394a" opacity={0.4} />
                          <XAxis dataKey="category" stroke="#9cb4cb" fontSize={11} />
                          <YAxis domain={[0, 100]} stroke="#9cb4cb" fontSize={11} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#091628",
                              borderColor: "#2c394a",
                              color: "#e9f3fb",
                              borderRadius: "10px",
                              fontSize: "12px",
                            }}
                          />
                          <Bar dataKey="average" fill="#6de18b" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {activeTab === "practice" && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#e9f3fb]">
                  Practice Tests
                </h1>
                <p className="text-sm text-slate-600 dark:text-[#9cb4cb] mt-1">
                  Choose a Botswana learner's licence practice test to start immediately.
                </p>
              </div>

              {exams.length === 0 ? (
                <div className="p-8 rounded-2xl groar-card-surface text-center text-sm text-slate-500 dark:text-[#9cb4cb]">
                  No published practice tests are available right now. Check back soon.
                </div>
              ) : (
                <div
                  className={`grid gap-4 ${
                    isPhoneMode ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2"
                  }`}
                >
                  {exams.map((exam) => {
                    const examAttempts = attempts.filter((a) => a.examId === exam.id);
                    const bestForExam =
                      examAttempts.length > 0
                        ? Math.max(...examAttempts.map((a) => a.percentage))
                        : null;
                    return (
                      <div
                        key={exam.id}
                        className="p-5 rounded-2xl groar-card-surface flex flex-col justify-between gap-4 hover:border-[#25afd2]/60 transition-colors"
                      >
                        <div className="space-y-2">
                          <div className="text-xs font-mono text-[#25afd2]">
                            {exam.category} · {exam.questions.length} Questions ·{" "}
                            {exam.durationMinutes} mins
                          </div>
                          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#e9f3fb]">
                            {exam.title}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-[#9cb4cb] leading-relaxed">
                            {exam.description}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-slate-200 dark:border-[#2c394a] flex flex-wrap items-center justify-between gap-2.5">
                          <div className="text-xs font-mono text-slate-500 dark:text-[#9cb4cb]">
                            <span>Pass: {exam.passMarkPercent}%</span>
                            {examAttempts.length > 0 && (
                              <span>
                                {" "}
                                · Attempts: {examAttempts.length} · Best: {bestForExam}%
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => onStartExam(exam)}
                            className="min-h-[42px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] transition-colors shrink-0"
                          >
                            {examAttempts.length > 0 ? (
                              <>
                                <RotateCcw className="w-3.5 h-3.5" />
                                Retake Test
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5" />
                                Start Practice Test
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === "results" && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#e9f3fb]">
                  My Results
                </h1>
                <p className="text-sm text-slate-600 dark:text-[#9cb4cb] mt-1">
                  Review your personal scores, download official reports sent by your instructor, and check the correct answers from your completed tests.
                </p>
              </div>

              {reportNotice && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-[#6de18b] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{reportNotice}</span>
                  </div>
                  <button type="button" onClick={() => setReportNotice(null)}>
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {sentReports.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#e9f3fb] flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#25afd2]" />
                      Official Reports Sent by Your Instructor ({sentReports.length})
                    </h2>
                  </div>

                  <div className="space-y-3">
                    {sentReports.map((rep) => (
                      <div
                        key={rep.id}
                        className="p-5 rounded-2xl groar-card-surface space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="text-xs font-mono text-[#25afd2]">
                              Sent by {rep.sentByName} ·{" "}
                              {new Date(rep.createdAt).toLocaleString("en-BW", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </div>
                            <div className="font-display font-bold text-base text-slate-900 dark:text-[#e9f3fb]">
                              {rep.title}
                            </div>
                            {rep.note && (
                              <p className="text-xs text-slate-600 dark:text-[#c7d8e8]">
                                Instructor note: {rep.note}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                            <div className="text-left sm:text-right">
                              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#9cb4cb]">
                                Overall Score
                              </div>
                              <div className="font-mono text-xl font-extrabold tabular-nums text-slate-900 dark:text-[#e9f3fb]">
                                {rep.totalObtained}/{rep.totalPossible}{" "}
                                <span className="text-sm font-bold text-[#25afd2]">
                                  ({rep.overallPercentage}%)
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                const file = downloadPdfFromSentReport(rep);
                                setReportNotice(`Downloaded ${file}`);
                              }}
                              className="min-h-[42px] sm:min-h-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] whitespace-nowrap shrink-0"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download PDF
                            </button>
                          </div>
                        </div>

                        {rep.rows.length > 0 && (
                          <div className="pt-3 border-t border-slate-200 dark:border-[#2c394a] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                            {rep.rows.map((r, rIdx) => (
                              <div
                                key={`${rep.id}-row-${rIdx}`}
                                className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-slate-100/80 dark:bg-[#091628]"
                              >
                                <div className="min-w-0">
                                  <span className="font-mono font-semibold text-[#25afd2]">
                                    {r.sequenceLabel}
                                  </span>{" "}
                                  <span className="text-slate-700 dark:text-[#e9f3fb] truncate">
                                    · {r.examTitle}
                                  </span>
                                </div>
                                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-[#e9f3fb] shrink-0">
                                  {r.score}/{r.totalMarks} ({r.percentage}%)
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {attempts.length === 0 ? (
                <div className="p-8 rounded-2xl groar-card-surface text-center text-sm text-slate-500 dark:text-[#9cb4cb]">
                  You have not completed any practice tests yet.
                </div>
              ) : isPhoneMode ? (
                <div className="space-y-3">
                  {attempts.map((a) => {
                    const matchingExam = exams.find((e) => e.id === a.examId);
                    const pct = Math.max(0, Math.min(100, a.percentage));
                    return (
                      <div key={a.id} className="p-4 rounded-2xl groar-card-surface space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-slate-900 dark:text-[#e9f3fb]">
                              {a.examTitle}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-[#9cb4cb] font-mono mt-0.5">
                              {new Date(a.createdAt).toLocaleDateString()} ·{" "}
                              <span
                                className={
                                  a.passed
                                    ? "text-emerald-700 dark:text-[#6de18b] font-semibold"
                                    : "text-amber-700 dark:text-[#e2b000] font-semibold"
                                }
                              >
                                {a.passed ? "Passed" : "Needs Practice"}
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono text-xl font-extrabold tabular-nums text-slate-900 dark:text-[#e9f3fb]">
                              {a.score}/{a.totalMarks}
                            </div>
                            <div className="font-mono text-xs font-semibold tabular-nums text-[#25afd2]">
                              {pct}%
                            </div>
                          </div>
                        </div>

                        <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-[#091628] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: a.passed ? "#10b981" : "#e2b000",
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#2c394a] text-xs">
                          <span className="text-slate-600 dark:text-[#9cb4cb] font-mono">
                            Score: {a.score} out of {a.totalMarks}
                          </span>
                          <div className="flex items-center gap-3">
                            {matchingExam && (
                              <button
                                type="button"
                                onClick={() => onStartExam(matchingExam)}
                                className="font-semibold text-[#6de18b]"
                              >
                                Retake
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onViewAttempt(a)}
                              className="font-semibold text-[#25afd2]"
                            >
                              View Results
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-2xl groar-card-surface overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm min-w-[660px]">
                      <thead className="bg-slate-100 dark:bg-[#091628] border-b border-slate-200 dark:border-[#2c394a] text-xs text-slate-600 dark:text-[#9cb4cb]">
                        <tr>
                          <th className="px-5 py-3.5 font-semibold">Practice Test</th>
                          <th className="px-5 py-3.5 font-semibold">Date</th>
                          <th className="px-5 py-3.5 font-semibold text-right">Marks Obtained</th>
                          <th className="px-5 py-3.5 font-semibold text-right">Progress</th>
                          <th className="px-5 py-3.5 font-semibold">Outcome</th>
                          <th className="px-5 py-3.5 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#2c394a]">
                        {attempts.map((a) => {
                          const matchingExam = exams.find((e) => e.id === a.examId);
                          const pct = Math.max(0, Math.min(100, a.percentage));
                          return (
                            <tr
                              key={a.id}
                              className="hover:bg-slate-100/60 dark:hover:bg-[#091628]/60 transition-colors"
                            >
                              <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-[#e9f3fb]">
                                {a.examTitle}
                              </td>
                              <td className="px-5 py-3.5 font-mono text-xs text-slate-500 dark:text-[#9cb4cb]">
                                {new Date(a.createdAt).toLocaleDateString()}
                              </td>
                              <td className="px-5 py-3.5 font-mono text-base font-extrabold text-right tabular-nums text-slate-900 dark:text-[#e9f3fb]">
                                {a.score}/{a.totalMarks}
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                <div className="inline-flex items-center justify-end gap-2.5">
                                  <div className="w-20 h-2 rounded-full bg-slate-200 dark:bg-[#091628] overflow-hidden">
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${pct}%`,
                                        backgroundColor: a.passed ? "#10b981" : "#e2b000",
                                      }}
                                    />
                                  </div>
                                  <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-[#e9f3fb] w-10 text-right">
                                    {pct}%
                                  </span>
                                </div>
                              </td>
                              <td className="px-5 py-3.5 text-xs font-semibold">
                                <span
                                  className={
                                    a.passed
                                      ? "text-emerald-700 dark:text-[#6de18b]"
                                      : "text-amber-700 dark:text-[#e2b000]"
                                  }
                                >
                                  {a.passed ? "Passed" : "Needs Practice"}
                                </span>
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => onViewAttempt(a)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2] whitespace-nowrap"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-[#25afd2]" />
                                    Review
                                  </button>
                                  {matchingExam && (
                                    <button
                                      type="button"
                                      onClick={() => onStartExam(matchingExam)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] whitespace-nowrap"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      Retake
                                    </button>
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

          {activeTab === "progress" && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#e9f3fb]">
                  Progress
                </h1>
                <p className="text-sm text-slate-600 dark:text-[#9cb4cb] mt-1">
                  Track your readiness across Botswana learner's licence topics.
                </p>
              </div>

              <div
                className={`grid gap-4 ${
                  isPhoneMode ? "grid-cols-1" : "grid-cols-1 md:grid-cols-3"
                }`}
              >
                <div className="p-5 rounded-2xl groar-card-surface">
                  <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">Best Score</div>
                  <div className="font-mono text-3xl font-bold tabular-nums text-[#6de18b] mt-1">
                    {bestScore}%
                  </div>
                </div>
                <div className="p-5 rounded-2xl groar-card-surface">
                  <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">Overall Pass Rate</div>
                  <div className="font-mono text-3xl font-bold tabular-nums text-[#25afd2] mt-1">
                    {passRate}%
                  </div>
                </div>
                <div className="p-5 rounded-2xl groar-card-surface">
                  <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">Total Attempts</div>
                  <div className="font-mono text-3xl font-bold tabular-nums text-[#e2b000] mt-1">
                    {attempts.length}
                  </div>
                </div>
              </div>

              <div className="p-5 rounded-2xl groar-card-surface space-y-4">
                <h2 className="font-display font-bold text-base text-slate-900 dark:text-[#e9f3fb]">
                  Topic Mastery Breakdown
                </h2>
                {categoryData.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#9cb4cb]">
                    Complete practice tests to measure mastery per road safety category.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {categoryData.map((item) => (
                      <div key={item.category} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800 dark:text-[#e9f3fb]">
                            {item.category}
                          </span>
                          <span className="font-mono tabular-nums text-[#25afd2]">
                            {item.average}%
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-[#091628] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#25afd2]"
                            style={{ width: `${item.average}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "resources" && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#e9f3fb]">
                  Learning Resources
                </h1>
                <p className="text-sm text-slate-600 dark:text-[#9cb4cb] mt-1">
                  Essential Botswana road traffic rules, signs, and safe driving principles.
                </p>
              </div>

              <div
                className={`grid gap-4 ${
                  isPhoneMode ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2"
                }`}
              >
                {BOTSWANA_STUDY_MODULES.map((mod) => (
                  <div key={mod.title} className="p-5 rounded-2xl groar-card-surface space-y-3">
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#e9f3fb]">
                      {mod.title}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-[#9cb4cb] leading-relaxed">
                      {mod.summary}
                    </p>
                    <ul className="space-y-2 pt-2 border-t border-slate-200 dark:border-[#2c394a]">
                      {mod.highlights.map((h) => (
                        <li
                          key={h}
                          className="flex items-start gap-2 text-xs text-slate-800 dark:text-[#e9f3fb]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#6de18b] shrink-0 mt-0.5" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "profile" && (
            <div className="p-6 rounded-2xl groar-card-surface space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                {renderAvatar("w-20 h-20")}
                <div>
                  <h1 className="font-display text-xl font-bold text-slate-900 dark:text-[#e9f3fb]">
                    {user.displayName}
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-[#9cb4cb]">{user.email}</p>
                  <p className="text-xs text-[#25afd2] mt-1">
                    {user.targetLicenceClass || "Class B (Light Motor Vehicle)"}
                  </p>
                </div>
              </div>

              <div
                className={`grid gap-4 pt-4 border-t border-slate-200 dark:border-[#2c394a] text-sm ${
                  isPhoneMode ? "grid-cols-1" : "grid-cols-2"
                }`}
              >
                <div>
                  <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">Phone Number</div>
                  <div className="font-medium text-slate-900 dark:text-[#e9f3fb] mt-0.5">
                    {user.phone || "Not set"}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">Member Since</div>
                  <div className="font-mono text-slate-900 dark:text-[#e9f3fb] mt-0.5">
                    {new Date(user.createdAt).toLocaleDateString()}
                  </div>
                </div>
                <div className={isPhoneMode ? "" : "col-span-2"}>
                  <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">Study Goal / Bio</div>
                  <div className="text-slate-800 dark:text-[#e9f3fb] mt-0.5">
                    {user.bio || "Preparing to pass the Botswana learner's driving theory exam."}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab("settings")}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#25afd2] text-[#020d20]"
              >
                <Settings className="w-3.5 h-3.5" />
                Edit Profile in Settings
              </button>
            </div>
          )}

          {activeTab === "settings" && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#e9f3fb]">
                  Settings
                </h1>
                <p className="text-sm text-slate-600 dark:text-[#9cb4cb] mt-1">
                  Manage your profile, picture, appearance, notifications, password, and privacy preferences.
                </p>
              </div>

              {settingsFeedback && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-[#6de18b] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{settingsFeedback}</span>
                </div>
              )}

              <form onSubmit={handleSaveSettings} className="space-y-6">
                <div className="p-6 rounded-2xl groar-card-surface space-y-4">
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#e9f3fb]">
                    Profile Information & Picture
                  </h2>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    {renderAvatar("w-16 h-16")}
                    <div className="flex-1 space-y-2">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb]">
                        Profile Picture URL or Upload
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={photoURL}
                          onChange={(e) => setPhotoURL(e.target.value)}
                          placeholder="https://..."
                          className="flex-1 min-w-[180px] px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                        />
                        <label className="px-3 py-2 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] cursor-pointer">
                          Upload Photo
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleAvatarUpload}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  <div
                    className={`grid gap-4 ${
                      isPhoneMode ? "grid-cols-1" : "grid-cols-2"
                    }`}
                  >
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                        Phone Number
                      </label>
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+267 ..."
                        className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                        Target Licence Class
                      </label>
                      <select
                        value={targetLicenceClass}
                        onChange={(e) => setTargetLicenceClass(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                      >
                        <option value="Class A (Motorcycle)">Class A (Motorcycle)</option>
                        <option value="Class B (Light Motor Vehicle)">Class B (Light Motor Vehicle)</option>
                        <option value="Class C (Heavy Motor Vehicle)">Class C (Heavy Motor Vehicle)</option>
                        <option value="Class EC (Articulated Vehicle)">Class EC (Articulated Vehicle)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                        Study Bio
                      </label>
                      <input
                        type="text"
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Your driving theory goal..."
                        className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-6 rounded-2xl groar-card-surface space-y-4">
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#e9f3fb]">
                    Appearance & Preferences
                  </h2>

                  <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-200 dark:border-[#2c394a]">
                    <div>
                      <div className="text-sm font-medium text-slate-900 dark:text-[#e9f3fb]">
                        Theme Mode
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">
                        Switch between Light Mode and Dark Mode
                      </div>
                    </div>
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a]">
                      <button
                        type="button"
                        onClick={() => onToggleTheme(false)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          !isDark
                            ? "bg-white text-slate-900 shadow-sm"
                            : "text-[#9cb4cb]"
                        }`}
                      >
                        <Sun className="w-3.5 h-3.5" />
                        Light
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleTheme(true)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          isDark
                            ? "bg-[#132741] text-[#e9f3fb]"
                            : "text-slate-600"
                        }`}
                      >
                        <Moon className="w-3.5 h-3.5 text-[#25afd2]" />
                        Dark
                      </button>
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-4 py-2 cursor-pointer">
                    <div className="flex items-center gap-3">
                      <Bell className="w-4 h-4 text-[#25afd2]" />
                      <div>
                        <div className="text-sm font-medium text-slate-900 dark:text-[#e9f3fb]">
                          Notifications
                        </div>
                        <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">
                          Receive updates about new Botswana practice tests and results
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={notificationsEnabled}
                      onChange={(e) => setNotificationsEnabled(e.target.checked)}
                      className="h-4 w-4 accent-[#25afd2]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-4 py-2 cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-slate-900 dark:text-[#e9f3fb]">
                        Study Reminders
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#9cb4cb]">
                        Keep daily learner's theory practice reminders enabled
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={studyReminders}
                      onChange={(e) => setStudyReminders(e.target.checked)}
                      className="h-4 w-4 accent-[#25afd2]"
                    />
                  </label>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] disabled:opacity-60"
                    >
                      {savingSettings ? "Saving..." : "Save Profile & Preferences"}
                    </button>
                  </div>
                </div>
              </form>

              <form
                onSubmit={handlePasswordSubmit}
                className="p-6 rounded-2xl groar-card-surface space-y-4"
              >
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#e2b000]" />
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#e9f3fb]">
                    Change Password
                  </h2>
                </div>
                {passwordFeedback && (
                  <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] text-xs text-slate-700 dark:text-[#9cb4cb]">
                    {passwordFeedback}
                  </div>
                )}
                <div
                  className={`grid gap-3 ${
                    isPhoneMode ? "grid-cols-1" : "grid-cols-3"
                  }`}
                >
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    className="px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                  />
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password"
                    className="px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                  />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a]"
                >
                  Update Password
                </button>
              </form>

              <div className="p-6 rounded-2xl groar-card-surface space-y-2">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#6de18b]" />
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#e9f3fb]">
                    Privacy Settings
                  </h2>
                </div>
                <p className="text-xs text-slate-600 dark:text-[#9cb4cb] leading-relaxed">
                  Your test attempts, scores, and profile details are private to your account and Maranatha Academy Driving Theory administrators for academic support and learner readiness tracking.
                </p>
              </div>
            </div>
          )}

          {activeTab === "help" && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#e9f3fb]">
                  Help & Support
                </h1>
                <p className="text-sm text-slate-600 dark:text-[#9cb4cb] mt-1">
                  Answers to common questions about Botswana learner's licence practice tests.
                </p>
              </div>

              <div className="space-y-3">
                {SUPPORT_FAQS.map((faq) => (
                  <div key={faq.q} className="p-5 rounded-2xl groar-card-surface space-y-1.5">
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-[#e9f3fb]">
                      {faq.q}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-[#9cb4cb] leading-relaxed">
                      {faq.a}
                    </p>
                  </div>
                ))}
              </div>

              <div className="p-5 rounded-2xl groar-card-surface flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-[#25afd2] shrink-0 mt-0.5" />
                <div className="text-xs text-slate-600 dark:text-[#9cb4cb] space-y-1">
                  <div className="font-semibold text-sm text-slate-900 dark:text-[#e9f3fb]">
                    Maranatha Academy Support Desk
                  </div>
                  <p>
                    Need assistance with your learner's licence preparation or account access? Contact your academy instructor during office hours (Monday – Friday, 08:00 – 17:00 CAT).
                  </p>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
