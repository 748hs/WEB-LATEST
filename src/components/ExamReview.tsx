import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  Award,
  RotateCcw,
} from "lucide-react";
import type { Exam, ExamAttempt, GradedQuestionResult } from "../types";
import { DiagramImage } from "./DiagramImage";

interface ExamReviewProps {
  attempt: ExamAttempt;
  exam?: Exam | null;
  isAdminView?: boolean;
  onBack: () => void;
  onRetake?: (examId: string) => void;
}

function resolveOptionLetter(
  res: GradedQuestionResult,
  exam?: Exam | null
): { correctLetter: string; correctText: string; studentLetter: string } {
  const rawExpected = (res.correctAnswer || res.expectedResponse || "—").trim();
  let correctLetter = (res.correctOptionLetter || "").trim().toUpperCase();
  let correctText = rawExpected;
  let studentLetter = (res.studentOptionLetter || "").trim().toUpperCase();

  const matchingQuestion = exam?.questions.find(
    (q) => q.id === res.questionId || q.number === res.questionNumber
  );

  if (!correctLetter && matchingQuestion && Array.isArray(matchingQuestion.options)) {
    const letterMatch = rawExpected.match(/^([A-D])$/i);
    if (letterMatch) {
      correctLetter = letterMatch[1].toUpperCase();
      const idx = correctLetter.charCodeAt(0) - 65;
      if (matchingQuestion.options[idx]) {
        correctText = matchingQuestion.options[idx];
      }
    } else if (rawExpected !== "—") {
      const idx = matchingQuestion.options.findIndex(
        (opt) => opt.trim().toLowerCase() === rawExpected.toLowerCase()
      );
      if (idx >= 0 && idx < 26) {
        correctLetter = String.fromCharCode(65 + idx);
      }
    }
  }

  if (!studentLetter && res.studentAnswer && matchingQuestion && Array.isArray(matchingQuestion.options)) {
    const sIdx = matchingQuestion.options.findIndex(
      (opt) => opt.trim().toLowerCase() === res.studentAnswer.trim().toLowerCase()
    );
    if (sIdx >= 0 && sIdx < 26) {
      studentLetter = String.fromCharCode(65 + sIdx);
    }
  }

  return { correctLetter, correctText, studentLetter };
}

export const ExamReview: React.FC<ExamReviewProps> = ({
  attempt,
  exam,
  isAdminView = false,
  onBack,
  onRetake,
}) => {
  const [filterMode, setFilterMode] = useState<"all" | "incorrect">("all");
  const mins = Math.floor(attempt.timeSpentSeconds / 60);
  const secs = attempt.timeSpentSeconds % 60;

  const correctCount = useMemo(
    () => attempt.questionResults.filter((r) => r.isCorrect).length,
    [attempt.questionResults]
  );
  const incorrectCount = attempt.questionResults.length - correctCount;

  const visibleResults = useMemo(() => {
    if (filterMode === "incorrect") {
      return attempt.questionResults.filter((r) => !r.isCorrect);
    }
    return attempt.questionResults;
  }, [attempt.questionResults, filterMode]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-[#9cb4cb] hover:text-slate-900 dark:hover:text-[#e9f3fb]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </button>

        {onRetake && (
          <button
            type="button"
            onClick={() => onRetake(attempt.examId)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Retake Exam
          </button>
        )}
      </div>

      {(() => {
        const pct = Math.max(0, Math.min(100, attempt.percentage));
        const ringRadius = 46;
        const ringCircumference = 2 * Math.PI * ringRadius;
        const ringOffset = ringCircumference - (pct / 100) * ringCircumference;
        const strokeColor = attempt.passed
          ? "#10b981"
          : pct >= 50
          ? "#e2b000"
          : "#ef4444";

        return (
          <section className="rounded-2xl groar-card-surface overflow-hidden">
            <div
              className="h-1.5 w-full"
              style={{
                background: attempt.passed
                  ? "linear-gradient(90deg, #10b981 0%, #25afd2 100%)"
                  : "linear-gradient(90deg, #e2b000 0%, #25afd2 100%)",
              }}
            />

            <div className="p-5 sm:p-8 space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-3 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-[#25afd2]">
                    <span>{attempt.examCategory || "Driving Theory"}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 dark:text-[#9cb4cb]">
                      {new Date(attempt.createdAt).toLocaleString("en-BW", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    {isAdminView && attempt.studentName && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-700 dark:text-[#e9f3fb] font-semibold">
                          {attempt.studentName}
                        </span>
                      </>
                    )}
                  </div>

                  <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-[#e9f3fb] leading-snug">
                    {attempt.examTitle}
                  </h1>

                  <div className="flex items-center gap-2 text-sm font-semibold">
                    {attempt.passed ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#6de18b] shrink-0" />
                        <span className="text-emerald-700 dark:text-[#6de18b]">
                          Passed — Well done! You scored {attempt.score} out of{" "}
                          {attempt.totalMarks} marks.
                        </span>
                      </>
                    ) : (
                      <>
                        <Award className="w-4 h-4 text-amber-600 dark:text-[#e2b000] shrink-0" />
                        <span className="text-amber-700 dark:text-[#e2b000]">
                          Needs Practice — You scored {attempt.score} out of{" "}
                          {attempt.totalMarks} marks. Review the correct answers below.
                        </span>
                      </>
                    )}
                  </div>

                  <div className="pt-1 space-y-1.5 max-w-lg">
                    <div className="flex items-center justify-between text-xs font-mono text-slate-600 dark:text-[#9cb4cb]">
                      <span>Overall Progress</span>
                      <span className="font-bold tabular-nums text-slate-900 dark:text-[#e9f3fb]">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-[#091628] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: strokeColor,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-5 p-4 sm:p-5 rounded-2xl bg-slate-100/90 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] shrink-0">
                  <div className="space-y-1">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#9cb4cb]">
                      Your Score
                    </div>
                    <div className="font-mono text-4xl sm:text-5xl font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-[#e9f3fb]">
                      {attempt.score}
                      <span className="text-2xl sm:text-3xl font-bold text-slate-400 dark:text-[#6b86a3]">
                        /{attempt.totalMarks}
                      </span>
                    </div>
                    <div
                      className={`text-xs font-semibold ${
                        attempt.passed
                          ? "text-emerald-700 dark:text-[#6de18b]"
                          : "text-amber-700 dark:text-[#e2b000]"
                      }`}
                    >
                      {attempt.passed ? "Pass Standard Met" : "Keep Practising"}
                    </div>
                  </div>

                  <div
                    className="relative w-24 h-24 shrink-0 flex items-center justify-center"
                    aria-label={`${pct}% score`}
                  >
                    <svg className="w-24 h-24 -rotate-90" viewBox="0 0 112 112">
                      <circle
                        cx="56"
                        cy="56"
                        r={ringRadius}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="10"
                        className="text-slate-200 dark:text-[#132741]"
                      />
                      <circle
                        cx="56"
                        cy="56"
                        r={ringRadius}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringOffset}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-mono text-lg font-extrabold tabular-nums text-slate-900 dark:text-[#e9f3fb]">
                        {pct}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-slate-200 dark:border-[#2c394a]">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#9cb4cb]">
                    Marks Obtained
                  </div>
                  <div className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-[#e9f3fb] mt-0.5">
                    {attempt.score}/{attempt.totalMarks}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#9cb4cb]">
                    Correct / Missed
                  </div>
                  <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                    <span className="text-emerald-700 dark:text-[#6de18b]">
                      {correctCount}
                    </span>
                    <span className="text-slate-400"> / </span>
                    <span className="text-red-600 dark:text-red-400">
                      {incorrectCount}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#9cb4cb]">
                    Percentage
                  </div>
                  <div className="font-mono text-lg font-bold tabular-nums text-[#25afd2] mt-0.5">
                    {pct}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#9cb4cb]">
                    Time Spent
                  </div>
                  <div className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-[#e9f3fb] mt-0.5 inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#25afd2]" />
                    {mins}m {secs}s
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/80 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a]">
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              filterMode === "all"
                ? "bg-[#132741] text-[#e9f3fb]"
                : "text-slate-600 dark:text-[#9cb4cb]"
            }`}
          >
            All Questions ({attempt.questionResults.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("incorrect")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              filterMode === "incorrect"
                ? "bg-[#132741] text-[#e9f3fb]"
                : "text-slate-600 dark:text-[#9cb4cb]"
            }`}
          >
            Incorrect Answers ({incorrectCount})
          </button>
        </div>

        <span className="text-xs text-slate-500 dark:text-[#9cb4cb]">
          Review the correct answers below to spot mistakes before your next attempt
        </span>
      </div>

      {visibleResults.length === 0 ? (
        <div className="p-8 rounded-2xl groar-card-surface text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-[#6de18b] mx-auto" />
          <div className="font-semibold text-sm text-slate-900 dark:text-[#e9f3fb]">
            All questions were answered correctly!
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleResults.map((res, idx) => {
            const { correctLetter, correctText, studentLetter } = resolveOptionLetter(res, exam);
            const formattedCorrectLine =
              correctText !== "—"
                ? `${res.questionNumber}. ${correctLetter ? `${correctLetter} – ` : ""}${correctText}`
                : `${res.questionNumber}. —`;
            const formattedStudentAnswer = res.studentAnswer
              ? `${studentLetter ? `${studentLetter} – ` : ""}${res.studentAnswer}`
              : "No answer submitted";

            return (
              <div
                key={res.questionId || idx}
                className="p-5 rounded-2xl groar-card-surface space-y-3"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-mono text-slate-500 dark:text-[#9cb4cb]">
                      Question {res.questionNumber} · {res.marksAwarded}/{res.maxMarks} marks
                    </div>
                    <p className="text-sm sm:text-base font-semibold text-slate-900 dark:text-[#e9f3fb]">
                      {res.questionText}
                    </p>
                  </div>
                  {res.isCorrect ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-[#6de18b] shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                      Correct
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400 shrink-0">
                      <XCircle className="w-4 h-4" />
                      Incorrect
                    </span>
                  )}
                </div>

                {res.diagramUrl && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] flex justify-center">
                    <DiagramImage
                      src={res.diagramUrl}
                      filename={res.diagramName}
                      alt={`Diagram for Question ${res.questionNumber}`}
                      className="max-h-56 w-auto max-w-full rounded-lg object-contain"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div
                    className={`p-3 rounded-xl border ${
                      res.isCorrect
                        ? "bg-emerald-500/10 border-emerald-500/30"
                        : "bg-red-500/10 border-red-500/30"
                    }`}
                  >
                    <div className="font-semibold text-slate-500 dark:text-[#9cb4cb] mb-1">
                      Your Answer
                    </div>
                    <div
                      className={
                        res.isCorrect
                          ? "text-emerald-700 dark:text-[#6de18b] font-medium"
                          : "text-red-700 dark:text-red-300 font-medium"
                      }
                    >
                      {formattedStudentAnswer}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                    <div className="font-semibold text-slate-500 dark:text-[#9cb4cb] mb-1">
                      Correct Answer
                    </div>
                    <div className="text-emerald-700 dark:text-[#6de18b] font-semibold">
                      {formattedCorrectLine}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {onRetake && (
        <div className="pt-2 flex justify-center">
          <button
            type="button"
            onClick={() => onRetake(attempt.examId)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Retake This Exam Now
          </button>
        </div>
      )}
    </div>
  );
};
