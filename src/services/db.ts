import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
  type UpdateData,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { auth, db, storage } from "../firebase";
import type {
  Announcement,
  Exam,
  ExamAttempt,
  ExamQuestion,
  GradedQuestionResult,
  MarkingKeyAuditEntry,
  SentStudentReport,
  StudentReportRowItem,
  UserProfile,
} from "../types";

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const ADMIN_EMAILS = new Set([
  "amogelangmanyatse283@gmail.com",
  "manyatseamogelang3@gmail.com",
]);

function isBootstrapAdminEmail(email?: string | null): boolean {
  return Boolean(email && ADMIN_EMAILS.has(email.trim().toLowerCase()));
}

function toIsoString(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === "object" && value !== null && "toDate" in value && typeof (value as { toDate: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === "string") return value;
  return new Date().toISOString();
}

function toOptionalIsoString(value: unknown): string | undefined {
  if (!value) return undefined;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (
    typeof value === "object" &&
    value !== null &&
    "toDate" in value &&
    typeof (value as { toDate: () => Date }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === "string") return value;
  return undefined;
}

function mapUserProfileDoc(uidFallback: string, emailFallback: string, data: DocumentData): UserProfile {
  return {
    uid: String(data.uid || uidFallback),
    email: String(data.email || emailFallback || ""),
    displayName: String(data.displayName || "Student"),
    photoURL: String(data.photoURL || ""),
    phone: String(data.phone || ""),
    bio: String(data.bio || ""),
    targetLicenceClass: String(data.targetLicenceClass || "Class B (Light Motor Vehicle)"),
    role: data.role === "admin" ? "admin" : "student",
    blocked: Boolean(data.blocked),
    notificationsEnabled: data.notificationsEnabled ?? true,
    studyReminders: data.studyReminders ?? true,
    showExplanations: data.showExplanations ?? true,
    theme: data.theme === "light" ? "light" : "dark",
    isOnline: Boolean(data.isOnline),
    ...(toOptionalIsoString(data.lastLoginAt)
      ? { lastLoginAt: toOptionalIsoString(data.lastLoginAt) }
      : {}),
    ...(toOptionalIsoString(data.lastSeenAt)
      ? { lastSeenAt: toOptionalIsoString(data.lastSeenAt) }
      : {}),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

const CANONICAL_USER_KEYS = new Set([
  "uid",
  "email",
  "displayName",
  "photoURL",
  "phone",
  "bio",
  "targetLicenceClass",
  "role",
  "blocked",
  "notificationsEnabled",
  "studyReminders",
  "showExplanations",
  "theme",
  "isOnline",
  "lastLoginAt",
  "lastSeenAt",
  "createdAt",
  "updatedAt",
]);

function hasCanonicalUserShape(data: DocumentData, expectedUid: string): boolean {
  const keys = Object.keys(data);
  if (keys.some((k) => !CANONICAL_USER_KEYS.has(k))) return false;
  if (data.uid !== expectedUid) return false;
  if (typeof data.email !== "string" || data.email.length < 3 || data.email.length > 200) return false;
  if (typeof data.displayName !== "string" || data.displayName.length < 1 || data.displayName.length > 120) return false;
  if (data.role !== "student" && data.role !== "admin") return false;
  if (typeof data.blocked !== "boolean") return false;
  if (!(data.createdAt instanceof Timestamp) || !(data.updatedAt instanceof Timestamp)) return false;
  if ("photoURL" in data && (typeof data.photoURL !== "string" || data.photoURL.length > 1024)) return false;
  if ("phone" in data && (typeof data.phone !== "string" || data.phone.length > 40)) return false;
  if ("bio" in data && (typeof data.bio !== "string" || data.bio.length > 500)) return false;
  if ("targetLicenceClass" in data && (typeof data.targetLicenceClass !== "string" || data.targetLicenceClass.length > 80)) return false;
  if ("lastLoginAt" in data && !(data.lastLoginAt instanceof Timestamp)) return false;
  if ("lastSeenAt" in data && !(data.lastSeenAt instanceof Timestamp)) return false;
  return true;
}

export async function ensureUserProfile(firebaseUser: User): Promise<UserProfile> {
  const path = `users/${firebaseUser.uid}`;
  try {
    const ref = doc(db, "users", firebaseUser.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const mapped = mapUserProfileDoc(
        firebaseUser.uid,
        firebaseUser.email || "",
        data
      );
      const effectiveRole =
        firebaseUser.emailVerified && isBootstrapAdminEmail(firebaseUser.email)
          ? "admin"
          : mapped.role;

      if (!hasCanonicalUserShape(data, firebaseUser.uid)) {
        const cleanEmail = (mapped.email || firebaseUser.email || "")
          .trim()
          .toLowerCase()
          .slice(0, 200);
        const cleanDisplayName = (
          mapped.displayName ||
          firebaseUser.displayName ||
          cleanEmail.split("@")[0] ||
          "Learner"
        )
          .trim()
          .slice(0, 120);
        await setDoc(ref, {
          uid: firebaseUser.uid,
          email: cleanEmail,
          displayName: cleanDisplayName || "Learner",
          photoURL: (mapped.photoURL || firebaseUser.photoURL || "").slice(0, 1024),
          phone: (mapped.phone || "").slice(0, 40),
          bio: (mapped.bio || "").slice(0, 500),
          targetLicenceClass: (
            mapped.targetLicenceClass || "Class B (Light Motor Vehicle)"
          ).slice(0, 80),
          role: effectiveRole,
          blocked: Boolean(mapped.blocked),
          notificationsEnabled: mapped.notificationsEnabled ?? true,
          studyReminders: mapped.studyReminders ?? true,
          showExplanations: mapped.showExplanations ?? true,
          theme: mapped.theme === "light" ? "light" : "dark",
          isOnline: true,
          lastLoginAt: serverTimestamp(),
          lastSeenAt: serverTimestamp(),
          createdAt:
            data.createdAt instanceof Timestamp ? data.createdAt : serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      return {
        ...mapped,
        displayName: mapped.displayName || firebaseUser.displayName || "Student",
        photoURL: mapped.photoURL || firebaseUser.photoURL || "",
        role: effectiveRole,
      };
    }

    const normalizedEmail = (firebaseUser.email || auth.currentUser?.email || "")
      .trim()
      .toLowerCase()
      .slice(0, 200);
    const isBootstrapAdmin =
      Boolean(firebaseUser.emailVerified) && isBootstrapAdminEmail(normalizedEmail);
    const newProfilePayload = {
      uid: firebaseUser.uid,
      email: normalizedEmail,
      displayName: (firebaseUser.displayName || normalizedEmail.split("@")[0] || "Learner").slice(0, 120),
      photoURL: (firebaseUser.photoURL || "").slice(0, 1024),
      phone: "",
      bio: "",
      targetLicenceClass: "Class B (Light Motor Vehicle)",
      role: isBootstrapAdmin ? "admin" : "student",
      blocked: false,
      notificationsEnabled: true,
      studyReminders: true,
      showExplanations: true,
      theme: "dark" as const,
      isOnline: true,
      lastLoginAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfilePayload);
    const nowIso = new Date().toISOString();
    return {
      ...newProfilePayload,
      role: isBootstrapAdmin ? "admin" : "student",
      isOnline: true,
      lastLoginAt: nowIso,
      lastSeenAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeCurrentUser(
  uid: string,
  email: string | null | undefined,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, "users", uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data();
      const mapped = mapUserProfileDoc(uid, email || "", data);
      onData({
        ...mapped,
        role:
          auth.currentUser?.emailVerified && isBootstrapAdminEmail(email)
            ? "admin"
            : mapped.role,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | "displayName"
      | "photoURL"
      | "phone"
      | "bio"
      | "targetLicenceClass"
      | "notificationsEnabled"
      | "studyReminders"
      | "showExplanations"
      | "theme"
    >
  >
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, "users", uid);
    const cleanUpdates: UpdateData<DocumentData> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.displayName !== undefined) cleanUpdates.displayName = updates.displayName.trim().slice(0, 120) || "Learner";
    if (updates.photoURL !== undefined) cleanUpdates.photoURL = updates.photoURL.trim().slice(0, 1024);
    if (updates.phone !== undefined) cleanUpdates.phone = updates.phone.trim().slice(0, 40);
    if (updates.bio !== undefined) cleanUpdates.bio = updates.bio.trim().slice(0, 500);
    if (updates.targetLicenceClass !== undefined) cleanUpdates.targetLicenceClass = updates.targetLicenceClass.trim().slice(0, 80);
    if (updates.notificationsEnabled !== undefined) cleanUpdates.notificationsEnabled = Boolean(updates.notificationsEnabled);
    if (updates.studyReminders !== undefined) cleanUpdates.studyReminders = Boolean(updates.studyReminders);
    if (updates.showExplanations !== undefined) cleanUpdates.showExplanations = Boolean(updates.showExplanations);
    if (updates.theme !== undefined) cleanUpdates.theme = updates.theme === "light" ? "light" : "dark";
    await updateDoc(ref, cleanUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function writeUserPresenceWithFallback(
  uid: string,
  options: { isOnline: boolean; markLogin: boolean }
): Promise<void> {
  const path = `users/${uid}`;
  const userRef = doc(db, "users", uid);
  const patch: UpdateData<DocumentData> = {
    isOnline: Boolean(options.isOnline),
    lastSeenAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (options.markLogin) {
    patch.lastLoginAt = serverTimestamp();
  }

  try {
    await updateDoc(userRef, patch);
  } catch (updateErr) {
    try {
      const snap = await getDoc(userRef);
      const data = snap.exists() ? snap.data() : {};
      const mapped = mapUserProfileDoc(uid, auth.currentUser?.email || "", data);
      const rawEmail = (mapped.email || auth.currentUser?.email || "")
        .trim()
        .toLowerCase()
        .slice(0, 200);
      const cleanEmail =
        rawEmail.length >= 3 ? rawEmail : `${uid.slice(0, 40)}@student.local`;
      const cleanDisplayName =
        (mapped.displayName || auth.currentUser?.displayName || cleanEmail.split("@")[0] || "Learner")
          .trim()
          .slice(0, 120) || "Learner";

      await setDoc(userRef, {
        uid,
        email: cleanEmail,
        displayName: cleanDisplayName,
        photoURL: (mapped.photoURL || auth.currentUser?.photoURL || "").slice(0, 1024),
        phone: (mapped.phone || "").slice(0, 40),
        bio: (mapped.bio || "").slice(0, 500),
        targetLicenceClass: (
          mapped.targetLicenceClass || "Class B (Light Motor Vehicle)"
        ).slice(0, 80),
        role:
          auth.currentUser?.emailVerified && isBootstrapAdminEmail(cleanEmail)
            ? "admin"
            : mapped.role === "admin"
            ? "admin"
            : "student",
        blocked: Boolean(mapped.blocked),
        notificationsEnabled: mapped.notificationsEnabled ?? true,
        studyReminders: mapped.studyReminders ?? true,
        showExplanations: mapped.showExplanations ?? true,
        theme: mapped.theme === "light" ? "light" : "dark",
        isOnline: Boolean(options.isOnline),
        ...(options.markLogin
          ? { lastLoginAt: serverTimestamp() }
          : data.lastLoginAt instanceof Timestamp
          ? { lastLoginAt: data.lastLoginAt }
          : {}),
        lastSeenAt: serverTimestamp(),
        createdAt:
          data.createdAt instanceof Timestamp ? data.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      handleFirestoreError(updateErr, OperationType.UPDATE, path);
    }
  }
}

export async function recordUserLoginPresence(uid: string): Promise<void> {
  await writeUserPresenceWithFallback(uid, { isOnline: true, markLogin: true });
}

export async function updateUserPresence(uid: string, isOnline: boolean): Promise<void> {
  await writeUserPresenceWithFallback(uid, { isOnline, markLogin: false });
}

export function subscribeAllUsers(
  onData: (users: UserProfile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "users";
  const q = query(collection(db, "users"), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: UserProfile[] = snap.docs.map((d) =>
        mapUserProfileDoc(d.id, "", d.data())
      );
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function listAllUsers(): Promise<UserProfile[]> {
  const path = "users";
  try {
    const q = query(collection(db, "users"), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapUserProfileDoc(d.id, "", d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleUserBlocked(uid: string, blocked: boolean): Promise<void> {
  const path = `users/${uid}`;
  const userRef = doc(db, "users", uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      throw new Error("Student account record does not exist.");
    }
    const data = snap.data();
    if (hasCanonicalUserShape(data, uid)) {
      await updateDoc(userRef, {
        blocked: Boolean(blocked),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const mapped = mapUserProfileDoc(uid, "", data);
    const rawEmail = (mapped.email || "").trim().toLowerCase().slice(0, 200);
    const cleanEmail = rawEmail.length >= 3 ? rawEmail : `${uid.slice(0, 40)}@student.local`;
    const cleanDisplayName =
      (mapped.displayName || cleanEmail.split("@")[0] || "Learner").trim().slice(0, 120) ||
      "Learner";

    await setDoc(userRef, {
      uid,
      email: cleanEmail,
      displayName: cleanDisplayName,
      photoURL: (mapped.photoURL || "").slice(0, 1024),
      phone: (mapped.phone || "").slice(0, 40),
      bio: (mapped.bio || "").slice(0, 500),
      targetLicenceClass: (
        mapped.targetLicenceClass || "Class B (Light Motor Vehicle)"
      ).slice(0, 80),
      role: mapped.role === "admin" ? "admin" : "student",
      blocked: Boolean(blocked),
      notificationsEnabled: mapped.notificationsEnabled ?? true,
      studyReminders: mapped.studyReminders ?? true,
      showExplanations: mapped.showExplanations ?? true,
      theme: mapped.theme === "light" ? "light" : "dark",
      isOnline: Boolean(mapped.isOnline),
      ...(data.lastLoginAt instanceof Timestamp ? { lastLoginAt: data.lastLoginAt } : {}),
      ...(data.lastSeenAt instanceof Timestamp ? { lastSeenAt: data.lastSeenAt } : {}),
      createdAt: data.createdAt instanceof Timestamp ? data.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserRecord(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await deleteDoc(doc(db, "users", uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const FIRESTORE_DIAGRAM_PREFIX = "firestore-diagram://";
const MAX_DIAGRAM_DATA_URL_LENGTH = 440000;
const MAX_DIAGRAM_UPLOAD_BYTES = 15 * 1024 * 1024;
const diagramMemoryCache = new Map<string, string>();
const diagramInFlightRequests = new Map<string, Promise<string>>();

export function getCachedDiagramDataUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  if (!rawUrl.startsWith(FIRESTORE_DIAGRAM_PREFIX)) return rawUrl;
  return diagramMemoryCache.get(rawUrl) || null;
}

export function registerDiagramPreviewCache(refUrl: string, resolvedUrl: string): void {
  if (refUrl && resolvedUrl) {
    diagramMemoryCache.set(refUrl, resolvedUrl);
  }
}

function sanitizeDiagramUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, 2048);
  if (!trimmed) return undefined;
  if (
    /^firestore-diagram:\/\/[a-zA-Z0-9_-]{1,128}$/.test(trimmed) ||
    trimmed.startsWith("/api/diagrams/") ||
    /^https:\/\//i.test(trimmed)
  ) {
    return trimmed;
  }
  return undefined;
}

function inferDiagramMimeType(file: File): string {
  const explicit = (file.type || "").toLowerCase().trim();
  if (explicit) return explicit;
  const lower = (file.name || "").toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".bmp")) return "image/bmp";
  if (lower.endsWith(".avif")) return "image/avif";
  if (lower.endsWith(".ico")) return "image/x-icon";
  if (lower.endsWith(".tif") || lower.endsWith(".tiff")) return "image/tiff";
  if (lower.endsWith(".heic")) return "image/heic";
  if (lower.endsWith(".heif")) return "image/heif";
  return "";
}

function isSupportedDiagramFile(file: File, mimeType: string): boolean {
  if (mimeType === "application/pdf" || mimeType.startsWith("image/")) {
    return true;
  }
  const lower = (file.name || "").toLowerCase();
  return /\.(pdf|png|jpe?g|webp|gif|svg|bmp|avif|ico|tiff?|heic|heif)$/i.test(lower);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read selected file."));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read selected file."));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Unable to decode image file in this browser."));
    img.src = src;
  });
}

async function compressRasterOrRawDiagramToDataUrl(
  file: File,
  mimeType: string
): Promise<{ dataUrl: string; mimeType: string }> {
  const rawDataUrl = await readFileAsDataUrl(file);
  const directPattern =
    /^data:(image\/(jpeg|jpg|png|webp|gif|svg\+xml)|application\/pdf);base64,[a-zA-Z0-9+/=]+$/i;

  if (mimeType === "application/pdf" || mimeType === "image/svg+xml") {
    const normalizedDataUrl =
      mimeType === "image/svg+xml" && rawDataUrl.startsWith("data:image/svg+xml;") && !rawDataUrl.includes(";base64,")
        ? `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(await file.text())))}`
        : rawDataUrl;

    if (normalizedDataUrl.length <= MAX_DIAGRAM_DATA_URL_LENGTH && directPattern.test(normalizedDataUrl)) {
      return {
        dataUrl: normalizedDataUrl,
        mimeType,
      };
    }
    throw new Error(
      mimeType === "application/pdf"
        ? "This PDF exceeds Firestore's inline document limit (~320 KB). Enable Firebase Storage rules for larger PDFs or upload a smaller PDF."
        : "This SVG file exceeds Firestore's inline document limit (~320 KB). Please optimize it or enable Firebase Storage rules."
    );
  }

  if (directPattern.test(rawDataUrl) && rawDataUrl.length <= 260000) {
    return {
      dataUrl: rawDataUrl,
      mimeType: (mimeType || "image/png").slice(0, 80),
    };
  }

  const img = await loadImageElement(rawDataUrl);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Browser canvas unavailable for image compression.");
  }

  const attempts: Array<{ maxDim: number; mime: string; quality?: number }> = [
    { maxDim: 1080, mime: "image/webp", quality: 0.86 },
    { maxDim: 1080, mime: "image/jpeg", quality: 0.84 },
    { maxDim: 920, mime: "image/webp", quality: 0.72 },
    { maxDim: 920, mime: "image/jpeg", quality: 0.72 },
    { maxDim: 720, mime: "image/jpeg", quality: 0.6 },
  ];

  for (const step of attempts) {
    const scale = Math.min(1, step.maxDim / Math.max(img.width || 1, img.height || 1));
    canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
    canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
    if (step.mime === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const candidate =
      step.quality !== undefined
        ? canvas.toDataURL(step.mime, step.quality)
        : canvas.toDataURL(step.mime);
    if (candidate.length <= MAX_DIAGRAM_DATA_URL_LENGTH && directPattern.test(candidate)) {
      return {
        dataUrl: candidate,
        mimeType: step.mime,
      };
    }
  }

  throw new Error(
    "Selected diagram image is too large even after compression. Please use a smaller file."
  );
}

export async function uploadDiagramToFirestore(
  file: File,
  adminUid?: string
): Promise<{ url: string; filename: string }> {
  const uid = auth.currentUser?.uid || adminUid;
  if (!uid) {
    throw new Error("You must be signed in to upload diagrams to cloud storage.");
  }

  if (file.size <= 0) {
    throw new Error("The selected file is empty.");
  }
  if (file.size > MAX_DIAGRAM_UPLOAD_BYTES) {
    throw new Error("File is too large. Please select an image or PDF under 15 MB.");
  }

  const detectedMime = inferDiagramMimeType(file);
  if (!isSupportedDiagramFile(file, detectedMime)) {
    throw new Error(
      "Unsupported file format. Please choose an image (JPG, PNG, WEBP, GIF, SVG) or a PDF file."
    );
  }

  const mimeType = (detectedMime || "image/png").slice(0, 80);
  const diagramId = makeId("diag");
  const filename = (file.name || "diagram.png").trim().slice(0, 180) || "diagram.png";
  const safeStorageName = filename.replace(/[^\w.-]+/g, "_").slice(0, 100) || "diagram";
  const storagePath = `diagrams/${uid}/${diagramId}_${safeStorageName}`;
  const path = `diagrams/${diagramId}`;

  let downloadUrl: string | null = null;
  let storageErrorMessage: string | null = null;

  // Step 1: Attempt Firebase Storage upload with a fast timeout so admins never wait unnecessarily
  try {
    const storageRef = ref(storage, storagePath);
    const storageAttempt = (async () => {
      await uploadBytes(storageRef, file, {
        contentType: mimeType,
        customMetadata: {
          uploadedBy: uid,
          originalFilename: filename,
        },
      });
      return getDownloadURL(storageRef);
    })();
    const timeoutAttempt = new Promise<never>((_, reject) => {
      window.setTimeout(
        () => reject(new Error("Firebase Storage timeout; saving directly to Firestore.")),
        3200
      );
    });
    downloadUrl = await Promise.race([storageAttempt, timeoutAttempt]);
  } catch (storageError) {
    storageErrorMessage =
      storageError instanceof Error ? storageError.message : "Firebase Storage upload failed.";
    console.warn("Firebase Storage diagram upload failed, saving directly to Firestore:", storageErrorMessage);
  }

  // Step 2: Save diagram record in Firestore `diagrams` collection
  if (downloadUrl) {
    try {
      await setDoc(doc(db, "diagrams", diagramId), {
        downloadUrl,
        storagePath,
        filename,
        mimeType,
        sizeBytes: file.size,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
      diagramMemoryCache.set(downloadUrl, downloadUrl);
      return { url: downloadUrl, filename };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  // Step 3: Resilient fallback if Storage bucket rules/CORS are not yet active
  let fallbackData: { dataUrl: string; mimeType: string };
  try {
    fallbackData = await compressRasterOrRawDiagramToDataUrl(file, mimeType);
  } catch (prepErr) {
    const prepMsg = prepErr instanceof Error ? prepErr.message : String(prepErr);
    throw new Error(
      storageErrorMessage
        ? `Firebase Storage upload failed (${storageErrorMessage}). ${prepMsg}`
        : prepMsg
    );
  }

  try {
    await setDoc(doc(db, "diagrams", diagramId), {
      dataUrl: fallbackData.dataUrl,
      filename,
      mimeType: fallbackData.mimeType.slice(0, 80),
      sizeBytes: file.size,
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
    const refUrl = `${FIRESTORE_DIAGRAM_PREFIX}${diagramId}`;
    diagramMemoryCache.set(refUrl, fallbackData.dataUrl);
    return { url: refUrl, filename };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchDiagramDataUrl(diagramUrl: string): Promise<string> {
  if (!diagramUrl.startsWith(FIRESTORE_DIAGRAM_PREFIX)) {
    return diagramUrl;
  }

  const cached = diagramMemoryCache.get(diagramUrl);
  if (cached) return cached;

  const existingReq = diagramInFlightRequests.get(diagramUrl);
  if (existingReq) return existingReq;

  const diagramId = diagramUrl.slice(FIRESTORE_DIAGRAM_PREFIX.length);
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(diagramId)) {
    throw new Error("Invalid cloud diagram identifier.");
  }

  const path = `diagrams/${diagramId}`;
  const req = (async () => {
    try {
      const snap = await getDoc(doc(db, "diagrams", diagramId));
      if (!snap.exists()) {
        throw new Error("Diagram could not be found in cloud storage.");
      }
      const data = snap.data();
      const resolved =
        (typeof data.downloadUrl === "string" && data.downloadUrl) ||
        (typeof data.dataUrl === "string" && data.dataUrl) ||
        "";
      if (!resolved) {
        throw new Error("Cloud diagram record is empty.");
      }
      diagramMemoryCache.set(diagramUrl, resolved);
      return resolved;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    } finally {
      diagramInFlightRequests.delete(diagramUrl);
    }
  })();

  diagramInFlightRequests.set(diagramUrl, req);
  return req;
}

function sanitizeQuestionsForWrite(rawQuestions: ExamQuestion[]): ExamQuestion[] {
  return rawQuestions.slice(0, 50).map((q, idx) => {
    const cleanDiagramUrl = sanitizeDiagramUrl(q.diagramUrl);
    const cleanDiagramName =
      typeof q.diagramName === "string" && q.diagramName.trim()
        ? q.diagramName.trim().slice(0, 180)
        : undefined;
    const base: ExamQuestion = {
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
    };
    if (cleanDiagramUrl) base.diagramUrl = cleanDiagramUrl;
    if (cleanDiagramName) base.diagramName = cleanDiagramName;
    return base;
  });
}

function mapExamDoc(id: string, data: Record<string, unknown>): Exam {
  const rawQuestions = Array.isArray(data.questions) ? data.questions : [];
  const questions: ExamQuestion[] = rawQuestions.map((q, idx) => {
    const item = q as Record<string, unknown>;
    const diagramUrl = sanitizeDiagramUrl(item.diagramUrl);
    const diagramName =
      typeof item.diagramName === "string" && item.diagramName.trim()
        ? item.diagramName.trim().slice(0, 180)
        : undefined;
    return {
      id: String(item.id || `q_${idx + 1}`),
      number: Number(item.number) || idx + 1,
      text: String(item.text || ""),
      type: item.type === "short_answer" ? "short_answer" : "mcq",
      options: Array.isArray(item.options) ? item.options.map((o) => String(o)) : [],
      correctAnswer: String(item.correctAnswer || ""),
      markingRubric: String(item.markingRubric || ""),
      expectedResponse: String(item.expectedResponse || ""),
      marks: Number(item.marks) > 0 ? Number(item.marks) : 1,
      explanation: item.explanation ? String(item.explanation) : "",
      ...(diagramUrl ? { diagramUrl } : {}),
      ...(diagramName ? { diagramName } : {}),
    };
  });

  return {
    id,
    title: String(data.title || "Untitled Test"),
    description: String(data.description || ""),
    category: String(data.category || "Road Signs"),
    durationMinutes: Number(data.durationMinutes) || 30,
    passMarkPercent: Number(data.passMarkPercent) || 70,
    published: Boolean(data.published),
    questions,
    createdBy: String(data.createdBy || ""),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function subscribeExams(
  isAdminUser: boolean,
  onData: (exams: Exam[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "exams";
  const q = isAdminUser
    ? query(collection(db, "exams"), orderBy("updatedAt", "desc"), limit(50))
    : query(collection(db, "exams"), where("published", "==", true), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapExamDoc(d.id, d.data()));
      list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function createExam(
  input: Omit<Exam, "id" | "createdAt" | "updatedAt" | "createdBy">,
  adminUid: string
): Promise<string> {
  const examId = makeId("exam");
  const path = `exams/${examId}`;
  try {
    const questions = sanitizeQuestionsForWrite(input.questions);
    await setDoc(doc(db, "exams", examId), {
      title: input.title.trim().slice(0, 160),
      description: input.description.trim().slice(0, 1000),
      category: input.category.trim().slice(0, 80),
      durationMinutes: Math.max(1, Math.min(300, Number(input.durationMinutes) || 30)),
      passMarkPercent: Math.max(0, Math.min(100, Number(input.passMarkPercent) || 70)),
      published: Boolean(input.published),
      questions,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return examId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExam(
  examId: string,
  updates: Partial<
    Pick<
      Exam,
      "title" | "description" | "category" | "durationMinutes" | "passMarkPercent" | "published" | "questions"
    >
  >
): Promise<void> {
  const path = `exams/${examId}`;
  try {
    const payload: UpdateData<DocumentData> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.title !== undefined) payload.title = updates.title.trim().slice(0, 160);
    if (updates.description !== undefined) payload.description = updates.description.trim().slice(0, 1000);
    if (updates.category !== undefined) payload.category = updates.category.trim().slice(0, 80);
    if (updates.durationMinutes !== undefined) payload.durationMinutes = Math.max(1, Math.min(300, Number(updates.durationMinutes) || 30));
    if (updates.passMarkPercent !== undefined) payload.passMarkPercent = Math.max(0, Math.min(100, Number(updates.passMarkPercent) || 70));
    if (updates.published !== undefined) payload.published = Boolean(updates.published);
    if (updates.questions !== undefined) {
      payload.questions = sanitizeQuestionsForWrite(updates.questions);
    }
    await updateDoc(doc(db, "exams", examId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExam(examId: string): Promise<void> {
  const path = `exams/${examId}`;
  try {
    const existingSnap = await getDoc(doc(db, "exams", examId)).catch(() => null);
    await deleteDoc(doc(db, "exams", examId));
    if (existingSnap?.exists()) {
      const questions = Array.isArray(existingSnap.data().questions)
        ? existingSnap.data().questions
        : [];
      const diagramIds: string[] = [];
      for (const q of questions) {
        const url =
          q && typeof q === "object" && "diagramUrl" in q
            ? String((q as { diagramUrl?: unknown }).diagramUrl || "")
            : "";
        if (url.startsWith(FIRESTORE_DIAGRAM_PREFIX)) {
          const dId = url.slice(FIRESTORE_DIAGRAM_PREFIX.length);
          if (/^[a-zA-Z0-9_-]{1,128}$/.test(dId)) {
            diagramIds.push(dId);
          }
        }
      }
      if (diagramIds.length > 0) {
        await Promise.allSettled(
          diagramIds.map((dId) => deleteDoc(doc(db, "diagrams", dId)))
        );
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updatePublishedQuestionMarkingKey(params: {
  exam: Exam;
  questionId: string;
  correctAnswer: string;
  markingRubric: string;
  expectedResponse: string;
  explanation?: string;
  reason?: string;
  editorUid: string;
  editorEmail: string;
}): Promise<ExamQuestion[]> {
  const {
    exam,
    questionId,
    correctAnswer,
    markingRubric,
    expectedResponse,
    explanation,
    reason,
    editorUid,
    editorEmail,
  } = params;

  const target = exam.questions.find((q) => q.id === questionId);
  if (!target) {
    throw new Error("Question not found in this exam.");
  }

  const updatedQuestions = exam.questions.map((q) =>
    q.id === questionId
      ? {
          ...q,
          correctAnswer: correctAnswer.trim().slice(0, 1000),
          markingRubric: markingRubric.trim().slice(0, 2000),
          expectedResponse: expectedResponse.trim().slice(0, 2000),
          explanation: explanation !== undefined ? explanation.trim().slice(0, 2000) : q.explanation,
        }
      : q
  );

  const historyId = makeId("mkhist");
  const path = `exams/${exam.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "exams", exam.id), {
      questions: updatedQuestions,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, "exams", exam.id, "markingKeyHistory", historyId), {
      examId: exam.id,
      questionId: target.id,
      questionNumber: target.number,
      editedByUid: editorUid,
      editedByEmail: editorEmail.slice(0, 200),
      previousCorrectAnswer: (target.correctAnswer || "").slice(0, 1000),
      newCorrectAnswer: correctAnswer.trim().slice(0, 1000),
      previousMarkingRubric: (target.markingRubric || "").slice(0, 2000),
      newMarkingRubric: markingRubric.trim().slice(0, 2000),
      previousExpectedResponse: (target.expectedResponse || "").slice(0, 2000),
      newExpectedResponse: expectedResponse.trim().slice(0, 2000),
      reason: (reason || "Post-publish marking key update").trim().slice(0, 400),
      editedAt: serverTimestamp(),
    });
    await batch.commit();
    return updatedQuestions;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getMarkingKeyHistory(examId: string): Promise<MarkingKeyAuditEntry[]> {
  const path = `exams/${examId}/markingKeyHistory`;
  try {
    const q = query(
      collection(db, "exams", examId, "markingKeyHistory"),
      orderBy("editedAt", "desc"),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        examId: String(data.examId || examId),
        questionId: String(data.questionId || ""),
        questionNumber: Number(data.questionNumber) || 1,
        editedByUid: String(data.editedByUid || ""),
        editedByEmail: String(data.editedByEmail || ""),
        previousCorrectAnswer: String(data.previousCorrectAnswer || ""),
        newCorrectAnswer: String(data.newCorrectAnswer || ""),
        previousMarkingRubric: String(data.previousMarkingRubric || ""),
        newMarkingRubric: String(data.newMarkingRubric || ""),
        previousExpectedResponse: String(data.previousExpectedResponse || ""),
        newExpectedResponse: String(data.newExpectedResponse || ""),
        reason: data.reason ? String(data.reason) : "",
        editedAt: toIsoString(data.editedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitExamAttempt(params: {
  exam: Exam;
  user: UserProfile;
  answers: Record<string, string>;
  timeSpentSeconds: number;
}): Promise<ExamAttempt> {
  const { exam, user, answers, timeSpentSeconds } = params;

  // Always fetch the latest exam doc so any post-publish marking key updates apply immediately
  let latestExam = exam;
  try {
    const snap = await getDoc(doc(db, "exams", exam.id));
    if (snap.exists()) {
      latestExam = mapExamDoc(snap.id, snap.data());
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `exams/${exam.id}`);
  }

  const questionResults: GradedQuestionResult[] = [];
  let totalScore = 0;
  let totalMarks = 0;

  for (const q of latestExam.questions) {
    const studentAns = (answers[q.id] || "").trim();
    const maxMarks = Number(q.marks) > 0 ? Number(q.marks) : 1;
    totalMarks += maxMarks;

    if (q.type === "mcq") {
      const normalizedStudent = studentAns.toLowerCase();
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
          (opt) => opt.trim().toLowerCase() === normalizedStudent
        );
        if (stuIdx >= 0 && stuIdx < 26) {
          studentOptionLetter = String.fromCharCode(65 + stuIdx);
        }
      }

      const normalizedKey = resolvedCorrect.trim().toLowerCase();
      const isCorrect = Boolean(
        normalizedStudent &&
          (normalizedStudent === normalizedKey ||
            (rawKey && normalizedStudent === rawKey.toLowerCase()))
      );
      const marksAwarded = isCorrect ? maxMarks : 0;
      totalScore += marksAwarded;
      const resultItem: GradedQuestionResult = {
        questionId: q.id,
        questionNumber: q.number,
        questionText: q.text,
        questionType: q.type,
        studentAnswer: studentAns,
        correctAnswer: resolvedCorrect || rawKey,
        markingRubric: "",
        expectedResponse: q.expectedResponse || resolvedCorrect || rawKey,
        isCorrect,
        marksAwarded,
        maxMarks,
      };
      if (correctOptionLetter) resultItem.correctOptionLetter = correctOptionLetter;
      if (studentOptionLetter) resultItem.studentOptionLetter = studentOptionLetter;
      if (q.diagramUrl) resultItem.diagramUrl = q.diagramUrl;
      if (q.diagramName) resultItem.diagramName = q.diagramName;
      questionResults.push(resultItem);
    } else {
      let marksAwarded = 0;
      let isCorrect = false;
      let feedback = "";

      if (studentAns) {
        try {
          const resp = await fetch("/api/grade-short-answer", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              questionText: q.text,
              studentAnswer: studentAns,
              correctAnswer: q.correctAnswer,
              markingRubric: q.markingRubric,
              expectedResponse: q.expectedResponse,
              maxMarks,
            }),
          });
          if (resp.ok) {
            const data = (await resp.json()) as {
              marksAwarded?: number;
              isCorrect?: boolean;
              feedback?: string;
            };
            marksAwarded = Math.max(0, Math.min(maxMarks, Number(data.marksAwarded) || 0));
            isCorrect = Boolean(data.isCorrect ?? marksAwarded >= maxMarks * 0.5);
            feedback = data.feedback || "";
          } else {
            const normalizedStudent = studentAns.toLowerCase();
            const normalizedExpected = (q.expectedResponse || q.correctAnswer || "").trim().toLowerCase();
            isCorrect = Boolean(normalizedExpected && normalizedStudent.includes(normalizedExpected));
            marksAwarded = isCorrect ? maxMarks : 0;
          }
        } catch {
          const normalizedStudent = studentAns.toLowerCase();
          const normalizedExpected = (q.expectedResponse || q.correctAnswer || "").trim().toLowerCase();
          isCorrect = Boolean(normalizedExpected && normalizedStudent.includes(normalizedExpected));
          marksAwarded = isCorrect ? maxMarks : 0;
        }
      }

      totalScore += marksAwarded;
      const resultItem: GradedQuestionResult = {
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
      };
      if (feedback) resultItem.feedback = feedback;
      if (q.diagramUrl) resultItem.diagramUrl = q.diagramUrl;
      if (q.diagramName) resultItem.diagramName = q.diagramName;
      questionResults.push(resultItem);
    }
  }

  const percentage = totalMarks > 0 ? Math.round((totalScore / totalMarks) * 100) : 0;
  const passed = percentage >= (latestExam.passMarkPercent || 70);

  const attemptId = makeId("attempt");
  const path = `attempts/${attemptId}`;

  const cleanAnswers: Record<string, string> = {};
  for (const [k, v] of Object.entries(answers).slice(0, 50)) {
    cleanAnswers[k] = String(v).slice(0, 1000);
  }

  if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
    throw new Error("Active account mismatch. Please sign in with your own account before submitting.");
  }

  const verifiedEmail = (auth.currentUser.email || user.email).trim().toLowerCase().slice(0, 200);

  try {
    await setDoc(doc(db, "attempts", attemptId), {
      examId: latestExam.id,
      examTitle: latestExam.title.slice(0, 160),
      examCategory: latestExam.category.slice(0, 80),
      studentUid: auth.currentUser.uid,
      studentName: user.displayName.slice(0, 120),
      studentEmail: verifiedEmail,
      answers: cleanAnswers,
      questionResults: questionResults.slice(0, 50),
      score: totalScore,
      totalMarks,
      percentage,
      passed,
      timeSpentSeconds: Math.max(0, Math.round(timeSpentSeconds)),
      createdAt: serverTimestamp(),
    });

    return {
      id: attemptId,
      examId: latestExam.id,
      examTitle: latestExam.title,
      examCategory: latestExam.category,
      studentUid: user.uid,
      studentName: user.displayName,
      studentEmail: user.email,
      answers: cleanAnswers,
      questionResults,
      score: totalScore,
      totalMarks,
      percentage,
      passed,
      timeSpentSeconds: Math.max(0, Math.round(timeSpentSeconds)),
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function mapAttemptDoc(id: string, data: Record<string, unknown>): ExamAttempt {
  return {
    id,
    examId: String(data.examId || ""),
    examTitle: String(data.examTitle || ""),
    examCategory: String(data.examCategory || "General"),
    studentUid: String(data.studentUid || ""),
    studentName: String(data.studentName || ""),
    studentEmail: String(data.studentEmail || ""),
    answers: (data.answers as Record<string, string>) || {},
    questionResults: Array.isArray(data.questionResults)
      ? (data.questionResults as GradedQuestionResult[])
      : [],
    score: Number(data.score) || 0,
    totalMarks: Number(data.totalMarks) || 0,
    percentage: Number(data.percentage) || 0,
    passed: Boolean(data.passed),
    timeSpentSeconds: Number(data.timeSpentSeconds) || 0,
    createdAt: toIsoString(data.createdAt),
  };
}

export function subscribeStudentAttempts(
  uid: string,
  onData: (attempts: ExamAttempt[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "attempts";
  const q = query(
    collection(db, "attempts"),
    where("studentUid", "==", uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapAttemptDoc(d.id, d.data()));
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeAllAttempts(
  onData: (attempts: ExamAttempt[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "attempts";
  const q = query(collection(db, "attempts"), orderBy("createdAt", "desc"), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapAttemptDoc(d.id, d.data()));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function deleteAttempt(attemptId: string): Promise<void> {
  const path = `attempts/${attemptId}`;
  try {
    await deleteDoc(doc(db, "attempts", attemptId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeAnnouncements(
  isAdminUser: boolean,
  onData: (items: Announcement[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "announcements";
  const q = isAdminUser
    ? query(collection(db, "announcements"), limit(30))
    : query(collection(db, "announcements"), where("published", "==", true), limit(30));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ""),
          message: String(data.message || ""),
          category: String(data.category || "Notice"),
          published: Boolean(data.published),
          createdBy: String(data.createdBy || ""),
          createdAt: toIsoString(data.createdAt),
        };
      });
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function createAnnouncement(
  input: { title: string; message: string; category: string; published: boolean },
  adminUid: string
): Promise<void> {
  const id = makeId("ann");
  const path = `announcements/${id}`;
  try {
    await setDoc(doc(db, "announcements", id), {
      title: input.title.trim().slice(0, 160),
      message: input.message.trim().slice(0, 2000),
      category: input.category.trim().slice(0, 60),
      published: Boolean(input.published),
      createdBy: adminUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAnnouncement(id: string): Promise<void> {
  const path = `announcements/${id}`;
  try {
    await deleteDoc(doc(db, "announcements", id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedSampleDrivingExams(adminUid: string): Promise<number> {
  const samples: Array<Omit<Exam, "id" | "createdAt" | "updatedAt" | "createdBy">> = [
    {
      title: "Botswana Road Signs & Markings Test 1",
      description:
        "Regulatory, warning, and informational signs prescribed under the Botswana Road Traffic Act.",
      category: "Road Signs",
      durationMinutes: 25,
      passMarkPercent: 75,
      published: true,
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
          correctAnswer: "Come to a complete standstill before the stop line and yield to crossing traffic",
          markingRubric: "Full 1 mark for selecting complete standstill before the stop line.",
          expectedResponse: "Come to a complete standstill before the stop line and yield to crossing traffic",
          marks: 1,
          explanation: "A STOP sign legally requires all wheels to come to a complete halt behind the white stop line.",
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
          explanation: "Continuous solid barrier lines prohibit crossing or overtaking due to limited sight distance.",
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
          explanation: "SADC warning signs used in Botswana are equilateral triangles with red borders.",
        },
        {
          id: "q_4",
          number: 4,
          text: "Explain what a driver should do when approaching a flashing amber traffic light at an intersection.",
          type: "short_answer",
          options: [],
          correctAnswer: "Proceed with caution and yield to pedestrians or vehicles with right of way",
          markingRubric: "Award 1 mark for slowing/caution and 1 mark for yielding to pedestrians or cross-traffic.",
          expectedResponse: "Slow down, proceed with caution, and yield to pedestrians and cross-traffic.",
          marks: 2,
          explanation: "A flashing amber signal warns drivers to exercise extra caution and yield where necessary.",
        },
      ],
    },
    {
      title: "Botswana Traffic Rules & Speed Limits",
      description:
        "Statutory speed limits, right-of-way rules, roundabouts, and alcohol limits under Botswana road law.",
      category: "Traffic Rules",
      durationMinutes: 30,
      passMarkPercent: 75,
      published: true,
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
          explanation: "The statutory default urban speed limit in Botswana is 60 km/h unless signs indicate otherwise.",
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
          explanation: "In Botswana (keep-left driving), traffic already inside the roundabout approaching from your right has priority.",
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
      title: "Defensive Driving & Learner Readiness Mock",
      description:
        "Following distances, night driving, emergency braking, and livestock hazard awareness on Botswana roads.",
      category: "Mock Examination",
      durationMinutes: 35,
      passMarkPercent: 70,
      published: true,
      questions: [
        {
          id: "q_1",
          number: 1,
          text: "What minimum following distance rule is recommended in dry daylight conditions?",
          type: "mcq",
          options: ["1-second rule", "2-second rule", "Half-second rule", "5-metre fixed gap"],
          correctAnswer: "2-second rule",
          markingRubric: "1 mark for 2-second rule.",
          expectedResponse: "2-second rule",
          marks: 1,
          explanation: "Maintain at least a 2-second time gap in good conditions, and double it in rain or poor visibility.",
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
          correctAnswer: "At least 150–200 metres before meeting the oncoming vehicle to avoid dazzling the driver",
          markingRubric: "1 mark for dipping headlights before dazzling oncoming traffic.",
          expectedResponse: "At least 150–200 metres before meeting the oncoming vehicle to avoid dazzling the driver",
          marks: 1,
          explanation: "Dipping headlights early prevents blinding oncoming drivers and preserves mutual road safety.",
        },
      ],
    },
  ];

  for (const sample of samples) {
    await createExam(sample, adminUid);
  }
  return samples.length;
}

function mapSentReportDoc(id: string, data: Record<string, unknown>): SentStudentReport {
  const rawRows = Array.isArray(data.rows) ? data.rows : [];
  const rows: StudentReportRowItem[] = rawRows.map((item, idx) => {
    const r = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    return {
      sequenceLabel: String(r.sequenceLabel || `Test ${idx + 1}`),
      examTitle: String(r.examTitle || `Test ${idx + 1}`),
      category: String(r.category || "Driving Theory"),
      dateLabel: String(r.dateLabel || ""),
      score: Number(r.score) || 0,
      totalMarks: Number(r.totalMarks) || 0,
      percentage: Number(r.percentage) || 0,
      passed: Boolean(r.passed),
    };
  });

  return {
    id,
    studentUid: String(data.studentUid || ""),
    studentName: String(data.studentName || ""),
    studentEmail: String(data.studentEmail || ""),
    title: String(data.title || "Performance Report"),
    ...(typeof data.note === "string" && data.note.trim() ? { note: data.note.trim() } : {}),
    totalObtained: Number(data.totalObtained) || 0,
    totalPossible: Number(data.totalPossible) || 0,
    overallPercentage: Number(data.overallPercentage) || 0,
    passedCount: Number(data.passedCount) || 0,
    testsCount: Number(data.testsCount) || rows.length,
    rows,
    sentByUid: String(data.sentByUid || ""),
    sentByName: String(data.sentByName || "Instructor"),
    createdAt: toIsoString(data.createdAt),
  };
}

export async function sendStudentReportToStudent(params: {
  student: UserProfile;
  rows: StudentReportRowItem[];
  totalObtained: number;
  totalPossible: number;
  overallPercentage: number;
  passedCount: number;
  adminUid: string;
  adminName: string;
  note?: string;
}): Promise<string> {
  const reportId = makeId("rep");
  const path = `studentReports/${reportId}`;
  const cleanNote = (params.note || "").trim().slice(0, 1000);
  const cleanRows = params.rows.slice(0, 100).map((r, idx) => ({
    sequenceLabel: String(r.sequenceLabel || `Test ${idx + 1}`).slice(0, 40),
    examTitle: String(r.examTitle || `Test ${idx + 1}`).slice(0, 160),
    category: String(r.category || "Driving Theory").slice(0, 80),
    dateLabel: String(r.dateLabel || "").slice(0, 40),
    score: Math.max(0, Number(r.score) || 0),
    totalMarks: Math.max(0, Number(r.totalMarks) || 0),
    percentage: Math.max(0, Math.min(100, Number(r.percentage) || 0)),
    passed: Boolean(r.passed),
  }));

  try {
    await setDoc(doc(db, "studentReports", reportId), {
      studentUid: params.student.uid,
      studentName: (params.student.displayName || "Student").slice(0, 120),
      studentEmail: (params.student.email || `${params.student.uid}@student.local`).slice(0, 200),
      title: `Performance Report - ${(params.student.displayName || "Student").slice(0, 120)}`.slice(0, 160),
      ...(cleanNote ? { note: cleanNote } : {}),
      totalObtained: Math.max(0, Number(params.totalObtained) || 0),
      totalPossible: Math.max(0, Number(params.totalPossible) || 0),
      overallPercentage: Math.max(0, Math.min(100, Number(params.overallPercentage) || 0)),
      passedCount: Math.max(0, Number(params.passedCount) || 0),
      testsCount: cleanRows.length,
      rows: cleanRows,
      sentByUid: params.adminUid,
      sentByName: (params.adminName || "Academy Admin").slice(0, 120),
      createdAt: serverTimestamp(),
    });
    return reportId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeStudentSentReports(
  uid: string,
  onData: (reports: SentStudentReport[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "studentReports";
  const q = query(
    collection(db, "studentReports"),
    where("studentUid", "==", uid),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapSentReportDoc(d.id, d.data()));
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeAllSentReports(
  onData: (reports: SentStudentReport[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "studentReports";
  const q = query(collection(db, "studentReports"), orderBy("createdAt", "desc"), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapSentReportDoc(d.id, d.data()));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

