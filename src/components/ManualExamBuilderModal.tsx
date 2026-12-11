import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FileImage,
  KeyRound,
  Layers,
  ListChecks,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { Exam, ExamQuestion, QuestionType } from "../types";
import { uploadDiagramToFirestore } from "../services/db";
import { uploadDiagramFile } from "../services/portalApi";
import { DiagramImage } from "./DiagramImage";

interface ManualExamBuilderModalProps {
  mode: "create" | "edit";
  exam?: Exam | null;
  initialQuestions?: ExamQuestion[];
  initialQuestionCount?: number;
  initialMeta?: {
    title?: string;
    category?: string;
    description?: string;
    durationMinutes?: number;
  };
  isPhoneMode: boolean;
  serverToken?: string | null;
  onSave: (payload: {
    title: string;
    description: string;
    category: string;
    durationMinutes: number;
    passMarkPercent: number;
    published: boolean;
    questions: ExamQuestion[];
  }) => Promise<void>;
  onClose: () => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;
const MAX_MANUAL_QUESTIONS = 50;

function makeBlankQuestion(number: number): ExamQuestion {
  return {
    id: `q_${Date.now()}_${number}_${Math.random().toString(36).slice(2, 6)}`,
    number,
    text: "",
    type: "mcq",
    options: ["", "", "", ""],
    correctAnswer: "",
    markingRubric: "Award 1 mark for selecting the correct option.",
    expectedResponse: "",
    marks: 1,
    explanation: "",
  };
}

function normalizeQuestionForBuilder(q: ExamQuestion, index: number): ExamQuestion {
  const paddedOptions =
    q.type === "short_answer"
      ? []
      : [0, 1, 2, 3].map((i) => (q.options && q.options[i] !== undefined ? String(q.options[i]) : ""));
  return {
    ...q,
    id: q.id || `q_${Date.now()}_${index + 1}`,
    number: index + 1,
    type: q.type === "short_answer" ? "short_answer" : "mcq",
    options: paddedOptions,
    marks: Number(q.marks) > 0 ? Number(q.marks) : 1,
    markingRubric: q.markingRubric || "Award 1 mark for selecting the correct option.",
    explanation: q.explanation || "",
  };
}

function getSelectedOptionIndex(q: ExamQuestion): number {
  if (q.type !== "mcq") return -1;
  const key = (q.correctAnswer || "").trim();
  if (!key) return -1;

  const exactIdx = q.options.findIndex(
    (opt) => opt.trim().length > 0 && opt.trim().toLowerCase() === key.toLowerCase()
  );
  if (exactIdx !== -1) return exactIdx;

  const letterMatch = key.match(/^([A-D])$/i);
  if (letterMatch) {
    return letterMatch[1].toUpperCase().charCodeAt(0) - 65;
  }
  return -1;
}

export const ManualExamBuilderModal: React.FC<ManualExamBuilderModalProps> = ({
  mode,
  exam,
  initialQuestions,
  initialQuestionCount,
  initialMeta,
  isPhoneMode,
  serverToken,
  onSave,
  onClose,
}) => {
  const [title, setTitle] = useState(exam?.title || initialMeta?.title || "");
  const [description, setDescription] = useState(
    exam?.description || initialMeta?.description || ""
  );
  const [category, setCategory] = useState(
    exam?.category || initialMeta?.category || "Road Signs"
  );
  const [durationMinutes, setDurationMinutes] = useState(
    exam?.durationMinutes || initialMeta?.durationMinutes || 30
  );
  const [passMarkPercent, setPassMarkPercent] = useState(exam?.passMarkPercent || 75);
  const [published, setPublished] = useState(exam?.published ?? true);

  const [questions, setQuestions] = useState<ExamQuestion[]>(() => {
    if (exam?.questions?.length) {
      return exam.questions
        .slice(0, MAX_MANUAL_QUESTIONS)
        .map((q, idx) => normalizeQuestionForBuilder(q, idx));
    }
    if (initialQuestions?.length) {
      return initialQuestions
        .slice(0, MAX_MANUAL_QUESTIONS)
        .map((q, idx) => normalizeQuestionForBuilder(q, idx));
    }
    const count = Math.max(
      1,
      Math.min(MAX_MANUAL_QUESTIONS, initialQuestionCount || 1)
    );
    return Array.from({ length: count }, (_, idx) => makeBlankQuestion(idx + 1));
  });

  const [activeIndex, setActiveIndex] = useState(0);
  const [viewMode, setViewMode] = useState<"scroll" | "sheet">("scroll");
  const [targetCountInput, setTargetCountInput] = useState<string>(() =>
    String(
      Math.max(
        1,
        Math.min(
          MAX_MANUAL_QUESTIONS,
          exam?.questions?.length ||
            initialQuestions?.length ||
            initialQuestionCount ||
            1
        )
      )
    )
  );
  const [pendingTrimCount, setPendingTrimCount] = useState<number | null>(null);
  const [uploadingFiles, setUploadingFiles] = useState<Record<string, string>>({});
  const [localPreviews, setLocalPreviews] = useState<
    Record<string, { url: string; filename: string }>
  >({});
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pendingScrollIdx, setPendingScrollIdx] = useState<number | null>(null);
  const cardRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const pendingUploadsRef = useRef<
    Map<string, Promise<{ url: string; filename: string } | null>>
  >(new Map());
  const localPreviewsRef = useRef<Record<string, { url: string; filename: string }>>({});

  useEffect(() => {
    localPreviewsRef.current = localPreviews;
  }, [localPreviews]);

  useEffect(() => {
    return () => {
      Object.values(localPreviewsRef.current).forEach((p) => {
        if (p.url.startsWith("blob:")) {
          URL.revokeObjectURL(p.url);
        }
      });
    };
  }, []);

  useEffect(() => {
    if (pendingScrollIdx === null || viewMode !== "scroll") return;
    const el = cardRefs.current[pendingScrollIdx];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      setPendingScrollIdx(null);
    }
  }, [pendingScrollIdx, questions.length, viewMode]);

  const scrollToQuestion = (idx: number) => {
    setActiveIndex(idx);
    setViewMode("scroll");
    setPendingScrollIdx(idx);
  };

  const completionStats = useMemo(() => {
    let withText = 0;
    let withKey = 0;
    let withDiagram = 0;
    for (const q of questions) {
      if (q.text.trim()) withText += 1;
      if (q.type === "mcq") {
        if (getSelectedOptionIndex(q) !== -1 && (q.correctAnswer || "").trim()) withKey += 1;
      } else if ((q.expectedResponse || q.correctAnswer || "").trim()) {
        withKey += 1;
      }
      if (q.diagramUrl || localPreviews[q.id]?.url) withDiagram += 1;
    }
    return { withText, withKey, withDiagram };
  }, [questions, localPreviews]);

  const updateQuestionAt = (index: number, updater: (prev: ExamQuestion) => ExamQuestion) => {
    setQuestions((prev) => prev.map((q, i) => (i === index ? updater(q) : q)));
  };

  const updateQuestionById = (qId: string, updater: (prev: ExamQuestion) => ExamQuestion) => {
    setQuestions((prev) => prev.map((q) => (q.id === qId ? updater(q) : q)));
  };

  const handleOptionChange = (qIndex: number, optIndex: number, nextValue: string) => {
    updateQuestionAt(qIndex, (q) => {
      const wasSelected = getSelectedOptionIndex(q) === optIndex;
      const nextOptions = [0, 1, 2, 3].map((i) =>
        i === optIndex ? nextValue : q.options[i] || ""
      );
      const nextCorrect = wasSelected ? nextValue : q.correctAnswer;
      return {
        ...q,
        options: nextOptions,
        correctAnswer: nextCorrect,
        expectedResponse: wasSelected ? nextValue : q.expectedResponse,
      };
    });
  };

  const handleSelectKeyLetter = (qIndex: number, optIndex: number) => {
    const letter = OPTION_LETTERS[optIndex];
    updateQuestionAt(qIndex, (q) => {
      const optText = (q.options[optIndex] || "").trim();
      const canonicalAnswer = optText || letter;
      return {
        ...q,
        correctAnswer: canonicalAnswer,
        expectedResponse: canonicalAnswer,
        markingRubric:
          q.markingRubric && !q.markingRubric.startsWith("Award ")
            ? q.markingRubric
            : `Award ${q.marks} mark${q.marks === 1 ? "" : "s"} for selecting Option ${letter}${
                optText ? ` (${optText})` : ""
              }.`,
      };
    });
  };

  const handleTypeChange = (qIndex: number, nextType: QuestionType) => {
    updateQuestionAt(qIndex, (q) => {
      if (nextType === "short_answer") {
        return {
          ...q,
          type: "short_answer",
          options: [],
        };
      }
      return {
        ...q,
        type: "mcq",
        options: [0, 1, 2, 3].map((i) => q.options[i] || ""),
      };
    });
  };

  const formatDiagramUploadError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || "Failed to upload file from PC.");
    if (raw.startsWith("{")) {
      try {
        const parsed = JSON.parse(raw) as { error?: string; path?: string };
        if (parsed.error) {
          return parsed.path ? `${parsed.error} (${parsed.path})` : parsed.error;
        }
      } catch {
        // fallback to raw message
      }
    }
    return raw;
  };

  const handleDiagramUpload = async (qIndex: number, file: File) => {
    const targetQ = questions[qIndex];
    if (!targetQ) return;
    const qId = targetQ.id;

    setError(null);
    setUploadErrors((prev) => {
      if (!prev[qId]) return prev;
      const next = { ...prev };
      delete next[qId];
      return next;
    });

    // Display the attached diagram immediately in the question card without making admin wait
    const instantBlobUrl = URL.createObjectURL(file);
    setLocalPreviews((prev) => {
      const existing = prev[qId];
      if (existing && existing.url.startsWith("blob:")) {
        URL.revokeObjectURL(existing.url);
      }
      return {
        ...prev,
        [qId]: { url: instantBlobUrl, filename: file.name },
      };
    });

    setUploadingFiles((prev) => ({
      ...prev,
      [qId]: file.name,
    }));

    const uploadTask = (async (): Promise<{ url: string; filename: string } | null> => {
      try {
        const uploaded = serverToken
          ? await uploadDiagramFile(file, serverToken)
          : await uploadDiagramToFirestore(file);
        updateQuestionById(qId, (q) => ({
          ...q,
          diagramUrl: uploaded.url,
          diagramName: uploaded.filename,
        }));
        setLocalPreviews((prev) => {
          const current = prev[qId];
          if (current && current.url === instantBlobUrl) {
            URL.revokeObjectURL(instantBlobUrl);
            const next = { ...prev };
            delete next[qId];
            return next;
          }
          return prev;
        });
        return uploaded;
      } catch (err) {
        const message = formatDiagramUploadError(err);
        setUploadErrors((prev) => ({
          ...prev,
          [qId]: message,
        }));
        setLocalPreviews((prev) => {
          const current = prev[qId];
          if (current && current.url === instantBlobUrl) {
            URL.revokeObjectURL(instantBlobUrl);
            const next = { ...prev };
            delete next[qId];
            return next;
          }
          return prev;
        });
        return null;
      } finally {
        pendingUploadsRef.current.delete(qId);
        setUploadingFiles((prev) => {
          if (!(qId in prev)) return prev;
          const next = { ...prev };
          delete next[qId];
          return next;
        });
      }
    })();

    pendingUploadsRef.current.set(qId, uploadTask);
    await uploadTask;
  };

  const handleRemoveDiagram = (qIndex: number) => {
    const targetQ = questions[qIndex];
    if (targetQ) {
      const qId = targetQ.id;
      setUploadErrors((prev) => {
        if (!prev[qId]) return prev;
        const next = { ...prev };
        delete next[qId];
        return next;
      });
      setLocalPreviews((prev) => {
        const existing = prev[qId];
        if (!existing) return prev;
        if (existing.url.startsWith("blob:")) {
          URL.revokeObjectURL(existing.url);
        }
        const next = { ...prev };
        delete next[qId];
        return next;
      });
    }
    updateQuestionAt(qIndex, (q) => {
      const { diagramUrl: _u, diagramName: _n, ...rest } = q;
      return rest;
    });
  };

  const hasEnteredContent = (q: ExamQuestion) =>
    Boolean(
      q.text.trim() ||
        q.diagramUrl ||
        localPreviews[q.id] ||
        q.options.some((o) => o.trim().length > 0) ||
        q.explanation?.trim()
    );

  const applyQuestionCount = (desiredRaw: number, forceTrim = false) => {
    setError(null);
    const desired = Math.max(1, Math.min(MAX_MANUAL_QUESTIONS, Math.round(desiredRaw) || 1));
    setTargetCountInput(String(desired));

    if (desired === questions.length) {
      setPendingTrimCount(null);
      return;
    }

    if (desired > questions.length) {
      const firstAddedIdx = questions.length;
      setPendingTrimCount(null);
      setQuestions((prev) => {
        const existing = prev.map((q, idx) => normalizeQuestionForBuilder(q, idx));
        const expanded = [...existing];
        for (let i = existing.length + 1; i <= desired; i++) {
          expanded.push(makeBlankQuestion(i));
        }
        return expanded;
      });
      setActiveIndex(firstAddedIdx);
      setPendingScrollIdx(firstAddedIdx);
      return;
    }

    const trailingWithData = questions.slice(desired).some(hasEnteredContent);
    if (trailingWithData && !forceTrim) {
      setPendingTrimCount(desired);
      return;
    }

    setPendingTrimCount(null);
    setQuestions((prev) =>
      prev.slice(0, desired).map((q, idx) => ({ ...q, number: idx + 1 }))
    );
    setActiveIndex((prevIdx) => Math.min(prevIdx, desired - 1));
  };

  const handleAddNextQuestion = () => {
    setError(null);
    setPendingTrimCount(null);
    if (questions.length >= MAX_MANUAL_QUESTIONS) {
      setError(`Maximum of ${MAX_MANUAL_QUESTIONS} manual questions per test reached.`);
      return;
    }
    const nextNum = questions.length + 1;
    setQuestions((prev) => [...prev, makeBlankQuestion(nextNum)]);
    setTargetCountInput(String(nextNum));
    setViewMode("scroll");
    setActiveIndex(nextNum - 1);
    setPendingScrollIdx(nextNum - 1);
  };

  const handleRemoveQuestion = (idxToRemove: number) => {
    if (questions.length <= 1) return;
    setPendingTrimCount(null);
    const nextLen = questions.length - 1;
    setQuestions((prev) =>
      prev
        .filter((_, idx) => idx !== idxToRemove)
        .map((q, idx) => ({ ...q, number: idx + 1 }))
    );
    setTargetCountInput(String(nextLen));
    setActiveIndex((prevIdx) => {
      if (prevIdx >= questions.length - 1) return Math.max(0, questions.length - 2);
      if (idxToRemove < prevIdx) return Math.max(0, prevIdx - 1);
      return prevIdx;
    });
  };

  const handleSaveExam = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError("Please enter an examination title at the top before saving.");
      return;
    }

    setSaving(true);
    const resolvedUploads = new Map<string, { url: string; filename: string }>();
    if (pendingUploadsRef.current.size > 0) {
      const entries = Array.from(pendingUploadsRef.current.entries());
      const settled = await Promise.all(
        entries.map(async ([qId, promise]) => ({ qId, result: await promise }))
      );
      for (const item of settled) {
        if (item.result) {
          resolvedUploads.set(item.qId, item.result);
        }
      }
    }

    const syncedQuestions = questions.map((q) => {
      const uploaded = resolvedUploads.get(q.id);
      return uploaded
        ? { ...q, diagramUrl: uploaded.url, diagramName: uploaded.filename }
        : q;
    });

    const isQuestionEmpty = (q: ExamQuestion) =>
      !q.text.trim() &&
      !q.diagramUrl &&
      q.options.every((o) => !o.trim()) &&
      !q.explanation?.trim();

    let lastNonEmpty = -1;
    for (let i = syncedQuestions.length - 1; i >= 0; i--) {
      if (!isQuestionEmpty(syncedQuestions[i])) {
        lastNonEmpty = i;
        break;
      }
    }

    if (lastNonEmpty === -1) {
      setSaving(false);
      setError("Please enter at least Question 1 before saving this test.");
      scrollToQuestion(0);
      return;
    }

    const activeSlice = syncedQuestions.slice(0, lastNonEmpty + 1);
    const finalized: ExamQuestion[] = [];

    for (let i = 0; i < activeSlice.length; i++) {
      const q = activeSlice[i];
      if (!q.text.trim()) {
        setSaving(false);
        setError(`Question ${i + 1} is missing question text. Complete or remove Question ${i + 1}.`);
        scrollToQuestion(i);
        return;
      }

      if (q.type === "mcq") {
        const cleanedOptions = [0, 1, 2, 3].map((idx) => (q.options[idx] || "").trim());
        const nonEmptyOpts = cleanedOptions.filter(Boolean);
        if (nonEmptyOpts.length < 2) {
          setSaving(false);
          setError(`Question ${i + 1} needs at least 2 options filled (A–D).`);
          scrollToQuestion(i);
          return;
        }
        const selectedIdx = getSelectedOptionIndex(q);
        if (selectedIdx === -1 || !cleanedOptions[selectedIdx]) {
          setSaving(false);
          setError(
            `Question ${i + 1} needs a Marking Key selected (click A, B, C, or D under Question ${i + 1}).`
          );
          scrollToQuestion(i);
          return;
        }
        const correctText = cleanedOptions[selectedIdx];
        const compactOptions = cleanedOptions.map((opt, idx) => opt || `Option ${OPTION_LETTERS[idx]}`);
        finalized.push({
          ...q,
          number: i + 1,
          text: q.text.trim(),
          options: compactOptions,
          correctAnswer: correctText,
          expectedResponse: correctText,
          markingRubric:
            q.markingRubric.trim() ||
            `Award ${q.marks} mark${q.marks === 1 ? "" : "s"} for selecting Option ${
              OPTION_LETTERS[selectedIdx]
            } (${correctText}).`,
          explanation: (q.explanation || "").trim(),
        });
      } else {
        const expected = (q.expectedResponse || q.correctAnswer || "").trim();
        if (!expected) {
          setSaving(false);
          setError(`Question ${i + 1} needs an expected marking key response.`);
          scrollToQuestion(i);
          return;
        }
        finalized.push({
          ...q,
          number: i + 1,
          text: q.text.trim(),
          options: [],
          correctAnswer: expected,
          expectedResponse: expected,
          markingRubric: q.markingRubric.trim() || "Award full marks when key concept matches.",
          explanation: (q.explanation || "").trim(),
        });
      }
    }

    try {
      await onSave({
        title: title.trim(),
        description: description.trim(),
        category: category.trim() || "Road Signs",
        durationMinutes: Math.max(1, Math.min(300, Number(durationMinutes) || 30)),
        passMarkPercent: Math.max(0, Math.min(100, Number(passMarkPercent) || 75)),
        published,
        questions: finalized,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save examination.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#020d20]/85 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-6xl max-h-[94dvh] flex flex-col rounded-2xl groar-card-surface border border-slate-300 dark:border-[#2c394a] shadow-2xl overflow-hidden">
        {/* Top Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-[#2c394a] flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#091628]">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#25afd2]">
              {mode === "create"
                ? `Manual Exam Builder (1–${questions.length} Questions)`
                : `Edit Questions, Diagrams & Marking Keys (1–${questions.length})`}
            </div>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-[#e9f3fb]">
              {title.trim() || "Untitled Driving Theory Examination"}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-0.5 rounded-xl bg-slate-200 dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a]">
              <button
                type="button"
                onClick={() => setViewMode("scroll")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  viewMode === "scroll"
                    ? "bg-[#25afd2] text-[#020d20]"
                    : "text-slate-600 dark:text-[#9cb4cb]"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Scroll Questions (1–{questions.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode("sheet")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  viewMode === "sheet"
                    ? "bg-[#e2b000] text-[#020d20]"
                    : "text-slate-600 dark:text-[#9cb4cb]"
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                Quick Key Summary
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 dark:text-[#9cb4cb] hover:bg-slate-200 dark:hover:bg-[#132741]"
              aria-label="Close builder"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Exam Metadata Bar */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-[#2c394a] bg-white/70 dark:bg-[#0d1928]/70">
          <div
            className={`grid gap-2.5 ${
              isPhoneMode ? "grid-cols-1" : "grid-cols-12 items-end"
            }`}
          >
            <div className={isPhoneMode ? "" : "col-span-4"}>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                Test Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Botswana Road Signs Exam"
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb] focus:outline-none focus:border-[#25afd2]"
              />
            </div>

            <div className={isPhoneMode ? "" : "col-span-3"}>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                Category
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Road Signs / Rules"
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
              />
            </div>

            <div className={isPhoneMode ? "grid grid-cols-2 gap-2" : "col-span-3 grid grid-cols-2 gap-2"}>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                  Minutes
                </label>
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                  Pass %
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={passMarkPercent}
                  onChange={(e) => setPassMarkPercent(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                />
              </div>
            </div>

            <div className={isPhoneMode ? "flex items-center justify-between pt-1" : "col-span-2 flex justify-end"}>
              <button
                type="button"
                onClick={() => setPublished((p) => !p)}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                  published
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-[#6de18b]"
                    : "bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-[#e2b000]"
                }`}
              >
                {published ? "Status: Published" : "Status: Draft"}
              </button>
            </div>
          </div>

          <div className="mt-2">
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description or instructions for learners..."
              className="w-full px-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] text-slate-700 dark:text-[#c7d8e8]"
            />
          </div>
        </div>

        {/* Question Count & Quick Jump Bar (Pinned above vertical scroll area) */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-[#2c394a] bg-slate-100/90 dark:bg-[#091628] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-[#c7d8e8]">
              Questions:{" "}
              <span className="font-mono text-slate-900 dark:text-[#e9f3fb]">
                {questions.length}
              </span>{" "}
              ·{" "}
              <span className="font-mono text-[#6de18b]">
                {completionStats.withKey}/{questions.length} marking keys ready
              </span>
              {completionStats.withDiagram > 0 && (
                <span className="font-mono text-[#25afd2] ml-2">
                  · {completionStats.withDiagram} diagram
                  {completionStats.withDiagram === 1 ? "" : "s"}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyQuestionCount(15)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  questions.length === 15
                    ? "bg-[#25afd2] border-[#25afd2] text-[#020d20]"
                    : "bg-white dark:bg-[#0d1928] border-slate-300 dark:border-[#2c394a] text-slate-700 dark:text-[#e9f3fb] hover:border-[#25afd2]"
                }`}
              >
                15 Questions
              </button>
              <button
                type="button"
                onClick={() => applyQuestionCount(30)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  questions.length === 30
                    ? "bg-[#25afd2] border-[#25afd2] text-[#020d20]"
                    : "bg-white dark:bg-[#0d1928] border-slate-300 dark:border-[#2c394a] text-slate-700 dark:text-[#e9f3fb] hover:border-[#25afd2]"
                }`}
              >
                30 Questions
              </button>

              <div className="flex items-center gap-1 bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] rounded-lg px-2 py-1">
                <span className="text-[11px] text-slate-500 dark:text-[#9cb4cb]">
                  Custom:
                </span>
                <input
                  type="number"
                  min={1}
                  max={MAX_MANUAL_QUESTIONS}
                  value={targetCountInput}
                  onChange={(e) => setTargetCountInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      applyQuestionCount(Number(targetCountInput));
                    }
                  }}
                  className="w-12 text-xs font-mono bg-transparent text-slate-900 dark:text-[#e9f3fb] focus:outline-none text-center"
                  aria-label="Custom number of questions"
                />
                <button
                  type="button"
                  onClick={() => applyQuestionCount(Number(targetCountInput))}
                  className="px-2 py-0.5 rounded bg-[#132741] text-[#e9f3fb] text-[11px] font-semibold hover:bg-[#1a3456]"
                >
                  Set
                </button>
              </div>
            </div>
          </div>

          {pendingTrimCount !== null && (
            <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-xs text-amber-800 dark:text-[#e2b000] flex flex-wrap items-center justify-between gap-2">
              <span>
                Questions {pendingTrimCount + 1}–{questions.length} already have text or diagrams. Confirm setting total to {pendingTrimCount} questions?
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPendingTrimCount(null)}
                  className="px-2.5 py-1 rounded-md border border-slate-400/50 text-slate-700 dark:text-[#e9f3fb] font-semibold"
                >
                  Keep {questions.length}
                </button>
                <button
                  type="button"
                  onClick={() => applyQuestionCount(pendingTrimCount, true)}
                  className="px-2.5 py-1 rounded-md bg-red-500 text-white font-semibold"
                >
                  Confirm {pendingTrimCount} Questions
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {questions.map((q, idx) => {
              const isActive = viewMode === "scroll" && idx === activeIndex;
              const hasText = Boolean(q.text.trim());
              const hasKey =
                q.type === "mcq"
                  ? getSelectedOptionIndex(q) !== -1
                  : Boolean((q.expectedResponse || q.correctAnswer || "").trim());
              const isComplete = hasText && hasKey;
              const hasDiagram = Boolean(q.diagramUrl || localPreviews[q.id]);

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => scrollToQuestion(idx)}
                  title={`Scroll to Question ${idx + 1}${hasDiagram ? " (Diagram attached)" : ""}`}
                  className={`relative h-7 min-w-[2rem] px-1.5 rounded-lg font-mono text-xs font-semibold border transition-colors flex items-center justify-center gap-1 ${
                    isActive
                      ? "bg-[#25afd2] border-[#25afd2] text-[#020d20] shadow-sm"
                      : isComplete
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-[#6de18b]"
                      : hasText
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-[#e2b000]"
                      : "bg-white dark:bg-[#0d1928] border-slate-300 dark:border-[#2c394a] text-slate-600 dark:text-[#9cb4cb]"
                  }`}
                >
                  <span>{idx + 1}</span>
                  {hasDiagram && (
                    <FileImage
                      className={`w-3 h-3 ${isActive ? "text-[#020d20]" : "text-[#25afd2]"}`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Vertical Scrollable Questions Area */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 space-y-5 scroll-smooth">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
              <button type="button" onClick={() => setError(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {viewMode === "scroll" ? (
            <div className="space-y-6">
              {questions.map((q, qIndex) => {
                const selectedOptIdx = getSelectedOptionIndex(q);
                const inputId = `diagram-upload-${q.id}`;
                return (
                  <div
                    key={q.id}
                    ref={(el) => {
                      cardRefs.current[qIndex] = el;
                    }}
                    onFocusCapture={() => setActiveIndex(qIndex)}
                    className={`p-4 sm:p-6 rounded-2xl bg-slate-50 dark:bg-[#091628] border transition-colors space-y-5 ${
                      activeIndex === qIndex
                        ? "border-[#25afd2]/70 shadow-md"
                        : "border-slate-200 dark:border-[#2c394a]"
                    }`}
                  >
                    {/* Question Card Header */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-[#2c394a]">
                      <div className="flex items-center gap-2.5">
                        <span className="px-3 py-1 rounded-lg text-xs font-mono font-bold bg-[#25afd2]/15 text-[#25afd2] border border-[#25afd2]/30">
                          Question {qIndex + 1} of {questions.length}
                        </span>
                        <select
                          value={q.type}
                          onChange={(e) =>
                            handleTypeChange(
                              qIndex,
                              e.target.value === "short_answer" ? "short_answer" : "mcq"
                            )
                          }
                          className="px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                        >
                          <option value="mcq">Multiple Choice (A, B, C, D)</option>
                          <option value="short_answer">Short Answer</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <label className="text-xs text-slate-600 dark:text-[#9cb4cb] flex items-center gap-1.5">
                          Marks:
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={q.marks}
                            onChange={(e) =>
                              updateQuestionAt(qIndex, (prev) => ({
                                ...prev,
                                marks: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                              }))
                            }
                            className="w-16 px-2.5 py-1 rounded-lg text-xs font-mono bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                          />
                        </label>

                        {questions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveQuestion(qIndex)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-500 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 1. Question Prompt */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-[#e9f3fb] mb-1.5">
                        Question {qIndex + 1} Prompt *
                      </label>
                      <textarea
                        rows={2}
                        value={q.text}
                        onChange={(e) =>
                          updateQuestionAt(qIndex, (prev) => ({ ...prev, text: e.target.value }))
                        }
                        placeholder={`Type Question ${qIndex + 1} here...`}
                        className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb] focus:outline-none focus:border-[#25afd2]"
                      />
                    </div>

                    {/* 2. PC Diagram Attachment Space (Under Every Question) */}
                    {(() => {
                      const preview = localPreviews[q.id];
                      const activeDiagramSrc = preview?.url || q.diagramUrl;
                      const activeDiagramName = preview?.filename || q.diagramName;
                      const isUploadingThis = Boolean(uploadingFiles[q.id]);
                      return (
                        <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-[#0d1928] border border-dashed border-slate-300 dark:border-[#2c394a] space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-semibold text-slate-800 dark:text-[#e9f3fb] flex items-center gap-1.5">
                                <FileImage className="w-4 h-4 text-[#25afd2]" />
                                Question {qIndex + 1} Diagram / Lecture Picture (Optional — From PC)
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-[#9cb4cb]">
                                Upload any image (JPG, PNG, WEBP, GIF, SVG, BMP) or PDF diagram if Question {qIndex + 1} needs one.
                              </p>
                            </div>

                            <div className="flex items-center gap-2">
                              <input
                                id={inputId}
                                type="file"
                                accept="image/*,.pdf,application/pdf"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = "";
                                  if (file) void handleDiagramUpload(qIndex, file);
                                }}
                              />
                              <label
                                htmlFor={inputId}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2] cursor-pointer"
                              >
                                {isUploadingThis ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#25afd2]" />
                                ) : (
                                  <Upload className="w-3.5 h-3.5 text-[#25afd2]" />
                                )}
                                {activeDiagramSrc ? "Replace Image / PDF" : "Attach Image or PDF"}
                              </label>

                              {activeDiagramSrc && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveDiagram(qIndex)}
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-500 hover:bg-red-500/10"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>

                          {uploadErrors[q.id] && (
                            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-700 dark:text-red-300 flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2">
                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                <div>
                                  <div className="font-semibold">Diagram upload failed</div>
                                  <div className="mt-0.5 break-words">{uploadErrors[q.id]}</div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setUploadErrors((prev) => {
                                    const next = { ...prev };
                                    delete next[q.id];
                                    return next;
                                  })
                                }
                                aria-label="Dismiss upload error"
                                className="p-0.5 rounded hover:bg-red-500/15 shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          {activeDiagramSrc && (
                            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] flex flex-col items-center gap-2">
                              <DiagramImage
                                src={activeDiagramSrc}
                                filename={activeDiagramName}
                                alt={`Diagram for Question ${qIndex + 1}`}
                                className="max-h-56 w-auto max-w-full rounded-lg object-contain"
                              />
                              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono">
                                {isUploadingThis ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#25afd2] shrink-0" />
                                    <span className="text-[#25afd2]">
                                      Added immediately — saving {uploadingFiles[q.id] || activeDiagramName} to cloud...
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-[#6de18b] shrink-0" />
                                    <span className="text-emerald-700 dark:text-[#6de18b]">
                                      Attached: {activeDiagramName || "Question diagram"}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* 3. Explicit Options A, B, C, D */}
                    {q.type === "mcq" && (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-slate-700 dark:text-[#e9f3fb]">
                          Answer Options (A, B, C, D) *
                        </div>
                        <div className={`grid gap-2.5 ${isPhoneMode ? "grid-cols-1" : "grid-cols-2"}`}>
                          {OPTION_LETTERS.map((letter, optIdx) => {
                            const optVal = q.options[optIdx] || "";
                            const isCorrectOpt = selectedOptIdx === optIdx;
                            return (
                              <div
                                key={letter}
                                className={`flex items-center gap-2 p-2 rounded-xl border transition-colors ${
                                  isCorrectOpt
                                    ? "bg-emerald-500/10 border-emerald-500/50"
                                    : "bg-white dark:bg-[#0d1928] border-slate-300 dark:border-[#2c394a]"
                                }`}
                              >
                                <span
                                  className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
                                    isCorrectOpt
                                      ? "bg-[#6de18b] text-[#020d20]"
                                      : "bg-slate-200 dark:bg-[#132741] text-slate-800 dark:text-[#e9f3fb]"
                                  }`}
                                >
                                  {letter}
                                </span>
                                <input
                                  type="text"
                                  value={optVal}
                                  onChange={(e) =>
                                    handleOptionChange(qIndex, optIdx, e.target.value)
                                  }
                                  placeholder={`Enter Option ${letter}...`}
                                  className="flex-1 bg-transparent text-xs sm:text-sm text-slate-900 dark:text-[#e9f3fb] focus:outline-none"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 4. Marking Key Directly Under the Same Question */}
                    <div className="p-4 rounded-xl bg-amber-500/5 dark:bg-[#0d1928] border-2 border-[#e2b000]/45 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <KeyRound className="w-4 h-4 text-[#e2b000]" />
                          <div>
                            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-[#e9f3fb]">
                              Marking Key — Question {qIndex + 1}
                            </h3>
                            <p className="text-[11px] text-slate-500 dark:text-[#9cb4cb]">
                              Select the correct option for automatic marking and enter the student correction note.
                            </p>
                          </div>
                        </div>
                        {q.type === "mcq" && selectedOptIdx !== -1 && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-[#6de18b]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Key: Option {OPTION_LETTERS[selectedOptIdx]}
                          </span>
                        )}
                      </div>

                      {q.type === "mcq" ? (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-[#9cb4cb] mb-1.5">
                            Correct Answer Option (A, B, C, or D) *
                          </label>
                          <div className={`grid gap-2 ${isPhoneMode ? "grid-cols-2" : "grid-cols-4"}`}>
                            {OPTION_LETTERS.map((letter, optIdx) => {
                              const isSelected = selectedOptIdx === optIdx;
                              const optText = (q.options[optIdx] || "").trim();
                              return (
                                <button
                                  key={letter}
                                  type="button"
                                  onClick={() => handleSelectKeyLetter(qIndex, optIdx)}
                                  className={`px-3 py-2 rounded-xl border text-left transition-all ${
                                    isSelected
                                      ? "bg-[#e2b000] border-[#e2b000] text-[#020d20] shadow-sm"
                                      : "bg-white dark:bg-[#091628] border-slate-300 dark:border-[#2c394a] text-slate-800 dark:text-[#e9f3fb] hover:border-[#e2b000]/70"
                                  }`}
                                >
                                  <div className="font-mono text-xs font-bold">
                                    Option {letter}
                                  </div>
                                  <div
                                    className={`text-[11px] truncate mt-0.5 ${
                                      isSelected ? "text-[#020d20]/80" : "text-slate-500 dark:text-[#9cb4cb]"
                                    }`}
                                  >
                                    {optText || `Option ${letter} text`}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-[#9cb4cb] mb-1">
                            Expected Correct Answer Key *
                          </label>
                          <textarea
                            rows={2}
                            value={q.expectedResponse || q.correctAnswer}
                            onChange={(e) =>
                              updateQuestionAt(qIndex, (prev) => ({
                                ...prev,
                                correctAnswer: e.target.value,
                                expectedResponse: e.target.value,
                              }))
                            }
                            placeholder="Enter the exact expected answer for marking..."
                            className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                          />
                        </div>
                      )}

                      <div className={`grid gap-3 ${isPhoneMode ? "grid-cols-1" : "grid-cols-2"}`}>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-[#9cb4cb] mb-1">
                            Correction / Explanation (Shown to Student After Test)
                          </label>
                          <textarea
                            rows={2}
                            value={q.explanation || ""}
                            onChange={(e) =>
                              updateQuestionAt(qIndex, (prev) => ({
                                ...prev,
                                explanation: e.target.value,
                              }))
                            }
                            placeholder="Explain why this answer is right so the student learns for next time..."
                            className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-[#9cb4cb] mb-1">
                            Marking Rubric Note
                          </label>
                          <textarea
                            rows={2}
                            value={q.markingRubric}
                            onChange={(e) =>
                              updateQuestionAt(qIndex, (prev) => ({
                                ...prev,
                                markingRubric: e.target.value,
                              }))
                            }
                            placeholder="e.g. Award 1 mark for selecting the correct option."
                            className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Bottom Add Next Question Card (Scrolls down automatically to the new question) */}
              {questions.length < MAX_MANUAL_QUESTIONS && (
                <div className="flex justify-center pt-1 pb-2">
                  <button
                    type="button"
                    onClick={handleAddNextQuestion}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-xs sm:text-sm font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] shadow-md transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    Add Question {questions.length + 1} (Scroll Down)
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Quick Marking Key Summary Sheet View */
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-slate-700 dark:text-[#e9f3fb] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Overview of Questions 1–{questions.length} and their Marking Keys. Click any question number to scroll straight to it.
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyQuestionCount(15)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a]"
                  >
                    Set 15
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuestionCount(30)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#e2b000] text-[#020d20]"
                  >
                    Set 30
                  </button>
                </div>
              </div>

              {questions.map((q, idx) => {
                const selectedIdx = getSelectedOptionIndex(q);
                return (
                  <div
                    key={q.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => scrollToQuestion(idx)}
                          className="px-2.5 py-1 rounded-lg font-mono text-xs font-bold bg-[#25afd2]/15 text-[#25afd2] hover:bg-[#25afd2] hover:text-[#020d20]"
                        >
                          Q{idx + 1}
                        </button>
                        <span className="text-xs font-semibold text-slate-900 dark:text-[#e9f3fb] truncate">
                          {q.text.trim() || "(Question text not entered yet)"}
                        </span>
                        {(q.diagramUrl || localPreviews[q.id]?.url) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono bg-[#132741] text-[#25afd2]">
                            <FileImage className="w-3 h-3" />
                            Diagram
                          </span>
                        )}
                      </div>
                      {q.explanation && (
                        <div className="text-[11px] text-slate-500 dark:text-[#9cb4cb] truncate">
                          Correction: {q.explanation}
                        </div>
                      )}
                    </div>

                    {q.type === "mcq" ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {OPTION_LETTERS.map((letter, optIdx) => {
                          const isSelected = selectedIdx === optIdx;
                          return (
                            <button
                              key={letter}
                              type="button"
                              onClick={() => handleSelectKeyLetter(idx, optIdx)}
                              className={`w-8 h-8 rounded-lg font-mono text-xs font-bold border transition-colors ${
                                isSelected
                                  ? "bg-[#e2b000] border-[#e2b000] text-[#020d20]"
                                  : "bg-white dark:bg-[#0d1928] border-slate-300 dark:border-[#2c394a] text-slate-600 dark:text-[#9cb4cb] hover:border-[#e2b000]"
                              }`}
                              title={q.options[optIdx] || `Option ${letter}`}
                            >
                              {letter}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => scrollToQuestion(idx)}
                          className="ml-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a]"
                        >
                          Edit
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => scrollToQuestion(idx)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] shrink-0"
                      >
                        Edit Short Answer Key
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky Footer Controls */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-[#2c394a] bg-slate-50/90 dark:bg-[#091628] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {questions.length < MAX_MANUAL_QUESTIONS && (
              <button
                type="button"
                onClick={handleAddNextQuestion}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1]"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Question {questions.length + 1}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-[#2c394a] text-slate-700 dark:text-[#9cb4cb]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveExam()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#6de18b] text-[#020d20] hover:bg-[#82ea9d] disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {saving ? "Saving Exam..." : "Save Test & Marking Keys"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
