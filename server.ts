import "dotenv/config";
import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import multer from "multer";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const ENV_PASSWORD_SALT = crypto.randomBytes(16).toString("hex");

interface AdminClaimRecord {
  email: string;
  salt: string;
  hash: string;
}

interface StoredQuestion {
  id: string;
  number: number;
  text: string;
  type: "mcq" | "short_answer";
  options: string[];
  correctAnswer: string;
  markingRubric: string;
  expectedResponse: string;
  marks: number;
  explanation?: string;
  diagramUrl?: string;
  diagramName?: string;
}

interface StoredExam {
  id: string;
  title: string;
  description: string;
  category: string;
  durationMinutes: number;
  passMarkPercent: number;
  published: boolean;
  questions: StoredQuestion[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredStudentRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  phone: string;
  bio: string;
  targetLicenceClass: string;
  role: "student";
  blocked: boolean;
  notificationsEnabled: boolean;
  studyReminders: boolean;
  showExplanations: boolean;
  theme: "dark" | "light";
  isOnline?: boolean;
  lastLoginAt?: string;
  lastSeenAt?: string;
  salt: string;
  hash: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredGradedResult {
  questionId: string;
  questionNumber: number;
  questionText: string;
  questionType: "mcq" | "short_answer";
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

interface StoredAttempt {
  id: string;
  examId: string;
  examTitle: string;
  examCategory: string;
  studentUid: string;
  studentName: string;
  studentEmail: string;
  answers: Record<string, string>;
  questionResults: StoredGradedResult[];
  score: number;
  totalMarks: number;
  percentage: number;
  passed: boolean;
  timeSpentSeconds: number;
  createdAt: string;
}

interface StoredAnnouncement {
  id: string;
  title: string;
  message: string;
  category: string;
  published: boolean;
  createdBy: string;
  createdAt: string;
}

interface StoredMarkingKeyAudit {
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

interface StoredSentReportRow {
  sequenceLabel: string;
  examTitle: string;
  category: string;
  dateLabel: string;
  score: number;
  totalMarks: number;
  percentage: number;
  passed: boolean;
}

interface StoredSentReport {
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
  rows: StoredSentReportRow[];
  sentByUid: string;
  sentByName: string;
  createdAt: string;
}

interface PortalStore {
  students: StoredStudentRecord[];
  exams: StoredExam[];
  attempts: StoredAttempt[];
  announcements: StoredAnnouncement[];
  markingKeyHistory: Record<string, StoredMarkingKeyAudit[]>;
  sentReports: StoredSentReport[];
}

const STORE_PATH = path.join(os.tmpdir(), "maranatha-academy-portal-store.json");
const DIAGRAM_DIR = path.join(os.tmpdir(), "maranatha-diagrams");
try {
  fs.mkdirSync(DIAGRAM_DIR, { recursive: true });
} catch {
  // non-fatal if tmpdir is read-only
}

function detectImageFormat(
  buf: Buffer
): { ext: "png" | "jpg" | "gif" | "webp" | "bmp" | "svg" | "pdf" | "ico" | "tiff" | "avif"; mime: string } | null {
  if (buf.length < 4) return null;
  // PDF: %PDF-
  if (
    buf.length >= 5 &&
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  ) {
    return { ext: "pdf", mime: "application/pdf" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  // GIF87a or GIF89a
  if (
    buf.length >= 6 &&
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return { ext: "gif", mime: "image/gif" };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  // AVIF / ISO BMFF ftypavif or ftypavis
  if (
    buf.length >= 12 &&
    buf[4] === 0x66 &&
    buf[5] === 0x74 &&
    buf[6] === 0x79 &&
    buf[7] === 0x70 &&
    buf.subarray(8, 12).toString("ascii").startsWith("avi")
  ) {
    return { ext: "avif", mime: "image/avif" };
  }
  // TIFF: II*\0 or MM\0*
  if (
    (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
    (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
  ) {
    return { ext: "tiff", mime: "image/tiff" };
  }
  // ICO: 00 00 01 00
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
    return { ext: "ico", mime: "image/x-icon" };
  }
  // BMP: BM
  if (buf[0] === 0x42 && buf[1] === 0x4d) {
    return { ext: "bmp", mime: "image/bmp" };
  }
  // SVG text signature
  const headText = buf.subarray(0, Math.min(buf.length, 512)).toString("utf8").trimStart().toLowerCase();
  if (headText.startsWith("<svg") || (headText.startsWith("<?xml") && headText.includes("<svg"))) {
    return { ext: "svg", mime: "image/svg+xml" };
  }
  return null;
}

function sanitizeDiagramUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, 2048);
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/api/diagrams/") || /^https:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function sanitizeStoredQuestions(rawQuestions: unknown[]): StoredQuestion[] {
  return rawQuestions.slice(0, 50).map((item, idx) => {
    const q = (item && typeof item === "object" ? item : {}) as Partial<StoredQuestion>;
    const diagramUrl = sanitizeDiagramUrl(q.diagramUrl);
    const diagramName =
      typeof q.diagramName === "string" && q.diagramName.trim()
        ? q.diagramName.trim().slice(0, 180)
        : undefined;
    return {
      id: String(q.id || `q_${idx + 1}`).slice(0, 120),
      number: idx + 1,
      text: String(q.text || "").slice(0, 2000),
      type: q.type === "short_answer" ? "short_answer" : "mcq",
      options: Array.isArray(q.options)
        ? q.options.slice(0, 8).map((o) => String(o ?? "").slice(0, 500))
        : [],
      correctAnswer: String(q.correctAnswer || "").slice(0, 1000),
      markingRubric: String(q.markingRubric || "").slice(0, 2000),
      expectedResponse: String(q.expectedResponse || "").slice(0, 2000),
      marks: Number(q.marks) > 0 ? Math.min(20, Number(q.marks)) : 1,
      explanation: q.explanation ? String(q.explanation).slice(0, 2000) : "",
      ...(diagramUrl ? { diagramUrl } : {}),
      ...(diagramName ? { diagramName } : {}),
    };
  });
}

function createSampleExams(createdBy = "admin"): StoredExam[] {
  const now = new Date().toISOString();
  return [
    {
      id: "sample_exam_1",
      title: "Botswana Road Signs & Markings Test 1",
      description:
        "Regulatory, warning, and informational signs prescribed under the Botswana Road Traffic Act.",
      category: "Road Signs",
      durationMinutes: 25,
      passMarkPercent: 75,
      published: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
      questions: [
        {
          id: "q_1",
          number: 1,
          text: "What action must a driver take at an octagonal red STOP sign in Botswana?",
          type: "mcq",
          options: [
            "Slow down and proceed if clear",
            "Come to a complete standstill before the stop line and yield to crossing traffic",
            "Sound the horn and pass through cautiously",
            "Yield only to vehicles approaching from the right",
          ],
          correctAnswer:
            "Come to a complete standstill before the stop line and yield to crossing traffic",
          markingRubric: "Full 1 mark for selecting complete standstill before the stop line.",
          expectedResponse:
            "Come to a complete standstill before the stop line and yield to crossing traffic",
          marks: 1,
          explanation:
            "A STOP sign legally requires all wheels to come to a complete halt behind the white stop line.",
        },
        {
          id: "q_2",
          number: 2,
          text: "What does a solid white centre line on a Botswana highway indicate?",
          type: "mcq",
          options: [
            "Overtaking is permitted when clear",
            "No overtaking or crossing the solid line",
            "Parking is allowed on the shoulder",
            "Pedestrian crossing ahead",
          ],
          correctAnswer: "No overtaking or crossing the solid line",
          markingRubric: "1 mark for identifying the overtaking prohibition.",
          expectedResponse: "No overtaking or crossing the solid line",
          marks: 1,
          explanation:
            "Continuous solid barrier lines prohibit crossing or overtaking due to limited sight distance.",
        },
        {
          id: "q_3",
          number: 3,
          text: "What shape and colour scheme identify a warning road sign in Botswana?",
          type: "mcq",
          options: [
            "Circular blue background with white symbols",
            "Triangular white background with a red border",
            "Rectangular green background with yellow border",
            "Octagonal red background",
          ],
          correctAnswer: "Triangular white background with a red border",
          markingRubric: "1 mark for identifying the triangular warning sign standard.",
          expectedResponse: "Triangular white background with a red border",
          marks: 1,
          explanation:
            "SADC warning signs used in Botswana are equilateral triangles with red borders.",
        },
        {
          id: "q_4",
          number: 4,
          text: "Explain what a driver should do when approaching a flashing amber traffic light at an intersection.",
          type: "short_answer",
          options: [],
          correctAnswer:
            "Proceed with caution and yield to pedestrians or vehicles with right of way",
          markingRubric:
            "Award 1 mark for slowing/caution and 1 mark for yielding to pedestrians or cross-traffic.",
          expectedResponse:
            "Slow down, proceed with caution, and yield to pedestrians and cross-traffic.",
          marks: 2,
          explanation:
            "A flashing amber signal warns drivers to exercise extra caution and yield where necessary.",
        },
      ],
    },
    {
      id: "sample_exam_2",
      title: "Botswana Traffic Rules & Speed Limits",
      description:
        "Statutory speed limits, right-of-way rules, roundabouts, and alcohol limits under Botswana road law.",
      category: "Traffic Rules",
      durationMinutes: 30,
      passMarkPercent: 75,
      published: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
      questions: [
        {
          id: "q_1",
          number: 1,
          text: "What is the general maximum speed limit inside built-up urban areas in Botswana unless posted otherwise?",
          type: "mcq",
          options: ["40 km/h", "60 km/h", "80 km/h", "100 km/h"],
          correctAnswer: "60 km/h",
          markingRubric: "1 mark for 60 km/h urban speed limit.",
          expectedResponse: "60 km/h",
          marks: 1,
          explanation:
            "The statutory default urban speed limit in Botswana is 60 km/h unless signs indicate otherwise.",
        },
        {
          id: "q_2",
          number: 2,
          text: "When entering a roundabout in Botswana, which traffic has the right of way?",
          type: "mcq",
          options: [
            "Traffic entering from the left",
            "Traffic already circulating inside the roundabout from the right",
            "The heavier vehicle",
            "Vehicles moving fastest",
          ],
          correctAnswer: "Traffic already circulating inside the roundabout from the right",
          markingRubric: "1 mark for yielding to circulating traffic from the right.",
          expectedResponse: "Traffic already circulating inside the roundabout from the right",
          marks: 1,
          explanation:
            "In Botswana (keep-left driving), traffic already inside the roundabout approaching from your right has priority.",
        },
        {
          id: "q_3",
          number: 3,
          text: "Which side of the road must vehicles drive on in Botswana?",
          type: "mcq",
          options: ["Right side", "Left side", "Centre lane", "Either side"],
          correctAnswer: "Left side",
          markingRubric: "1 mark for Left side.",
          expectedResponse: "Left side",
          marks: 1,
          explanation: "Vehicles in Botswana travel on the left-hand side of the roadway.",
        },
      ],
    },
    {
      id: "sample_exam_3",
      title: "Defensive Driving & Learner Readiness Mock",
      description:
        "Following distances, night driving, emergency braking, and livestock hazard awareness on Botswana roads.",
      category: "Mock Examination",
      durationMinutes: 35,
      passMarkPercent: 70,
      published: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
      questions: [
        {
          id: "q_1",
          number: 1,
          text: "What minimum following distance rule is recommended in dry daylight conditions?",
          type: "mcq",
          options: [
            "1-second rule",
            "2-second rule",
            "Half-second rule",
            "5-metre fixed gap",
          ],
          correctAnswer: "2-second rule",
          markingRubric: "1 mark for 2-second rule.",
          expectedResponse: "2-second rule",
          marks: 1,
          explanation:
            "Maintain at least a 2-second time gap in good conditions, and double it in rain or poor visibility.",
        },
        {
          id: "q_2",
          number: 2,
          text: "When driving at night with headlights on high beam and an oncoming vehicle approaches, when must you dip your lights?",
          type: "mcq",
          options: [
            "Only inside towns",
            "At least 150–200 metres before meeting the oncoming vehicle to avoid dazzling the driver",
            "Never on highways",
            "Only if the other driver flashes first",
          ],
          correctAnswer:
            "At least 150–200 metres before meeting the oncoming vehicle to avoid dazzling the driver",
          markingRubric: "1 mark for dipping headlights before dazzling oncoming traffic.",
          expectedResponse:
            "At least 150–200 metres before meeting the oncoming vehicle to avoid dazzling the driver",
          marks: 1,
          explanation:
            "Dipping headlights early prevents blinding oncoming drivers and preserves mutual road safety.",
        },
      ],
    },
  ];
}

function loadStore(): PortalStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, "utf8")) as Partial<PortalStore>;
      return {
        students: Array.isArray(parsed.students) ? parsed.students : [],
        exams:
          Array.isArray(parsed.exams) && parsed.exams.length > 0
            ? parsed.exams
            : createSampleExams(),
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
        announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
        markingKeyHistory:
          parsed.markingKeyHistory && typeof parsed.markingKeyHistory === "object"
            ? parsed.markingKeyHistory
            : {},
        sentReports: Array.isArray(parsed.sentReports) ? parsed.sentReports : [],
      };
    }
  } catch {
    // ignore corrupted store and recreate
  }
  return {
    students: [],
    exams: createSampleExams(),
    attempts: [],
    announcements: [
      {
        id: "ann_welcome_1",
        title: "Welcome to Maranatha Academy Driving Theory",
        message:
          "Register with your own email, complete practice tests, review every correction, and retake any exam as many times as you need.",
        category: "Notice",
        published: true,
        createdBy: "admin",
        createdAt: new Date().toISOString(),
      },
    ],
    markingKeyHistory: {},
    sentReports: [],
  };
}

const portalStore: PortalStore = loadStore();

function saveStore() {
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(portalStore), { mode: 0o600 });
  } catch {
    // non-fatal if tmpdir is read-only
  }
}

let claimedAdminRecord: AdminClaimRecord | null = null;
const revokedTokens = new Set<string>();

function hashPasswordScrypt(password: string, salt: string): Buffer {
  return crypto.scryptSync(password, salt, 64);
}

function constantTimeEqualsString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function matchesAdminIdentifier(input: string, configured: string): boolean {
  const a = input.trim().toLowerCase();
  const b = configured.trim().toLowerCase();
  if (!b) return true;
  if (constantTimeEqualsString(a, b)) return true;
  // Support matching username vs @gmail.com alias for the configured admin account
  if (!b.includes("@") && constantTimeEqualsString(a, `${b}@gmail.com`)) return true;
  if (b.endsWith("@gmail.com") && constantTimeEqualsString(a, b.slice(0, -"@gmail.com".length))) {
    return true;
  }
  return false;
}

interface SessionTokenPayload {
  uid: string;
  email: string;
  role: "admin" | "student";
  jti: string;
  exp: number;
}

function signSessionToken(uid: string, email: string, role: "admin" | "student"): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid,
      email,
      role,
      jti: crypto.randomUUID(),
      exp: Date.now() + 24 * 60 * 60 * 1000,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): SessionTokenPayload | null {
  if (!token || revokedTokens.has(token)) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("base64url");
  if (!constantTimeEqualsString(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as Partial<SessionTokenPayload>;
    if (
      (parsed.role !== "admin" && parsed.role !== "student") ||
      !parsed.email ||
      !parsed.uid ||
      !parsed.exp ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return {
      uid: parsed.uid,
      email: parsed.email,
      role: parsed.role,
      jti: parsed.jti || "",
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  return authHeader.slice(7).trim();
}

function sanitizeStudent(record: StoredStudentRecord) {
  const { salt: _salt, hash: _hash, ...safe } = record;
  return safe;
}

function requireAdminAuth(
  req: express.Request,
  res: express.Response
): SessionTokenPayload | null {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Missing authorization token." });
    return null;
  }
  const verified = verifySessionToken(token);
  if (!verified || verified.role !== "admin") {
    res.status(403).json({ error: "Admin authorization required." });
    return null;
  }
  return verified;
}

function requireStudentAuth(
  req: express.Request,
  res: express.Response
): { payload: SessionTokenPayload; student: StoredStudentRecord } | null {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Missing authorization token." });
    return null;
  }
  const verified = verifySessionToken(token);
  if (!verified || verified.role !== "student") {
    res.status(401).json({ error: "Student authorization required." });
    return null;
  }
  const student = portalStore.students.find((s) => s.uid === verified.uid);
  if (!student) {
    res.status(401).json({ error: "Account not found." });
    return null;
  }
  if (student.blocked) {
    res.status(403).json({ error: "Your account has been suspended by an administrator." });
    return null;
  }
  return { payload: verified, student };
}

const app = express();
app.use(express.json({ limit: "10mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const diagramUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server environment.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

// ================= DIAGRAM UPLOAD & SERVING =================

app.post("/api/upload-diagram", diagramUpload.single("file"), (req, res) => {
  const authToken = extractBearerToken(req);
  if (authToken) {
    const verified = verifySessionToken(authToken);
    if (!verified || verified.role !== "admin") {
      res.status(403).json({ error: "Admin authorization required to upload diagrams." });
      return;
    }
  }

  const file = req.file;
  if (!file) {
    res.status(400).json({ error: "Select an image (JPG, PNG, WEBP, GIF, SVG, BMP) or PDF diagram." });
    return;
  }

  const detected = detectImageFormat(file.buffer);
  if (!detected) {
    res.status(400).json({
      error: "Invalid diagram file. Upload a valid image (PNG, JPG, WEBP, GIF, BMP, SVG) or PDF.",
    });
    return;
  }

  try {
    fs.mkdirSync(DIAGRAM_DIR, { recursive: true });
    const filename = `diag_${crypto.randomUUID().replace(/-/g, "")}.${detected.ext}`;
    const destPath = path.resolve(DIAGRAM_DIR, filename);
    if (!destPath.startsWith(DIAGRAM_DIR + path.sep)) {
      res.status(400).json({ error: "Invalid destination path." });
      return;
    }
    fs.writeFileSync(destPath, file.buffer, { mode: 0o600 });
    const cleanName = path
      .basename(file.originalname || filename)
      .replace(/[^\w.\- ]+/g, "_")
      .slice(0, 120);
    res.json({
      url: `/api/diagrams/${filename}`,
      filename: cleanName || filename,
    });
  } catch {
    res.status(500).json({ error: "Failed to save diagram file." });
  }
});

app.get("/api/diagrams/:filename", (req, res) => {
  const rawName = String(req.params.filename || "");
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif|bmp|svg|pdf|ico|tiff|avif)$/.test(rawName)) {
    res.status(400).json({ error: "Invalid diagram filename." });
    return;
  }

  const targetPath = path.resolve(DIAGRAM_DIR, rawName);
  if (!targetPath.startsWith(DIAGRAM_DIR + path.sep) || !fs.existsSync(targetPath)) {
    res.status(404).json({ error: "Diagram not found." });
    return;
  }

  const ext = path.extname(rawName).toLowerCase();
  const mime =
    ext === ".png"
      ? "image/png"
      : ext === ".webp"
      ? "image/webp"
      : ext === ".gif"
      ? "image/gif"
      : ext === ".bmp"
      ? "image/bmp"
      : ext === ".svg"
      ? "image/svg+xml"
      : ext === ".ico"
      ? "image/x-icon"
      : ext === ".tiff"
      ? "image/tiff"
      : ext === ".avif"
      ? "image/avif"
      : ext === ".pdf"
      ? "application/pdf"
      : "image/jpeg";

  res.setHeader("Content-Type", mime);
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (ext === ".svg") {
    res.setHeader("Content-Security-Policy", "sandbox");
  }
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.sendFile(targetPath);
});

// ================= ADMIN AUTH =================

app.get("/api/admin/auth/status", (_req, res) => {
  const envPasswordSet = Boolean(
    process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0
  );
  const configured = envPasswordSet || Boolean(claimedAdminRecord);
  res.json({
    configured,
    mode: envPasswordSet ? "env" : claimedAdminRecord ? "claimed" : "claim_required",
  });
});

app.post("/api/admin/auth/claim", (req, res) => {
  const envPasswordSet = Boolean(
    process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0
  );
  if (envPasswordSet || claimedAdminRecord) {
    res.status(409).json({ error: "Admin credentials have already been configured." });
    return;
  }

  const { email, password } = req.body as { email?: unknown; password?: unknown };
  if (typeof email !== "string" || typeof password !== "string") {
    res.status(400).json({ error: "Email/username and password are required." });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail.length < 3 || normalizedEmail.length > 200) {
    res.status(400).json({ error: "Enter a valid admin email or username (at least 3 characters)." });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: "Password must be between 8 and 128 characters." });
    return;
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const hash = hashPasswordScrypt(password, salt).toString("hex");
  claimedAdminRecord = { email: normalizedEmail, salt, hash };

  const token = signSessionToken("admin_server_session", normalizedEmail, "admin");
  res.json({ token, email: normalizedEmail, role: "admin" });
});

app.post("/api/admin/auth/login", (req, res) => {
  const { email, password } = req.body as { email?: unknown; password?: unknown };
  if (typeof email !== "string" || typeof password !== "string") {
    res.status(400).json({ error: "Email/username and password are required." });
    return;
  }

  const normalizedInputEmail = email.trim().toLowerCase();
  const envPassword = process.env.ADMIN_PASSWORD?.trim() || "";
  const envEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();

  if (envPassword.length > 0) {
    if (envEmail && !matchesAdminIdentifier(normalizedInputEmail, envEmail)) {
      res.status(401).json({ error: "Invalid admin credentials." });
      return;
    }
    const expectedHash = hashPasswordScrypt(envPassword, ENV_PASSWORD_SALT);
    const inputHash = hashPasswordScrypt(password, ENV_PASSWORD_SALT);
    if (!crypto.timingSafeEqual(expectedHash, inputHash)) {
      res.status(401).json({ error: "Invalid admin credentials." });
      return;
    }
    const effectiveEmail = envEmail || normalizedInputEmail;
    const token = signSessionToken("admin_server_session", effectiveEmail, "admin");
    res.json({ token, email: effectiveEmail, role: "admin" });
    return;
  }

  if (!claimedAdminRecord) {
    res.status(409).json({
      code: "claim_required",
      error: "No admin password is set yet. Complete the First-Run Admin Setup to create your password.",
    });
    return;
  }

  if (!matchesAdminIdentifier(normalizedInputEmail, claimedAdminRecord.email)) {
    res.status(401).json({ error: "Invalid admin credentials." });
    return;
  }

  const candidateHash = hashPasswordScrypt(password, claimedAdminRecord.salt);
  const storedHash = Buffer.from(claimedAdminRecord.hash, "hex");
  if (
    candidateHash.length !== storedHash.length ||
    !crypto.timingSafeEqual(candidateHash, storedHash)
  ) {
    res.status(401).json({ error: "Invalid admin credentials." });
    return;
  }

  const token = signSessionToken("admin_server_session", claimedAdminRecord.email, "admin");
  res.json({ token, email: claimedAdminRecord.email, role: "admin" });
});

app.get("/api/admin/auth/me", (req, res) => {
  const verified = requireAdminAuth(req, res);
  if (!verified) return;
  res.json({ email: verified.email, role: "admin" });
});

app.post("/api/admin/auth/logout", (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    revokedTokens.add(token);
  }
  res.json({ ok: true });
});

// ================= STUDENT AUTH (INSTANT EMAIL REGISTRATION & SIGN-IN) =================

app.post("/api/student/register", (req, res) => {
  const { fullName, email, password } = req.body as {
    fullName?: unknown;
    email?: unknown;
    password?: unknown;
  };
  if (
    typeof fullName !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string"
  ) {
    res.status(400).json({ error: "Full name, email, and password are required." });
    return;
  }

  const trimmedName = fullName.trim().slice(0, 120);
  const rawIdentifier = email.trim().toLowerCase();
  if (trimmedName.length < 2) {
    res.status(400).json({ error: "Enter your full name (at least 2 characters)." });
    return;
  }

  let normalizedEmail = rawIdentifier;
  if (rawIdentifier.includes("@")) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawIdentifier) || rawIdentifier.length > 200) {
      res.status(400).json({ error: "Enter a valid email address." });
      return;
    }
  } else {
    if (!/^[a-z0-9._-]{3,40}$/.test(rawIdentifier)) {
      res.status(400).json({
        error: "Enter a valid email address or username (3–40 letters, numbers, '.', '_', '-').",
      });
      return;
    }
    normalizedEmail = `${rawIdentifier}@learners.maranatha.local`;
  }

  if (
    normalizedEmail === "amogelangmanyatse283@gmail.com" ||
    normalizedEmail === "manyatseamogelang3@gmail.com"
  ) {
    res.status(403).json({
      error: "Administrator email addresses cannot register as a new student account here.",
    });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: "Password must be between 6 and 128 characters." });
    return;
  }

  const existing = portalStore.students.find((s) => s.email === normalizedEmail);
  if (existing) {
    res.status(409).json({
      error: "An account with this email or username is already registered. Sign in with your password.",
    });
    return;
  }

  const now = new Date().toISOString();
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = hashPasswordScrypt(password, salt).toString("hex");
  const uid = `stu_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

  const student: StoredStudentRecord = {
    uid,
    email: normalizedEmail,
    displayName: trimmedName,
    photoURL: "",
    phone: "",
    bio: "",
    targetLicenceClass: "Class B (Light Motor Vehicle)",
    role: "student",
    blocked: false,
    notificationsEnabled: true,
    studyReminders: true,
    showExplanations: true,
    theme: "dark",
    isOnline: true,
    lastLoginAt: now,
    lastSeenAt: now,
    salt,
    hash,
    createdAt: now,
    updatedAt: now,
  };

  portalStore.students.push(student);
  saveStore();

  const token = signSessionToken(student.uid, student.email, "student");
  res.json({ token, user: sanitizeStudent(student) });
});

app.post("/api/student/login", (req, res) => {
  const { email, password } = req.body as { email?: unknown; password?: unknown };
  if (typeof email !== "string" || typeof password !== "string") {
    res.status(400).json({ error: "Registered email/username and password are required." });
    return;
  }

  const normalizedInput = email.trim().toLowerCase();
  let student = portalStore.students.find((s) => {
    if (s.email === normalizedInput) return true;
    if (!normalizedInput.includes("@")) {
      return s.email === `${normalizedInput}@learners.maranatha.local`;
    }
    return false;
  });
  if (!student && !normalizedInput.includes("@")) {
    const prefixMatches = portalStore.students.filter(
      (s) => s.email.split("@")[0] === normalizedInput
    );
    if (prefixMatches.length === 1) {
      student = prefixMatches[0];
    }
  }
  if (!student) {
    res.status(401).json({
      error: "Incorrect email/username or password, or account not registered yet.",
    });
    return;
  }

  const candidateHash = hashPasswordScrypt(password, student.salt);
  const storedHash = Buffer.from(student.hash, "hex");
  if (
    candidateHash.length !== storedHash.length ||
    !crypto.timingSafeEqual(candidateHash, storedHash)
  ) {
    res.status(401).json({
      error: "Incorrect email/username or password.",
    });
    return;
  }

  const now = new Date().toISOString();
  student.isOnline = true;
  student.lastLoginAt = now;
  student.lastSeenAt = now;
  student.updatedAt = now;
  saveStore();

  const token = signSessionToken(student.uid, student.email, "student");
  res.json({ token, user: sanitizeStudent(student) });
});

app.post("/api/student/change-password", (req, res) => {
  const authCtx = requireStudentAuth(req, res);
  if (!authCtx) return;

  const { currentPassword, newPassword } = req.body as {
    currentPassword?: unknown;
    newPassword?: unknown;
  };
  if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
    res.status(400).json({ error: "Current password and new password are required." });
    return;
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: "New password must be between 6 and 128 characters." });
    return;
  }

  const candidateHash = hashPasswordScrypt(currentPassword, authCtx.student.salt);
  const storedHash = Buffer.from(authCtx.student.hash, "hex");
  if (
    candidateHash.length !== storedHash.length ||
    !crypto.timingSafeEqual(candidateHash, storedHash)
  ) {
    res.status(401).json({ error: "Current password is incorrect." });
    return;
  }

  const nextSalt = crypto.randomBytes(16).toString("hex");
  authCtx.student.salt = nextSalt;
  authCtx.student.hash = hashPasswordScrypt(newPassword, nextSalt).toString("hex");
  authCtx.student.updatedAt = new Date().toISOString();
  saveStore();
  res.json({ ok: true });
});

app.post("/api/student/logout", (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    const verified = verifySessionToken(token);
    if (verified && verified.role === "student") {
      const student = portalStore.students.find((s) => s.uid === verified.uid);
      if (student) {
        const now = new Date().toISOString();
        student.isOnline = false;
        student.lastSeenAt = now;
        student.updatedAt = now;
        saveStore();
      }
    }
    revokedTokens.add(token);
  }
  res.json({ ok: true });
});

app.post("/api/portal/student/presence", (req, res) => {
  const authCtx = requireStudentAuth(req, res);
  if (!authCtx) return;

  const { isOnline } = (req.body || {}) as { isOnline?: unknown };
  const now = new Date().toISOString();
  authCtx.student.isOnline = Boolean(isOnline);
  authCtx.student.lastSeenAt = now;
  authCtx.student.updatedAt = now;
  saveStore();
  res.json({ ok: true, isOnline: authCtx.student.isOnline, lastSeenAt: now });
});

// ================= PORTAL DATA API (STUDENT & ADMIN) =================

app.get("/api/portal/me", (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Missing authorization token." });
    return;
  }
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ error: "Invalid or expired session." });
    return;
  }
  if (verified.role === "admin") {
    res.json({
      user: {
        uid: verified.uid,
        email: verified.email,
        displayName: "Academy Administrator",
        role: "admin",
        blocked: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    return;
  }
  const student = portalStore.students.find((s) => s.uid === verified.uid);
  if (!student) {
    res.status(401).json({ error: "Student account not found." });
    return;
  }
  res.json({ user: sanitizeStudent(student) });
});

app.get("/api/portal/student/bootstrap", (req, res) => {
  const authCtx = requireStudentAuth(req, res);
  if (!authCtx) return;

  const now = new Date().toISOString();
  authCtx.student.isOnline = true;
  authCtx.student.lastSeenAt = now;
  saveStore();

  const publishedExams = portalStore.exams
    .filter((e) => e.published)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map((exam) => ({
      ...exam,
      questions: exam.questions.map((q) => ({
        id: q.id,
        number: q.number,
        text: q.text,
        type: q.type,
        options: q.options,
        correctAnswer: "",
        markingRubric: "",
        expectedResponse: "",
        marks: q.marks,
        ...(q.diagramUrl ? { diagramUrl: q.diagramUrl } : {}),
        ...(q.diagramName ? { diagramName: q.diagramName } : {}),
      })),
    }));

  const studentAttempts = portalStore.attempts
    .filter((a) => a.studentUid === authCtx.student.uid)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const publishedAnnouncements = portalStore.announcements
    .filter((a) => a.published)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const studentReports = portalStore.sentReports
    .filter((r) => r.studentUid === authCtx.student.uid)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  res.json({
    user: sanitizeStudent(authCtx.student),
    exams: publishedExams,
    attempts: studentAttempts,
    announcements: publishedAnnouncements,
    sentReports: studentReports,
  });
});

app.patch("/api/portal/student/profile", (req, res) => {
  const authCtx = requireStudentAuth(req, res);
  if (!authCtx) return;

  const updates = req.body as Record<string, unknown>;
  const s = authCtx.student;

  if (typeof updates.displayName === "string") {
    s.displayName = updates.displayName.trim().slice(0, 120) || s.displayName;
  }
  if (typeof updates.photoURL === "string") {
    s.photoURL = updates.photoURL.trim().slice(0, 1024);
  }
  if (typeof updates.phone === "string") {
    s.phone = updates.phone.trim().slice(0, 40);
  }
  if (typeof updates.bio === "string") {
    s.bio = updates.bio.trim().slice(0, 500);
  }
  if (typeof updates.targetLicenceClass === "string") {
    s.targetLicenceClass = updates.targetLicenceClass.trim().slice(0, 80);
  }
  if (typeof updates.notificationsEnabled === "boolean") {
    s.notificationsEnabled = updates.notificationsEnabled;
  }
  if (typeof updates.studyReminders === "boolean") {
    s.studyReminders = updates.studyReminders;
  }
  if (typeof updates.showExplanations === "boolean") {
    s.showExplanations = updates.showExplanations;
  }
  if (updates.theme === "dark" || updates.theme === "light") {
    s.theme = updates.theme;
  }
  s.updatedAt = new Date().toISOString();
  saveStore();

  res.json({ user: sanitizeStudent(s) });
});

app.post("/api/portal/student/attempts", async (req, res) => {
  const authCtx = requireStudentAuth(req, res);
  if (!authCtx) return;

  const { examId, answers, timeSpentSeconds } = req.body as {
    examId?: unknown;
    answers?: unknown;
    timeSpentSeconds?: unknown;
  };
  if (typeof examId !== "string") {
    res.status(400).json({ error: "examId is required." });
    return;
  }
  const exam = portalStore.exams.find((e) => e.id === examId && e.published);
  if (!exam) {
    res.status(404).json({ error: "Published examination not found." });
    return;
  }

  const rawAnswers =
    answers && typeof answers === "object" && !Array.isArray(answers)
      ? (answers as Record<string, unknown>)
      : {};
  const cleanAnswers: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawAnswers).slice(0, 50)) {
    cleanAnswers[k] = String(v ?? "").slice(0, 1000);
  }

  const questionResults: StoredGradedResult[] = [];
  let totalScore = 0;
  let totalMarks = 0;

  for (const q of exam.questions) {
    const studentAns = (cleanAnswers[q.id] || "").trim();
    const maxMarks = Number(q.marks) > 0 ? Number(q.marks) : 1;
    totalMarks += maxMarks;

    if (q.type === "mcq") {
      const rawKey = (q.correctAnswer || "").trim();
      let resolvedCorrect = rawKey;
      let correctOptionLetter = "";
      const letterMatch = rawKey.match(/^([A-D])$/i);
      if (letterMatch) {
        correctOptionLetter = letterMatch[1].toUpperCase();
        const letterIdx = correctOptionLetter.charCodeAt(0) - 65;
        if (q.options[letterIdx]) {
          resolvedCorrect = q.options[letterIdx];
        }
      } else if (rawKey && Array.isArray(q.options)) {
        const matchedIdx = q.options.findIndex(
          (opt) => opt.trim().toLowerCase() === rawKey.toLowerCase()
        );
        if (matchedIdx >= 0 && matchedIdx < 26) {
          correctOptionLetter = String.fromCharCode(65 + matchedIdx);
        }
      }

      let studentOptionLetter = "";
      const stuLetterMatch = studentAns.match(/^([A-D])$/i);
      if (stuLetterMatch) {
        studentOptionLetter = stuLetterMatch[1].toUpperCase();
      } else if (studentAns && Array.isArray(q.options)) {
        const stuIdx = q.options.findIndex(
          (opt) => opt.trim().toLowerCase() === studentAns.toLowerCase()
        );
        if (stuIdx >= 0 && stuIdx < 26) {
          studentOptionLetter = String.fromCharCode(65 + stuIdx);
        }
      }

      const normalizedStudent = studentAns.toLowerCase();
      const normalizedKey = resolvedCorrect.trim().toLowerCase();
      const isCorrect = Boolean(
        normalizedStudent &&
          (normalizedStudent === normalizedKey ||
            (rawKey && normalizedStudent === rawKey.toLowerCase()))
      );
      const marksAwarded = isCorrect ? maxMarks : 0;
      totalScore += marksAwarded;
      questionResults.push({
        questionId: q.id,
        questionNumber: q.number,
        questionText: q.text,
        questionType: q.type,
        studentAnswer: studentAns,
        ...(studentOptionLetter ? { studentOptionLetter } : {}),
        correctAnswer: resolvedCorrect || rawKey,
        ...(correctOptionLetter ? { correctOptionLetter } : {}),
        markingRubric: "",
        expectedResponse: q.expectedResponse || resolvedCorrect || rawKey,
        isCorrect,
        marksAwarded,
        maxMarks,
        ...(q.diagramUrl ? { diagramUrl: q.diagramUrl } : {}),
        ...(q.diagramName ? { diagramName: q.diagramName } : {}),
      });
    } else {
      let marksAwarded = 0;
      let isCorrect = false;

      if (studentAns) {
        try {
          if (process.env.GEMINI_API_KEY) {
            const ai = getGeminiClient();
            const response = await ai.models.generateContent({
              model: "gemini-4-hydrogen",
              contents: `Grade this Botswana driving theory short-answer response strictly using the provided marking key.
Question: ${q.text}
Correct Answer Key: ${q.correctAnswer}
Expected Response: ${q.expectedResponse}
Marking Rubric: ${q.markingRubric}
Maximum Marks: ${maxMarks}
Student Answer: ${studentAns}`,
              config: {
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    marksAwarded: { type: Type.NUMBER },
                    isCorrect: { type: Type.BOOLEAN },
                    feedback: { type: Type.STRING },
                  },
                  required: ["marksAwarded", "isCorrect", "feedback"],
                },
              },
            });
            const parsed = JSON.parse((response.text ?? "{}").trim()) as {
              marksAwarded?: number;
              isCorrect?: boolean;
              feedback?: string;
            };
            marksAwarded = Math.max(0, Math.min(maxMarks, Number(parsed.marksAwarded) || 0));
            isCorrect = Boolean(parsed.isCorrect ?? marksAwarded >= maxMarks * 0.5);
          } else {
            throw new Error("Fallback rubric check");
          }
        } catch {
          const expected = (q.expectedResponse || q.correctAnswer || "").trim().toLowerCase();
          const keywords = expected
            .split(/[^a-z0-9]+/)
            .filter((w) => w.length >= 4);
          const studentLower = studentAns.toLowerCase();
          const matched = keywords.filter((w) => studentLower.includes(w));
          const ratio = keywords.length > 0 ? matched.length / keywords.length : 0;
          isCorrect = ratio >= 0.4;
          marksAwarded = isCorrect ? (ratio >= 0.7 ? maxMarks : Math.ceil(maxMarks * 0.5)) : 0;
        }
      }

      totalScore += marksAwarded;
      questionResults.push({
        questionId: q.id,
        questionNumber: q.number,
        questionText: q.text,
        questionType: q.type,
        studentAnswer: studentAns,
        correctAnswer: q.correctAnswer || q.expectedResponse,
        markingRubric: "",
        expectedResponse: q.expectedResponse || q.correctAnswer,
        isCorrect,
        marksAwarded,
        maxMarks,
        ...(q.diagramUrl ? { diagramUrl: q.diagramUrl } : {}),
        ...(q.diagramName ? { diagramName: q.diagramName } : {}),
      });
    }
  }

  const percentage = totalMarks > 0 ? Math.round((totalScore / totalMarks) * 100) : 0;
  const passed = percentage >= (exam.passMarkPercent || 70);

  const attempt: StoredAttempt = {
    id: `attempt_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
    examId: exam.id,
    examTitle: exam.title,
    examCategory: exam.category,
    studentUid: authCtx.student.uid,
    studentName: authCtx.student.displayName,
    studentEmail: authCtx.student.email,
    answers: cleanAnswers,
    questionResults,
    score: totalScore,
    totalMarks,
    percentage,
    passed,
    timeSpentSeconds: Math.max(0, Math.round(Number(timeSpentSeconds) || 0)),
    createdAt: new Date().toISOString(),
  };

  portalStore.attempts.unshift(attempt);
  saveStore();
  res.json({ attempt });
});

// ================= ADMIN PORTAL API =================

app.get("/api/portal/admin/bootstrap", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  const exams = [...portalStore.exams].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  const attempts = [...portalStore.attempts].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const announcements = [...portalStore.announcements].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const sentReports = [...portalStore.sentReports].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  res.json({
    exams,
    attempts,
    announcements,
    students: portalStore.students.map(sanitizeStudent),
    sentReports,
  });
});

app.post("/api/portal/admin/exams", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  const body = req.body as Partial<StoredExam>;
  if (!body.title || typeof body.title !== "string" || !body.title.trim()) {
    res.status(400).json({ error: "Examination title is required." });
    return;
  }

  const now = new Date().toISOString();
  const examId = `exam_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
  const rawQuestions = Array.isArray(body.questions) ? body.questions : [];
  const questions = sanitizeStoredQuestions(rawQuestions);

  const exam: StoredExam = {
    id: examId,
    title: body.title.trim().slice(0, 160),
    description: String(body.description || "").trim().slice(0, 1000),
    category: String(body.category || "Road Signs").trim().slice(0, 80),
    durationMinutes: Math.max(1, Math.min(300, Number(body.durationMinutes) || 30)),
    passMarkPercent: Math.max(0, Math.min(100, Number(body.passMarkPercent) || 70)),
    published: Boolean(body.published),
    questions,
    createdBy: admin.uid,
    createdAt: now,
    updatedAt: now,
  };

  portalStore.exams.unshift(exam);
  saveStore();
  res.json({ exam });
});

app.patch("/api/portal/admin/exams/:examId", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  const exam = portalStore.exams.find((e) => e.id === req.params.examId);
  if (!exam) {
    res.status(404).json({ error: "Examination not found." });
    return;
  }

  const updates = req.body as Partial<StoredExam>;
  if (typeof updates.title === "string") exam.title = updates.title.trim().slice(0, 160);
  if (typeof updates.description === "string") {
    exam.description = updates.description.trim().slice(0, 1000);
  }
  if (typeof updates.category === "string") exam.category = updates.category.trim().slice(0, 80);
  if (updates.durationMinutes !== undefined) {
    exam.durationMinutes = Math.max(1, Math.min(300, Number(updates.durationMinutes) || 30));
  }
  if (updates.passMarkPercent !== undefined) {
    exam.passMarkPercent = Math.max(0, Math.min(100, Number(updates.passMarkPercent) || 70));
  }
  if (typeof updates.published === "boolean") exam.published = updates.published;
  if (Array.isArray(updates.questions)) {
    exam.questions = sanitizeStoredQuestions(updates.questions);
  }
  exam.updatedAt = new Date().toISOString();
  saveStore();
  res.json({ exam });
});

app.delete("/api/portal/admin/exams/:examId", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  portalStore.exams = portalStore.exams.filter((e) => e.id !== req.params.examId);
  saveStore();
  res.json({ ok: true });
});

app.post("/api/portal/admin/exams/:examId/marking-key", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  const exam = portalStore.exams.find((e) => e.id === req.params.examId);
  if (!exam) {
    res.status(404).json({ error: "Examination not found." });
    return;
  }

  const {
    questionId,
    correctAnswer,
    markingRubric,
    expectedResponse,
    explanation,
    reason,
  } = req.body as Record<string, unknown>;

  const target = exam.questions.find((q) => q.id === questionId);
  if (!target) {
    res.status(404).json({ error: "Question not found in this exam." });
    return;
  }

  const entry: StoredMarkingKeyAudit = {
    id: `mkhist_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
    examId: exam.id,
    questionId: target.id,
    questionNumber: target.number,
    editedByUid: admin.uid,
    editedByEmail: admin.email,
    previousCorrectAnswer: target.correctAnswer || "",
    newCorrectAnswer: String(correctAnswer || "").trim().slice(0, 1000),
    previousMarkingRubric: target.markingRubric || "",
    newMarkingRubric: String(markingRubric || "").trim().slice(0, 2000),
    previousExpectedResponse: target.expectedResponse || "",
    newExpectedResponse: String(expectedResponse || "").trim().slice(0, 2000),
    reason: String(reason || "Post-publish marking key update").trim().slice(0, 400),
    editedAt: new Date().toISOString(),
  };

  target.correctAnswer = entry.newCorrectAnswer;
  target.markingRubric = entry.newMarkingRubric;
  target.expectedResponse = entry.newExpectedResponse;
  if (typeof explanation === "string") {
    target.explanation = explanation.trim().slice(0, 2000);
  }
  exam.updatedAt = new Date().toISOString();

  if (!portalStore.markingKeyHistory[exam.id]) {
    portalStore.markingKeyHistory[exam.id] = [];
  }
  portalStore.markingKeyHistory[exam.id].unshift(entry);
  saveStore();
  res.json({ questions: exam.questions });
});

app.get("/api/portal/admin/exams/:examId/marking-key-history", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  const history = portalStore.markingKeyHistory[req.params.examId] || [];
  res.json({ history });
});

app.patch("/api/portal/admin/students/:uid/block", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  const student = portalStore.students.find((s) => s.uid === req.params.uid);
  if (!student) {
    res.status(404).json({ error: "Student not found." });
    return;
  }
  const { blocked } = req.body as { blocked?: unknown };
  student.blocked = Boolean(blocked);
  student.updatedAt = new Date().toISOString();
  saveStore();
  res.json({ student: sanitizeStudent(student) });
});

app.delete("/api/portal/admin/students/:uid", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  portalStore.students = portalStore.students.filter((s) => s.uid !== req.params.uid);
  portalStore.attempts = portalStore.attempts.filter((a) => a.studentUid !== req.params.uid);
  saveStore();
  res.json({ ok: true });
});

app.delete("/api/portal/admin/attempts/:attemptId", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  portalStore.attempts = portalStore.attempts.filter((a) => a.id !== req.params.attemptId);
  saveStore();
  res.json({ ok: true });
});

app.post("/api/portal/admin/announcements", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  const { title, message, category, published } = req.body as Record<string, unknown>;
  if (typeof title !== "string" || typeof message !== "string" || !title.trim() || !message.trim()) {
    res.status(400).json({ error: "Title and message are required." });
    return;
  }

  const item: StoredAnnouncement = {
    id: `ann_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
    title: title.trim().slice(0, 160),
    message: message.trim().slice(0, 2000),
    category: String(category || "Notice").trim().slice(0, 60),
    published: Boolean(published),
    createdBy: admin.uid,
    createdAt: new Date().toISOString(),
  };

  portalStore.announcements.unshift(item);
  saveStore();
  res.json({ announcement: item });
});

app.delete("/api/portal/admin/announcements/:id", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  portalStore.announcements = portalStore.announcements.filter((a) => a.id !== req.params.id);
  saveStore();
  res.json({ ok: true });
});

app.post("/api/portal/admin/seed-samples", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  const samples = createSampleExams(admin.uid).map((s, idx) => ({
    ...s,
    id: `exam_${Date.now()}_${idx}_${crypto.randomUUID().slice(0, 4)}`,
  }));
  portalStore.exams.unshift(...samples);
  saveStore();
  res.json({ count: samples.length });
});

app.post("/api/portal/admin/student-reports", (req, res) => {
  const admin = requireAdminAuth(req, res);
  if (!admin) return;

  const body = req.body as Partial<StoredSentReport>;
  if (!body.studentUid || typeof body.studentUid !== "string") {
    res.status(400).json({ error: "studentUid is required." });
    return;
  }

  const rawRows = Array.isArray(body.rows) ? body.rows : [];
  const rows: StoredSentReportRow[] = rawRows.slice(0, 100).map((r, idx) => ({
    sequenceLabel: String(r?.sequenceLabel || `Test ${idx + 1}`).slice(0, 40),
    examTitle: String(r?.examTitle || `Test ${idx + 1}`).slice(0, 160),
    category: String(r?.category || "Driving Theory").slice(0, 80),
    dateLabel: String(r?.dateLabel || "").slice(0, 40),
    score: Math.max(0, Number(r?.score) || 0),
    totalMarks: Math.max(0, Number(r?.totalMarks) || 0),
    percentage: Math.max(0, Math.min(100, Number(r?.percentage) || 0)),
    passed: Boolean(r?.passed),
  }));

  const cleanNote = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";
  const report: StoredSentReport = {
    id: `rep_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
    studentUid: body.studentUid.slice(0, 128),
    studentName: String(body.studentName || "Student").slice(0, 120),
    studentEmail: String(body.studentEmail || "").slice(0, 200),
    title: `Performance Report - ${String(body.studentName || "Student").slice(0, 120)}`.slice(0, 160),
    ...(cleanNote ? { note: cleanNote } : {}),
    totalObtained: Math.max(0, Number(body.totalObtained) || 0),
    totalPossible: Math.max(0, Number(body.totalPossible) || 0),
    overallPercentage: Math.max(0, Math.min(100, Number(body.overallPercentage) || 0)),
    passedCount: Math.max(0, Number(body.passedCount) || 0),
    testsCount: rows.length,
    rows,
    sentByUid: admin.uid,
    sentByName:
      typeof body.sentByName === "string" && body.sentByName.trim() && !body.sentByName.includes("@")
        ? body.sentByName.trim().slice(0, 120)
        : "Maranatha Academy Instructor",
    createdAt: new Date().toISOString(),
  };

  portalStore.sentReports.unshift(report);
  saveStore();
  res.json({ report });
});

// ================= OCR & SHORT-ANSWER AI GRADING =================

app.post("/api/extract-questions", upload.single("file"), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "Please upload a PDF, Word (.docx/.doc), or image file." });
      return;
    }

    const ext = path.extname(file.originalname || "").toLowerCase();
    const mime = (file.mimetype || "").toLowerCase();
    let extractedRawText = "";
    let useMultimodal = false;
    let multimodalMime = mime;

    if (ext === ".docx" || mime.includes("wordprocessingml")) {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ buffer: file.buffer });
      extractedRawText = (result.value || "").trim();
    } else if (ext === ".doc" || mime === "application/msword") {
      const WordExtractorModule = await import("word-extractor");
      const WordExtractor = (WordExtractorModule.default || WordExtractorModule) as new () => {
        extract: (buf: Buffer) => Promise<{ getBody: () => string }>;
      };
      const extractor = new WordExtractor();
      const doc = await extractor.extract(file.buffer);
      extractedRawText = (doc.getBody() || "").trim();
    } else if (ext === ".txt" || mime.startsWith("text/plain")) {
      extractedRawText = file.buffer.toString("utf8").trim();
    } else if (ext === ".rtf" || mime.includes("rtf")) {
      const rawRtf = file.buffer.toString("utf8");
      extractedRawText = rawRtf
        .replace(/\\par[d]?/g, "\n")
        .replace(/\\line/g, "\n")
        .replace(/\\tab/g, "\t")
        .replace(/\{\\\*?[^{}]*\}/g, " ")
        .replace(/\\[a-zA-Z]+-?\d* ?/g, "")
        .replace(/[{}]/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    } else if (ext === ".pdf" || mime === "application/pdf") {
      try {
        const { PDFParse } = await import("pdf-parse");
        const parser = new PDFParse({ data: file.buffer });
        const textResult = await parser.getText();
        extractedRawText = (textResult.text || "").trim();
        await parser.destroy();
      } catch {
        extractedRawText = "";
      }
      if (extractedRawText.length < 80) {
        useMultimodal = true;
        multimodalMime = "application/pdf";
      }
    } else if (
      [".png", ".jpg", ".jpeg", ".webp"].includes(ext) ||
      mime.startsWith("image/")
    ) {
      useMultimodal = true;
      multimodalMime = mime || (ext === ".png" ? "image/png" : "image/jpeg");
    } else {
      res.status(400).json({
        error: "Unsupported file format. Upload a PDF, Word (.docx/.doc), RTF, TXT, or image file.",
      });
      return;
    }

    const ai = getGeminiClient();

    const extractionPrompt = `You are an exam question extractor with OCR.
TASK:
1. Read the entire uploaded file. Use OCR if it is a scan/image.
2. Extract ONLY the questions that are explicitly written in the file. Do NOT invent questions. Do NOT rephrase. Copy word-for-word.
3. Return at most 30 questions (up to 30). If the file has fewer than 30, return all of them.
4. Ignore answers, memos, instructions, headers, footers, page numbers, and examples.
5. Keep multi-line questions together.
6. If any word is illegible, replace ONLY that word with [illegible].
7. If a question clearly includes multiple-choice options (e.g. A, B, C, D) written in the file, include them in the options array; otherwise return an empty options array and type "short_answer".`;

    const parts = useMultimodal
      ? [
          {
            inlineData: {
              mimeType: multimodalMime,
              data: file.buffer.toString("base64"),
            },
          },
          { text: extractionPrompt },
        ]
      : [
          {
            text: `${extractionPrompt}\n\nDOCUMENT TEXT:\n${extractedRawText}`,
          },
        ];

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: { parts },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  number: { type: Type.INTEGER },
                  text: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ["number", "text", "options"],
              },
            },
          },
          required: ["questions"],
        },
      },
    });

    const rawJson = (response.text ?? "{}").trim();
    const parsed = JSON.parse(rawJson) as {
      questions?: Array<{ number?: number; text?: string; options?: string[] }>;
    };

    const items = (parsed.questions || [])
      .filter((q) => typeof q.text === "string" && q.text.trim().length > 0)
      .slice(0, 30)
      .map((q, idx) => ({
        number: idx + 1,
        text: (q.text || "").trim(),
        options: Array.isArray(q.options)
          ? q.options.map((o) => String(o).trim()).filter(Boolean)
          : [],
      }));

    const formattedLines = items.map((q) => `Question ${q.number}: ${q.text}`);
    if (items.length < 30) {
      formattedLines.push(`NOTE: File only contained ${items.length} questions`);
    }
    formattedLines.push(
      "SELECT MARKING: Reply with [1] for 1 mark each, [2] for 2 marks each, or [Custom: X marks] to set your own"
    );

    res.json({
      questions: items,
      count: items.length,
      formattedText: formattedLines.join("\n"),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to extract questions.";
    res.status(500).json({ error: message });
  }
});

app.post("/api/grade-short-answer", async (req, res) => {
  try {
    const {
      questionText,
      studentAnswer,
      correctAnswer,
      markingRubric,
      expectedResponse,
      maxMarks,
    } = req.body as {
      questionText?: string;
      studentAnswer?: string;
      correctAnswer?: string;
      markingRubric?: string;
      expectedResponse?: string;
      maxMarks?: number;
    };

    if (!studentAnswer || !studentAnswer.trim()) {
      res.json({ marksAwarded: 0, isCorrect: false, feedback: "No response submitted." });
      return;
    }

    const total = Number(maxMarks) > 0 ? Number(maxMarks) : 1;
    const ai = getGeminiClient();

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: `Grade this Botswana driving theory short-answer response strictly using the provided marking key.
Question: ${questionText || ""}
Correct Answer Key: ${correctAnswer || ""}
Expected Response: ${expectedResponse || ""}
Marking Rubric: ${markingRubric || ""}
Maximum Marks: ${total}
Student Answer: ${studentAnswer}`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            marksAwarded: { type: Type.NUMBER },
            isCorrect: { type: Type.BOOLEAN },
            feedback: { type: Type.STRING },
          },
          required: ["marksAwarded", "isCorrect", "feedback"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim()) as {
      marksAwarded?: number;
      isCorrect?: boolean;
      feedback?: string;
    };
    const clamped = Math.max(0, Math.min(total, Number(parsed.marksAwarded) || 0));

    res.json({
      marksAwarded: clamped,
      isCorrect: Boolean(parsed.isCorrect ?? clamped >= total * 0.5),
      feedback: String(parsed.feedback || ""),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Grading service unavailable.";
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build artifacts not found.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
