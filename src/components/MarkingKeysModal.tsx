import React, { useEffect, useState } from "react";
import {
  X,
  KeyRound,
  History,
  CheckCircle2,
  AlertTriangle,
  Pencil,
  Loader2,
} from "lucide-react";
import type { Exam, ExamQuestion, MarkingKeyAuditEntry } from "../types";
import {
  getMarkingKeyHistory,
  updatePublishedQuestionMarkingKey,
} from "../services/db";
import {
  getServerMarkingKeyHistory,
  updateServerMarkingKey,
} from "../services/portalApi";

interface MarkingKeysModalProps {
  exam: Exam;
  editorUid: string;
  editorEmail: string;
  serverToken?: string | null;
  onClose: () => void;
  onQuestionsUpdated: (examId: string, updatedQuestions: ExamQuestion[]) => void;
}

export const MarkingKeysModal: React.FC<MarkingKeysModalProps> = ({
  exam,
  editorUid,
  editorEmail,
  serverToken,
  onClose,
  onQuestionsUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<"keys" | "history">("keys");
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [correctAnswer, setCorrectAnswer] = useState("");
  const [markingRubric, setMarkingRubric] = useState("");
  const [expectedResponse, setExpectedResponse] = useState("");
  const [explanation, setExplanation] = useState("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [history, setHistory] = useState<MarkingKeyAuditEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const entries = serverToken
        ? await getServerMarkingKeyHistory(serverToken, exam.id)
        : await getMarkingKeyHistory(exam.id);
      setHistory(entries);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to load marking key audit log."
      );
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, [exam.id]);

  const startEditingQuestion = (q: ExamQuestion) => {
    setEditingQuestionId(q.id);
    setCorrectAnswer(q.correctAnswer || "");
    setMarkingRubric(q.markingRubric || "");
    setExpectedResponse(q.expectedResponse || "");
    setExplanation(q.explanation || "");
    setReason("");
    setConfirming(false);
    setErrorMessage(null);
    setStatusMessage(null);
  };

  const cancelEditing = () => {
    setEditingQuestionId(null);
    setConfirming(false);
    setErrorMessage(null);
  };

  const handleConfirmSave = async (question: ExamQuestion) => {
    setSaving(true);
    setErrorMessage(null);
    try {
      const updated = serverToken
        ? await updateServerMarkingKey(serverToken, exam.id, {
            questionId: question.id,
            correctAnswer,
            markingRubric,
            expectedResponse,
            explanation,
            reason: reason || "Updated marking key",
          })
        : await updatePublishedQuestionMarkingKey({
            exam,
            questionId: question.id,
            correctAnswer,
            markingRubric,
            expectedResponse,
            explanation,
            reason: reason || "Updated marking key",
            editorUid,
            editorEmail,
          });
      onQuestionsUpdated(exam.id, updated);
      setEditingQuestionId(null);
      setConfirming(false);
      setStatusMessage(
        `Marking key for Question ${question.number} saved and active immediately for future grading.`
      );
      await loadHistory();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to save marking key update."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#020d20]/85 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] shadow-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-[#2c394a] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#e9f3fb] truncate">
              Marking Keys — {exam.title}
            </h2>
            <p className="text-xs text-slate-600 dark:text-[#9cb4cb] mt-0.5">
              {exam.published ? "Published Exam (Live Marking Active)" : "Draft Exam"} ·{" "}
              {exam.questions.length} Questions
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-[#9cb4cb] hover:bg-slate-200 dark:hover:bg-[#132741] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-5 py-2.5 bg-slate-100 dark:bg-[#091628] border-b border-slate-200 dark:border-[#2c394a] flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("keys")}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === "keys"
                ? "bg-[#132741] text-[#e9f3fb] border border-[#2c394a]"
                : "text-slate-600 dark:text-[#9cb4cb] hover:text-slate-900 dark:hover:text-[#e9f3fb]"
            }`}
          >
            <KeyRound className="w-3.5 h-3.5 text-[#25afd2]" />
            Question Marking Keys
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("history");
              void loadHistory();
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === "history"
                ? "bg-[#132741] text-[#e9f3fb] border border-[#2c394a]"
                : "text-slate-600 dark:text-[#9cb4cb] hover:text-slate-900 dark:hover:text-[#e9f3fb]"
            }`}
          >
            <History className="w-3.5 h-3.5 text-[#e2b000]" />
            Audit Log ({history.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4">
          {statusMessage && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-[#6de18b] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {activeTab === "keys" ? (
            exam.questions.length === 0 ? (
              <div className="text-center py-10 text-sm text-slate-500 dark:text-[#9cb4cb]">
                No questions in this exam yet.
              </div>
            ) : (
              exam.questions.map((q) => {
                const isEditing = editingQuestionId === q.id;
                return (
                  <div
                    key={q.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] space-y-3"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="text-xs font-mono text-[#25afd2]">
                          Question {q.number} · {q.type === "mcq" ? "Multiple Choice" : "Short Answer"} ·{" "}
                          {q.marks} {q.marks === 1 ? "mark" : "marks"}
                        </div>
                        <p className="text-sm font-medium text-slate-900 dark:text-[#e9f3fb]">
                          {q.text}
                        </p>
                      </div>

                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => startEditingQuestion(q)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] hover:bg-[#1a3558] border border-[#2c394a] shrink-0 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#25afd2]" />
                          Edit Marking Key
                        </button>
                      )}
                    </div>

                    {!isEditing ? (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-[#2c394a] text-xs">
                        <div>
                          <div className="font-semibold text-slate-500 dark:text-[#9cb4cb] mb-1">
                            Correct Answer
                          </div>
                          <div className="text-slate-900 dark:text-[#6de18b] break-words">
                            {q.correctAnswer || "Not set"}
                          </div>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-500 dark:text-[#9cb4cb] mb-1">
                            Marking Rubric
                          </div>
                          <div className="text-slate-800 dark:text-[#e9f3fb] break-words">
                            {q.markingRubric || "Not set"}
                          </div>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-500 dark:text-[#9cb4cb] mb-1">
                            Expected Response
                          </div>
                          <div className="text-slate-800 dark:text-[#e9f3fb] break-words">
                            {q.expectedResponse || "Not set"}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="pt-3 border-t border-slate-200 dark:border-[#2c394a] space-y-3">
                        {q.type === "mcq" && q.options.length > 0 ? (
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-[#9cb4cb] mb-1.5">
                              Select Correct Option
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {q.options.map((opt, idx) => {
                                const selected = correctAnswer === opt;
                                return (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => {
                                      setCorrectAnswer(opt);
                                      setExpectedResponse(opt);
                                    }}
                                    className={`text-left px-3 py-2 rounded-lg text-xs border transition-colors ${
                                      selected
                                        ? "bg-[#132741] border-[#25afd2] text-[#e9f3fb]"
                                        : "bg-white dark:bg-[#0d1928] border-slate-300 dark:border-[#2c394a] text-slate-700 dark:text-[#9cb4cb]"
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-[#9cb4cb] mb-1">
                              Correct Answer Key
                            </label>
                            <input
                              type="text"
                              value={correctAnswer}
                              onChange={(e) => setCorrectAnswer(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                            />
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-[#9cb4cb] mb-1">
                              Marking Rubric
                            </label>
                            <textarea
                              rows={3}
                              value={markingRubric}
                              onChange={(e) => setMarkingRubric(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-[#9cb4cb] mb-1">
                              Expected Response
                            </label>
                            <textarea
                              rows={3}
                              value={expectedResponse}
                              onChange={(e) => setExpectedResponse(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-[#9cb4cb] mb-1">
                              Explanation for Students (Optional)
                            </label>
                            <input
                              type="text"
                              value={explanation}
                              onChange={(e) => setExplanation(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-[#9cb4cb] mb-1">
                              Audit Reason / Note
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. Updated Botswana traffic rule clarification"
                              value={reason}
                              onChange={(e) => setReason(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#0d1928] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                            />
                          </div>
                        </div>

                        {confirming && (
                          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-800 dark:text-[#e2b000]">
                            Confirm saving this marking key update for Question {q.number}? The updated key will take effect immediately for all future marking without modifying the question itself.
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={cancelEditing}
                            disabled={saving}
                            className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-[#2c394a] text-slate-700 dark:text-[#9cb4cb] hover:bg-slate-200 dark:hover:bg-[#132741]"
                          >
                            Cancel
                          </button>
                          {!confirming ? (
                            <button
                              type="button"
                              onClick={() => setConfirming(true)}
                              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#e2b000] text-[#020d20] hover:bg-[#f0bf14]"
                            >
                              Save Changes
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleConfirmSave(q)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#6de18b] text-[#020d20] hover:bg-[#82ea9d] disabled:opacity-60"
                            >
                              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              Confirm & Save Marking Key
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )
          ) : loadingHistory ? (
            <div className="flex items-center justify-center py-12 text-slate-500 dark:text-[#9cb4cb] gap-2 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading audit history...
            </div>
          ) : history.length === 0 ? (
            <div className="text-center py-12 text-sm text-slate-500 dark:text-[#9cb4cb]">
              No post-publish marking key edits recorded for this exam yet.
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((entry) => (
                <div
                  key={entry.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#25afd2]">
                      Question {entry.questionNumber} · Edited by {entry.editedByEmail}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-[#9cb4cb]">
                      {new Date(entry.editedAt).toLocaleString()}
                    </span>
                  </div>
                  {entry.reason && (
                    <div className="text-slate-700 dark:text-[#e9f3fb]">
                      Reason: {entry.reason}
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-[#2c394a]">
                    <div>
                      <div className="text-slate-500 dark:text-[#9cb4cb] font-semibold">
                        Previous Key
                      </div>
                      <div className="text-red-600 dark:text-red-300 mt-0.5">
                        Answer: {entry.previousCorrectAnswer || "—"}
                      </div>
                      <div className="text-slate-600 dark:text-[#9cb4cb] mt-0.5">
                        Rubric: {entry.previousMarkingRubric || "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-[#9cb4cb] font-semibold">
                        Updated Key
                      </div>
                      <div className="text-emerald-700 dark:text-[#6de18b] mt-0.5">
                        Answer: {entry.newCorrectAnswer || "—"}
                      </div>
                      <div className="text-slate-800 dark:text-[#e9f3fb] mt-0.5">
                        Rubric: {entry.newMarkingRubric || "—"}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
