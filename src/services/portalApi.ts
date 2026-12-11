import type {
  Announcement,
  Exam,
  ExamAttempt,
  ExamQuestion,
  MarkingKeyAuditEntry,
  SentStudentReport,
  StudentReportRowItem,
  UserProfile,
} from "../types";

async function apiRequest<T>(
  url: string,
  options: RequestInit & { token?: string } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    ...(headers as Record<string, string> | undefined),
  };
  if (token) {
    mergedHeaders.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, { ...rest, headers: mergedHeaders });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function serverRegisterStudent(params: {
  fullName: string;
  email: string;
  password: string;
}): Promise<{ token: string; user: UserProfile }> {
  return apiRequest("/api/student/register", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function serverLoginStudent(params: {
  email: string;
  password: string;
}): Promise<{ token: string; user: UserProfile }> {
  return apiRequest("/api/student/login", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function serverChangeStudentPassword(
  token: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await apiRequest("/api/student/change-password", {
    method: "POST",
    token,
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function serverLogoutStudent(token: string): Promise<void> {
  await apiRequest("/api/student/logout", {
    method: "POST",
    token,
  }).catch(() => {});
}

export async function updateServerStudentPresence(
  token: string,
  isOnline: boolean,
  keepalive = false
): Promise<void> {
  await fetch("/api/portal/student/presence", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ isOnline }),
    keepalive,
  }).catch(() => {});
}

export async function fetchPortalMe(token: string): Promise<{ user: UserProfile }> {
  return apiRequest("/api/portal/me", { token });
}

export async function fetchStudentBootstrap(token: string): Promise<{
  user: UserProfile;
  exams: Exam[];
  attempts: ExamAttempt[];
  announcements: Announcement[];
  sentReports?: SentStudentReport[];
}> {
  return apiRequest("/api/portal/student/bootstrap", { token });
}

export async function updateServerStudentProfile(
  token: string,
  updates: Partial<UserProfile>
): Promise<UserProfile> {
  const res = await apiRequest<{ user: UserProfile }>("/api/portal/student/profile", {
    method: "PATCH",
    token,
    body: JSON.stringify(updates),
  });
  return res.user;
}

export async function submitServerExamAttempt(
  token: string,
  params: {
    examId: string;
    answers: Record<string, string>;
    timeSpentSeconds: number;
  }
): Promise<ExamAttempt> {
  const res = await apiRequest<{ attempt: ExamAttempt }>("/api/portal/student/attempts", {
    method: "POST",
    token,
    body: JSON.stringify(params),
  });
  return res.attempt;
}

export async function fetchAdminBootstrap(token: string): Promise<{
  exams: Exam[];
  attempts: ExamAttempt[];
  announcements: Announcement[];
  students: UserProfile[];
  sentReports?: SentStudentReport[];
}> {
  return apiRequest("/api/portal/admin/bootstrap", { token });
}

export async function createServerExam(
  token: string,
  input: Omit<Exam, "id" | "createdAt" | "updatedAt" | "createdBy">
): Promise<Exam> {
  const res = await apiRequest<{ exam: Exam }>("/api/portal/admin/exams", {
    method: "POST",
    token,
    body: JSON.stringify(input),
  });
  return res.exam;
}

export async function updateServerExam(
  token: string,
  examId: string,
  updates: Partial<Exam>
): Promise<Exam> {
  const res = await apiRequest<{ exam: Exam }>(`/api/portal/admin/exams/${examId}`, {
    method: "PATCH",
    token,
    body: JSON.stringify(updates),
  });
  return res.exam;
}

export async function deleteServerExam(token: string, examId: string): Promise<void> {
  await apiRequest(`/api/portal/admin/exams/${examId}`, {
    method: "DELETE",
    token,
  });
}

export async function updateServerMarkingKey(
  token: string,
  examId: string,
  body: {
    questionId: string;
    correctAnswer: string;
    markingRubric: string;
    expectedResponse: string;
    explanation?: string;
    reason?: string;
  }
): Promise<ExamQuestion[]> {
  const res = await apiRequest<{ questions: ExamQuestion[] }>(
    `/api/portal/admin/exams/${examId}/marking-key`,
    {
      method: "POST",
      token,
      body: JSON.stringify(body),
    }
  );
  return res.questions;
}

export async function getServerMarkingKeyHistory(
  token: string,
  examId: string
): Promise<MarkingKeyAuditEntry[]> {
  const res = await apiRequest<{ history: MarkingKeyAuditEntry[] }>(
    `/api/portal/admin/exams/${examId}/marking-key-history`,
    { token }
  );
  return res.history;
}

export async function toggleServerUserBlocked(
  token: string,
  uid: string,
  blocked: boolean
): Promise<UserProfile> {
  const res = await apiRequest<{ student: UserProfile }>(
    `/api/portal/admin/students/${uid}/block`,
    {
      method: "PATCH",
      token,
      body: JSON.stringify({ blocked }),
    }
  );
  return res.student;
}

export async function deleteServerUserRecord(token: string, uid: string): Promise<void> {
  await apiRequest(`/api/portal/admin/students/${uid}`, {
    method: "DELETE",
    token,
  });
}

export async function deleteServerAttempt(token: string, attemptId: string): Promise<void> {
  await apiRequest(`/api/portal/admin/attempts/${attemptId}`, {
    method: "DELETE",
    token,
  });
}

export async function createServerAnnouncement(
  token: string,
  input: { title: string; message: string; category: string; published: boolean }
): Promise<Announcement> {
  const res = await apiRequest<{ announcement: Announcement }>(
    "/api/portal/admin/announcements",
    {
      method: "POST",
      token,
      body: JSON.stringify(input),
    }
  );
  return res.announcement;
}

export async function deleteServerAnnouncement(token: string, id: string): Promise<void> {
  await apiRequest(`/api/portal/admin/announcements/${id}`, {
    method: "DELETE",
    token,
  });
}

export async function seedServerSampleExams(token: string): Promise<number> {
  const res = await apiRequest<{ count: number }>("/api/portal/admin/seed-samples", {
    method: "POST",
    token,
  });
  return res.count;
}

export async function sendServerStudentReport(
  token: string,
  payload: {
    studentUid: string;
    studentName: string;
    studentEmail: string;
    rows: StudentReportRowItem[];
    totalObtained: number;
    totalPossible: number;
    overallPercentage: number;
    passedCount: number;
    sentByName: string;
    note?: string;
  }
): Promise<SentStudentReport> {
  const res = await apiRequest<{ report: SentStudentReport }>(
    "/api/portal/admin/student-reports",
    {
      method: "POST",
      token,
      body: JSON.stringify(payload),
    }
  );
  return res.report;
}

export async function uploadDiagramFile(
  file: File,
  token?: string | null
): Promise<{ url: string; filename: string }> {
  const formData = new FormData();
  formData.append("file", file);

  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch("/api/upload-diagram", {
    method: "POST",
    headers,
    body: formData,
  });

  const data = (await res.json().catch(() => ({}))) as {
    url?: string;
    filename?: string;
    error?: string;
  };
  if (!res.ok || !data.url) {
    throw new Error(data.error || "Failed to upload diagram.");
  }
  return {
    url: data.url,
    filename: data.filename || file.name,
  };
}

