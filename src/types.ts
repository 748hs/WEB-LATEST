export type UserRole = "student" | "admin";

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  phone?: string;
  bio?: string;
  targetLicenceClass?: string;
  role: UserRole;
  blocked: boolean;
  notificationsEnabled?: boolean;
  studyReminders?: boolean;
  showExplanations?: boolean;
  theme?: "dark" | "light";
  isOnline?: boolean;
  lastLoginAt?: string;
  lastSeenAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type QuestionType = "mcq" | "short_answer";

export interface ExamQuestion {
  id: string;
  number: number;
  text: string;
  type: QuestionType;
  options: string[];
  correctAnswer: string;
  markingRubric: string;
  expectedResponse: string;
  marks: number;
  explanation?: string;
  diagramUrl?: string;
  diagramName?: string;
}

export interface Exam {
  id: string;
  title: string;
  description: string;
  category: string;
  durationMinutes: number;
  passMarkPercent: number;
  published: boolean;
  questions: ExamQuestion[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface MarkingKeyAuditEntry {
  id: string;
  examId: string;
  questionId: string;
  questionNumber: number;
  editedByUid: string;
  editedByEmail: string;
  previousCorrectAnswer: string;
  newCorrectAnswer: string;
  previousMarkingRubric: string;
  newMarkingRubric: string;
  previousExpectedResponse: string;
  newExpectedResponse: string;
  reason?: string;
  editedAt: string;
}

export interface GradedQuestionResult {
  questionId: string;
  questionNumber: number;
  questionText: string;
  questionType: QuestionType;
  studentAnswer: string;
  studentOptionLetter?: string;
  correctAnswer: string;
  correctOptionLetter?: string;
  markingRubric: string;
  expectedResponse: string;
  explanation?: string;
  isCorrect: boolean;
  marksAwarded: number;
  maxMarks: number;
  feedback?: string;
  diagramUrl?: string;
  diagramName?: string;
}

export interface ExamAttempt {
  id: string;
  examId: string;
  examTitle: string;
  examCategory?: string;
  studentUid: string;
  studentName: string;
  studentEmail: string;
  answers: Record<string, string>;
  questionResults: GradedQuestionResult[];
  score: number;
  totalMarks: number;
  percentage: number;
  passed: boolean;
  timeSpentSeconds: number;
  createdAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  category: string;
  published: boolean;
  createdBy: string;
  createdAt: string;
}

export interface ExtractedQuestionItem {
  number: number;
  text: string;
  options: string[];
}

export interface StudentReportRowItem {
  sequenceLabel: string;
  examTitle: string;
  category: string;
  dateLabel: string;
  score: number;
  totalMarks: number;
  percentage: number;
  passed: boolean;
}

export interface SentStudentReport {
  id: string;
  studentUid: string;
  studentName: string;
  studentEmail: string;
  title: string;
  note?: string;
  totalObtained: number;
  totalPossible: number;
  overallPercentage: number;
  passedCount: number;
  testsCount: number;
  rows: StudentReportRowItem[];
  sentByUid: string;
  sentByName: string;
  createdAt: string;
}

