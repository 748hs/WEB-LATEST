import React, { useRef, useState } from "react";
import {
  FileText,
  FileUp,
  Layers,
  ListPlus,
  Sparkles,
  X,
} from "lucide-react";

export interface CurriculumParameters {
  title: string;
  subject: string;
  gradeClass: string;
  term: string;
  durationMinutes: number;
}

interface ConfigureExamWorkspaceModalProps {
  isPhoneMode: boolean;
  initialParams?: Partial<CurriculumParameters>;
  onStartManualOneByOne: (params: CurriculumParameters) => void;
  onPrePopulate30: (params: CurriculumParameters) => void;
  onSelectDocumentFile: (file: File | null, params: CurriculumParameters) => void;
  onClose: () => void;
}

export const ConfigureExamWorkspaceModal: React.FC<
  ConfigureExamWorkspaceModalProps
> = ({
  isPhoneMode,
  initialParams,
  onStartManualOneByOne,
  onPrePopulate30,
  onSelectDocumentFile,
  onClose,
}) => {
  const [title, setTitle] = useState(initialParams?.title || "");
  const [subject, setSubject] = useState(initialParams?.subject || "");
  const [gradeClass, setGradeClass] = useState(initialParams?.gradeClass || "");
  const [term, setTerm] = useState(initialParams?.term || "");
  const [durationMinutes, setDurationMinutes] = useState<number>(
    initialParams?.durationMinutes || 30
  );
  const [isDragActive, setIsDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentParams = (): CurriculumParameters => ({
    title: title.trim(),
    subject: subject.trim(),
    gradeClass: gradeClass.trim(),
    term: term.trim(),
    durationMinutes: Math.max(1, Math.min(300, Number(durationMinutes) || 30)),
  });

  const handleFileChosen = (file: File | null) => {
    if (!file) return;
    onSelectDocumentFile(file, currentParams());
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragActive) setIsDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    const dropped = e.dataTransfer?.files?.[0] || null;
    if (dropped) {
      handleFileChosen(dropped);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#020d20]/85 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="configure-workspace-title"
    >
      <div className="w-full max-w-5xl max-h-[92dvh] flex flex-col rounded-2xl groar-card-surface border border-slate-300 dark:border-[#2c394a] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-[#2c394a] flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#091628]">
          <div>
            <h2
              id="configure-workspace-title"
              className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-[#e9f3fb]"
            >
              Configure Examination Workspace
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace configuration"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-[#9cb4cb] hover:bg-slate-200 dark:hover:bg-[#132741] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 space-y-5">
          {/* Top: EXAMINATION CURRICULUM PARAMETERS */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] space-y-3.5">
            <div className="text-xs font-mono font-bold uppercase tracking-wider text-[#25afd2]">
              EXAMINATION CURRICULUM PARAMETERS
            </div>

            <div
              className={`grid gap-3 ${
                isPhoneMode
                  ? "grid-cols-1"
                  : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-12"
              }`}
            >
              <div className={isPhoneMode ? "" : "sm:col-span-2 lg:col-span-4"}>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                  Examination Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Botswana Road Signs Exam"
                  className="w-full px-3 py-2.5 rounded-xl text-xs bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb] focus:outline-none focus:border-[#25afd2]"
                />
              </div>

              <div className={isPhoneMode ? "" : "lg:col-span-2"}>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Road Signs"
                  className="w-full px-3 py-2.5 rounded-xl text-xs bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb] focus:outline-none focus:border-[#25afd2]"
                />
              </div>

              <div className={isPhoneMode ? "" : "lg:col-span-2"}>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                  Grade/Class
                </label>
                <input
                  type="text"
                  value={gradeClass}
                  onChange={(e) => setGradeClass(e.target.value)}
                  placeholder="e.g. Class B"
                  className="w-full px-3 py-2.5 rounded-xl text-xs bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb] focus:outline-none focus:border-[#25afd2]"
                />
              </div>

              <div className={isPhoneMode ? "" : "lg:col-span-2"}>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                  Term
                </label>
                <input
                  type="text"
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  placeholder="e.g. Term 1"
                  className="w-full px-3 py-2.5 rounded-xl text-xs bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb] focus:outline-none focus:border-[#25afd2]"
                />
              </div>

              <div className={isPhoneMode ? "" : "lg:col-span-2"}>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                  Minutes
                </label>
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl text-xs font-mono bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb] focus:outline-none focus:border-[#25afd2]"
                />
              </div>
            </div>
          </div>

          {/* Below: 2 boxes side-by-side */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* OPTION 1: MANUAL BUILDER */}
            <div className="p-5 sm:p-6 rounded-2xl bg-slate-50 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] flex flex-col justify-between gap-5">
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[#e2b000]">
                  <Layers className="w-4 h-4 shrink-0" />
                  OPTION 1: MANUAL BUILDER
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-[#9cb4cb] leading-relaxed">
                  Type questions one-by-one or immediately pre-fill a template of 30 questions
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => onStartManualOneByOne(currentParams())}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold tracking-wide bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2] transition-colors"
                >
                  <ListPlus className="w-4 h-4 text-[#25afd2] shrink-0" />
                  START ONE-BY-ONE ENTRY
                </button>
                <button
                  type="button"
                  onClick={() => onPrePopulate30(currentParams())}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold tracking-wide bg-[#e2b000] text-[#020d20] hover:bg-[#f0bf14] transition-colors"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  PRE-POPULATE 30 QUESTIONS (Q1-Q30)
                </button>
              </div>
            </div>

            {/* OPTION 2: DOCUMENT & PDF AUTO-EXTRACTOR */}
            <div
              onDragEnter={handleDragOver}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`p-5 sm:p-6 rounded-2xl border-2 border-dashed flex flex-col justify-between gap-5 transition-colors ${
                isDragActive
                  ? "bg-blue-500/10 border-[#2563eb]"
                  : "bg-slate-50 dark:bg-[#091628] border-slate-300 dark:border-[#2c394a] hover:border-[#25afd2]"
              }`}
            >
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[#25afd2]">
                  <FileText className="w-4 h-4 shrink-0" />
                  OPTION 2: DOCUMENT &amp; PDF AUTO-EXTRACTOR
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-[#9cb4cb] leading-relaxed">
                  Upload a school exam in PDF, Word, Rich Text, or Plain Text. Our system will read file contents, perform OCR scans, preserve mathematical symbols, and extract multiple choice questions automatically.
                </p>
              </div>

              <div className="space-y-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.doc,.rtf,.txt,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0] || null;
                    e.target.value = "";
                    handleFileChosen(selected);
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold tracking-wide bg-[#2563eb] hover:bg-[#1d4ed8] text-white shadow-sm transition-colors"
                >
                  <FileUp className="w-4 h-4 shrink-0" />
                  UPLOAD EXAM DOCUMENT
                </button>
                <div className="text-[10px] sm:text-[11px] font-mono font-semibold uppercase tracking-wide text-center text-slate-500 dark:text-[#9cb4cb]">
                  SUPPORTS PDF, WORD, RTF &amp; TXT - DRAG &amp; DROP FILE ANYWHERE ON THIS CARD
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
