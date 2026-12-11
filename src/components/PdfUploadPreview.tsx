import React, { useEffect, useRef, useState } from "react";
import { Upload, FileText, Loader2, CheckCircle2, AlertTriangle, X } from "lucide-react";
import type { ExamQuestion, ExtractedQuestionItem } from "../types";

interface PdfUploadPreviewProps {
  initialFile?: File | null;
  onApplyQuestions: (questions: ExamQuestion[]) => void;
  onClose: () => void;
}

export const PdfUploadPreview: React.FC<PdfUploadPreviewProps> = ({
  initialFile,
  onApplyQuestions,
  onClose,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<ExtractedQuestionItem[]>([]);
  const [formattedText, setFormattedText] = useState<string>("");
  const [customMarks, setCustomMarks] = useState<string>("2");
  const [replyInput, setReplyInput] = useState<string>("");
  const handledInitialRef = useRef<File | null>(null);

  const handleExtract = async (selectedFile: File) => {
    setFile(selectedFile);
    setLoading(true);
    setError(null);
    setExtracted([]);
    setFormattedText("");

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const response = await fetch("/api/extract-questions", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as {
        questions?: ExtractedQuestionItem[];
        formattedText?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || "Extraction failed.");
      }

      setExtracted(data.questions || []);
      setFormattedText(data.formattedText || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to extract questions.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialFile && handledInitialRef.current !== initialFile) {
      handledInitialRef.current = initialFile;
      void handleExtract(initialFile);
    }
  }, [initialFile]);

  const applyWithMarks = (marksPerQuestion: number) => {
    if (extracted.length === 0) return;
    const validMarks = Math.max(1, Math.min(20, Math.round(marksPerQuestion) || 1));

    const examQuestions: ExamQuestion[] = extracted.map((item, index) => {
      const hasOptions = item.options && item.options.length >= 2;
      return {
        id: `q_${Date.now()}_${index + 1}`,
        number: index + 1,
        text: item.text,
        type: hasOptions ? "mcq" : "short_answer",
        options: hasOptions ? item.options : [],
        correctAnswer: hasOptions ? item.options[0] : "",
        markingRubric: `Award ${validMarks} mark(s) for accurate Botswana road theory response.`,
        expectedResponse: hasOptions ? item.options[0] : "",
        marks: validMarks,
        explanation: "",
      };
    });

    onApplyQuestions(examQuestions);
    onClose();
  };

  const handleReplyCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyInput.trim();
    if (trimmed === "1" || trimmed === "[1]") {
      applyWithMarks(1);
      return;
    }
    if (trimmed === "2" || trimmed === "[2]") {
      applyWithMarks(2);
      return;
    }
    const customMatch = trimmed.match(/custom:\s*(\d+)/i) || trimmed.match(/^(\d+)$/);
    if (customMatch) {
      applyWithMarks(Number(customMatch[1]));
      return;
    }
    setError("Reply with [1], [2], or [Custom: X marks] (e.g. Custom: 3 marks).");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#020d20]/85 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-2xl groar-card-surface border border-slate-300 dark:border-[#2c394a] shadow-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-[#2c394a] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-[#25afd2] shrink-0" />
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-[#e9f3fb] truncate">
              Exam Question Extractor (PDF / Word / OCR)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close extractor"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-[#9cb4cb] hover:bg-slate-200 dark:hover:bg-[#132741] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4">
          <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border border-dashed border-slate-300 dark:border-[#2c394a] bg-slate-50 dark:bg-[#091628] cursor-pointer hover:border-[#25afd2] transition-colors">
            <Upload className="w-7 h-7 text-[#25afd2]" />
            <span className="text-sm font-medium text-slate-800 dark:text-[#e9f3fb]">
              {file ? file.name : "Select PDF, Word (.docx / .doc), RTF, TXT, or scanned image"}
            </span>
            <span className="text-xs text-slate-500 dark:text-[#9cb4cb]">
              Extracts up to 30 word-for-word questions with OCR support
            </span>
            <input
              type="file"
              accept=".pdf,.docx,.doc,.rtf,.txt,image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleExtract(f);
              }}
            />
          </label>

          {loading && (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#25afd2]">
              <Loader2 className="w-5 h-5 animate-spin" />
              Reading file and extracting questions...
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {formattedText && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a]">
                <pre className="whitespace-pre-wrap text-xs font-mono text-slate-800 dark:text-[#e9f3fb] leading-relaxed max-h-64 overflow-y-auto">
                  {formattedText}
                </pre>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] space-y-3">
                <div className="text-xs font-semibold text-slate-700 dark:text-[#9cb4cb]">
                  Choose Marking Allocation to Import {extracted.length} Questions
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyWithMarks(1)}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2]"
                  >
                    [1] 1 mark each
                  </button>
                  <button
                    type="button"
                    onClick={() => applyWithMarks(2)}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] hover:border-[#25afd2]"
                  >
                    [2] 2 marks each
                  </button>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={customMarks}
                      onChange={(e) => setCustomMarks(e.target.value)}
                      className="w-16 px-2.5 py-2 rounded-lg text-xs bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                    />
                    <button
                      type="button"
                      onClick={() => applyWithMarks(Number(customMarks))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Apply Custom Marks
                    </button>
                  </div>
                </div>

                <form onSubmit={handleReplyCommand} className="flex items-center gap-2 pt-2">
                  <input
                    type="text"
                    value={replyInput}
                    onChange={(e) => setReplyInput(e.target.value)}
                    placeholder="Or reply: [1], [2], or [Custom: 5 marks]"
                    className="flex-1 px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#6de18b] text-[#020d20]"
                  >
                    Apply
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
