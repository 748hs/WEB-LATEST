import React, { useEffect, useState } from "react";
import { Clock, CheckCircle2, ArrowLeft, Send, Loader2, AlertTriangle } from "lucide-react";
import type { Exam, ExamAttempt, UserProfile } from "../types";
import { submitExamAttempt } from "../services/db";
import { submitServerExamAttempt } from "../services/portalApi";
import { DiagramImage } from "./DiagramImage";

interface ExamRoomProps {
  exam: Exam;
  user: UserProfile;
  isPhoneMode: boolean;
  serverToken?: string | null;
  onExit: () => void;
  onSubmitted: (attempt: ExamAttempt) => void;
}

export const ExamRoom: React.FC<ExamRoomProps> = ({
  exam,
  user,
  isPhoneMode,
  serverToken,
  onExit,
  onSubmitted,
}) => {
  const totalSeconds = Math.max(60, (exam.durationMinutes || 30) * 60);
  const [secondsLeft, setSecondsLeft] = useState(totalSeconds);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [exam.id]);

  const handleSubmit = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const attempt = serverToken
        ? await submitServerExamAttempt(serverToken, {
            examId: exam.id,
            answers,
            timeSpentSeconds: totalSeconds - secondsLeft,
          })
        : await submitExamAttempt({
            exam,
            user,
            answers,
            timeSpentSeconds: totalSeconds - secondsLeft,
          });
      onSubmitted(attempt);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit test.");
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (secondsLeft === 0 && !submitting) {
      void handleSubmit();
    }
  }, [secondsLeft]);

  const currentQuestion = exam.questions[activeIndex];
  const answeredCount = exam.questions.filter((q) => (answers[q.id] || "").trim().length > 0).length;
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formattedTime = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  const progressPercent = exam.questions.length > 0 ? Math.round((answeredCount / exam.questions.length) * 100) : 0;

  return (
    <div className="mx-auto max-w-5xl px-3 sm:px-4 py-4 sm:py-5 space-y-5">
      <div
        className={`sticky z-30 groar-glass-surface rounded-2xl border p-3.5 sm:p-4 shadow-lg ${
          !isPhoneMode
            ? "top-[4.25rem]"
            : user.role === "admin"
            ? "top-[6.25rem]"
            : "top-[3.75rem]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={onExit}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-[#9cb4cb] hover:bg-slate-200 dark:hover:bg-[#132741] shrink-0"
              aria-label="Exit test"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-[#e9f3fb] truncate">
                {exam.title}
              </h1>
              <div className="text-[11px] sm:text-xs text-slate-500 dark:text-[#9cb4cb] font-mono tabular-nums truncate">
                {answeredCount}/{exam.questions.length} ({progressPercent}%) ·{" "}
                {user.email.replace(/@learners\.maranatha\.local$/i, "")}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg font-mono text-xs font-semibold tabular-nums border ${
                secondsLeft < 120
                  ? "bg-red-500/15 border-red-500/40 text-red-600 dark:text-red-300"
                  : "bg-slate-100 dark:bg-[#091628] border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#25afd2]"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {formattedTime}
            </div>

            <button
              type="button"
              onClick={() => setConfirmSubmit(true)}
              disabled={submitting}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg text-xs font-semibold bg-[#6de18b] text-[#020d20] hover:bg-[#82ea9d] transition-colors disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              Submit
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {exam.questions.length === 0 ? (
        <div className="p-8 rounded-2xl groar-card-surface text-center text-sm text-slate-500 dark:text-[#9cb4cb]">
          This test does not contain any questions yet.
        </div>
      ) : (
        <div className={`grid gap-5 ${isPhoneMode ? "grid-cols-1" : "grid-cols-4"}`}>
          <div className={isPhoneMode ? "order-2" : "col-span-1"}>
            <div className="p-4 rounded-2xl groar-card-surface space-y-3">
              <div className="text-xs font-semibold text-slate-600 dark:text-[#9cb4cb]">
                Questions
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-6 lg:grid-cols-4 gap-2">
                {exam.questions.map((q, idx) => {
                  const isAnswered = (answers[q.id] || "").trim().length > 0;
                  const isCurrent = idx === activeIndex;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`h-9 rounded-lg font-mono text-xs font-semibold border transition-colors ${
                        isCurrent
                          ? "bg-[#25afd2] border-[#25afd2] text-[#020d20]"
                          : isAnswered
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-[#6de18b]"
                          : "bg-slate-100 dark:bg-[#091628] border-slate-300 dark:border-[#2c394a] text-slate-700 dark:text-[#9cb4cb]"
                      }`}
                    >
                      {q.number}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className={isPhoneMode ? "order-1" : "col-span-3"}>
            {currentQuestion && (
              <div className="p-6 rounded-2xl groar-card-surface space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-mono text-[#25afd2]">
                    Question {currentQuestion.number} of {exam.questions.length} ·{" "}
                    {currentQuestion.marks} {currentQuestion.marks === 1 ? "mark" : "marks"}
                  </span>
                </div>

                <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-900 dark:text-[#e9f3fb] leading-snug">
                  {currentQuestion.text}
                </h2>

                {currentQuestion.diagramUrl && (
                  <div className="p-3 sm:p-4 rounded-xl bg-slate-50 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] flex flex-col items-center gap-2">
                    <DiagramImage
                      src={currentQuestion.diagramUrl}
                      filename={currentQuestion.diagramName}
                      alt={`Diagram for Question ${currentQuestion.number}`}
                      className="max-h-72 w-auto max-w-full rounded-lg object-contain"
                    />
                    <span className="text-[11px] font-mono text-slate-500 dark:text-[#9cb4cb]">
                      Figure — Question {currentQuestion.number}
                    </span>
                  </div>
                )}

                {currentQuestion.type === "mcq" && currentQuestion.options.length > 0 ? (
                  <div className="space-y-2.5">
                    {currentQuestion.options.map((opt, idx) => {
                      const selected = answers[currentQuestion.id] === opt;
                      const letter = String.fromCharCode(65 + idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [currentQuestion.id]: opt,
                            }))
                          }
                          className={`w-full min-h-[48px] text-left px-4 py-3.5 rounded-xl border text-sm transition-all flex items-center justify-between gap-3 ${
                            selected
                              ? "bg-[#132741] border-[#25afd2] text-[#e9f3fb]"
                              : "bg-slate-50 dark:bg-[#091628] border-slate-200 dark:border-[#2c394a] text-slate-800 dark:text-[#e9f3fb] hover:border-[#25afd2]/60"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
                                selected
                                  ? "bg-[#25afd2] text-[#020d20]"
                                  : "bg-slate-200 dark:bg-[#132741] text-slate-700 dark:text-[#9cb4cb]"
                              }`}
                            >
                              {letter}
                            </span>
                            <span className="break-words">{opt}</span>
                          </div>
                          {selected && <CheckCircle2 className="w-4 h-4 text-[#6de18b] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-2">
                      Your Answer
                    </label>
                    <textarea
                      rows={4}
                      value={answers[currentQuestion.id] || ""}
                      onChange={(e) =>
                        setAnswers((prev) => ({
                          ...prev,
                          [currentQuestion.id]: e.target.value,
                        }))
                      }
                      placeholder="Type your response here..."
                      className="w-full px-4 py-3 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb] focus:outline-none focus:border-[#25afd2]"
                    />
                  </div>
                )}

                <div className="pt-4 border-t border-slate-200 dark:border-[#2c394a] flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={activeIndex === 0}
                    onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                    className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-[#2c394a] text-slate-700 dark:text-[#9cb4cb] disabled:opacity-40"
                  >
                    Previous
                  </button>
                  {activeIndex < exam.questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveIndex((i) => Math.min(exam.questions.length - 1, i + 1))
                      }
                      className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-lg text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1]"
                    >
                      Next Question
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmSubmit(true)}
                      className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-lg text-xs font-semibold bg-[#6de18b] text-[#020d20] hover:bg-[#82ea9d]"
                    >
                      Finish & Submit
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {confirmSubmit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#020d20]/80 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md p-6 rounded-2xl groar-card-surface border border-slate-300 dark:border-[#2c394a] space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#e9f3fb]">
              Submit Practice Test?
            </h3>
            <p className="text-sm text-slate-600 dark:text-[#9cb4cb]">
              You have answered {answeredCount} of {exam.questions.length} questions. Your responses will be marked immediately.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmSubmit(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-[#2c394a] text-slate-700 dark:text-[#9cb4cb]"
              >
                Continue Test
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmit}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#6de18b] text-[#020d20]"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm Submit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
