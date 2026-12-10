import React, { useEffect, useState } from "react";
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import {
  X,
  Loader2,
  ShieldCheck,
  Car,
  Lock,
  Mail,
  UserPlus,
  CheckCircle2,
} from "lucide-react";
import { auth, googleProvider } from "../firebase";
import { BrandLogo } from "./BrandLogo";
import { ensureUserProfile, updateUserProfile } from "../services/db";
import { serverLoginStudent, serverRegisterStudent } from "../services/portalApi";
import type { UserProfile } from "../types";

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdminSessionLogin: (token: string, email: string) => void;
  onStudentSessionLogin: (token: string, user: UserProfile) => void;
}

type ModalMode = "signin" | "register" | "admin";

const SYNTHETIC_USERNAME_DOMAIN = "learners.maranatha.local";

function normalizeStudentIdentifier(raw: string): {
  rawTrimmed: string;
  accountEmail: string;
  isUsernameOnly: boolean;
  error?: string;
} {
  const rawTrimmed = raw.trim().toLowerCase();
  if (!rawTrimmed) {
    return {
      rawTrimmed: "",
      accountEmail: "",
      isUsernameOnly: false,
      error: "Please enter your email address or username.",
    };
  }
  if (rawTrimmed.includes("@")) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawTrimmed) || rawTrimmed.length > 200) {
      return {
        rawTrimmed,
        accountEmail: "",
        isUsernameOnly: false,
        error: "Please enter a valid email address.",
      };
    }
    return {
      rawTrimmed,
      accountEmail: rawTrimmed,
      isUsernameOnly: false,
    };
  }
  if (!/^[a-z0-9._-]{3,40}$/.test(rawTrimmed)) {
    return {
      rawTrimmed,
      accountEmail: "",
      isUsernameOnly: true,
      error: "Username must be 3–40 characters (letters, numbers, '.', '_', or '-').",
    };
  }
  return {
    rawTrimmed,
    accountEmail: `${rawTrimmed}@${SYNTHETIC_USERNAME_DOMAIN}`,
    isUsernameOnly: true,
  };
}

function mapFirebaseAuthError(err: unknown, fallback: string): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code || "")
      : "";

  switch (code) {
    case "auth/operation-not-allowed":
      return "Email/Password sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method → Email/Password).";
    case "auth/email-already-in-use":
      return "An account with this email or username is already registered. Please sign in with your password.";
    case "auth/invalid-email":
      return "Please enter a valid email address or username.";
    case "auth/weak-password":
      return "Password is too short. Use at least 6 characters.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Incorrect email/username or password, or account not registered yet. Register first if you are a new student.";
    case "auth/too-many-requests":
      return "Too many sign-in attempts. Wait a few minutes or try again shortly.";
    case "auth/popup-closed-by-user":
      return "Google sign-in popup was closed before completing sign-in.";
    default:
      return err instanceof Error ? err.message : fallback;
  }
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  onAdminSessionLogin,
  onStudentSessionLogin,
}) => {
  const [mode, setMode] = useState<ModalMode>("signin");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // Student / Account Email Sign-In & Registration state
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmStudentPassword, setConfirmStudentPassword] = useState("");

  // Admin Credential state
  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [adminModeLabel, setAdminModeLabel] = useState<"env" | "claimed" | "claim_required">("claim_required");
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [confirmAdminPassword, setConfirmAdminPassword] = useState("");

  const resetSensitiveFields = () => {
    setPassword("");
    setConfirmStudentPassword("");
    setAdminPassword("");
    setConfirmAdminPassword("");
    setError(null);
    setInfoMessage(null);
  };

  useEffect(() => {
    if (!isOpen) {
      resetSensitiveFields();
      return;
    }
    if (mode !== "admin") return;
    let active = true;
    setCheckingStatus(true);
    fetch("/api/admin/auth/status")
      .then((res) => res.json())
      .then(
        (data: {
          configured?: boolean;
          mode?: "env" | "claimed" | "claim_required";
        }) => {
          if (active) {
            setAdminConfigured(Boolean(data.configured));
            setAdminModeLabel(
              data.mode || (data.configured ? "claimed" : "claim_required")
            );
          }
        }
      )
      .catch(() => {
        if (active) {
          setAdminConfigured(false);
          setAdminModeLabel("claim_required");
        }
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, mode]);

  if (!isOpen) return null;

  const handleModeChange = (nextMode: ModalMode) => {
    setMode(nextMode);
    resetSensitiveFields();
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);
    setInfoMessage(null);
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
      await signInWithPopup(auth, googleProvider);
      resetSensitiveFields();
      onClose();
    } catch (err) {
      setError(mapFirebaseAuthError(err, "Failed to sign in with Google."));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const parsed = normalizeStudentIdentifier(email);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }

    setLoading(true);
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
      await signInWithEmailAndPassword(auth, parsed.accountEmail, password);
      resetSensitiveFields();
      onClose();
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code || "")
          : "";
      if (
        code === "auth/operation-not-allowed" ||
        code === "auth/invalid-credential" ||
        code === "auth/user-not-found"
      ) {
        try {
          const session = await serverLoginStudent({
            email: parsed.rawTrimmed,
            password,
          });
          onStudentSessionLogin(session.token, session.user);
          resetSensitiveFields();
          onClose();
          return;
        } catch (serverErr) {
          if (code === "auth/operation-not-allowed") {
            setError(
              serverErr instanceof Error
                ? serverErr.message
                : "Incorrect email/username or password."
            );
            return;
          }
        }
      }
      setError(mapFirebaseAuthError(err, "Unable to sign in."));
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    setError(null);
    setInfoMessage(null);
    const parsed = normalizeStudentIdentifier(email);
    if (parsed.error) {
      setError("Enter your registered email address above, then click Forgot password.");
      return;
    }
    if (parsed.isUsernameOnly) {
      setInfoMessage(
        "Password reset emails are only available for real email addresses. If you registered with a username, update your password in Settings once signed in."
      );
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, parsed.accountEmail);
      setInfoMessage(
        `If an account exists for ${parsed.accountEmail}, a password reset link has been sent to that inbox.`
      );
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code || "")
          : "";
      if (code === "auth/operation-not-allowed") {
        setInfoMessage(
          "Self-service email reset links require Firebase Email/Password sign-in, or you can update your password inside Settings once signed in."
        );
      } else {
        setError(mapFirebaseAuthError(err, "Unable to send password reset email."));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStudentRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }
    const parsed = normalizeStudentIdentifier(email);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    if (password.length < 6) {
      setError("Choose a password of at least 6 characters.");
      return;
    }
    if (password !== confirmStudentPassword) {
      setError("Password confirmation does not match.");
      return;
    }

    setLoading(true);
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
      const cred = await createUserWithEmailAndPassword(auth, parsed.accountEmail, password);
      await updateProfile(cred.user, { displayName: trimmedName.slice(0, 120) });
      await ensureUserProfile(cred.user).catch(() => {});
      await updateUserProfile(cred.user.uid, {
        displayName: trimmedName.slice(0, 120),
      }).catch(() => {});
      resetSensitiveFields();
      setFullName("");
      onClose();
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code || "")
          : "";
      if (code === "auth/operation-not-allowed") {
        try {
          const session = await serverRegisterStudent({
            fullName: trimmedName,
            email: parsed.rawTrimmed,
            password,
          });
          onStudentSessionLogin(session.token, session.user);
          resetSensitiveFields();
          setFullName("");
          onClose();
          return;
        } catch (serverErr) {
          setError(
            serverErr instanceof Error
              ? serverErr.message
              : "Unable to create account."
          );
          return;
        }
      }
      setError(mapFirebaseAuthError(err, "Unable to create account."));
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (!adminConfigured && adminPassword !== confirmAdminPassword) {
      setError("Passwords do not match.");
      return;
    }

    const rawIdentifier = adminEmail.trim();
    const candidateEmail = rawIdentifier.includes("@")
      ? rawIdentifier
      : `${rawIdentifier}@gmail.com`;

    setLoading(true);
    try {
      // First try direct Cloud Firebase Auth so admin data persists permanently across all devices
      try {
        if (auth.currentUser) {
          await signOut(auth);
        }
        await signInWithEmailAndPassword(auth, candidateEmail, adminPassword);
        resetSensitiveFields();
        onClose();
        return;
      } catch (fbErr) {
        const code =
          typeof fbErr === "object" && fbErr !== null && "code" in fbErr
            ? String((fbErr as { code?: unknown }).code || "")
            : "";
        if (
          code !== "auth/operation-not-allowed" &&
          code !== "auth/invalid-credential" &&
          code !== "auth/user-not-found" &&
          code !== "auth/invalid-email"
        ) {
          throw fbErr;
        }
      }

      const endpoint = adminConfigured
        ? "/api/admin/auth/login"
        : "/api/admin/auth/claim";

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: rawIdentifier,
          password: adminPassword,
        }),
      });

      const data = (await response.json()) as {
        token?: string;
        email?: string;
        error?: string;
        code?: string;
      };

      if (data.code === "claim_required") {
        setAdminConfigured(false);
        setAdminModeLabel("claim_required");
        setError(
          data.error ||
            "No admin password has been set yet. Confirm your password below to create and sign in."
        );
        return;
      }

      if (!response.ok || !data.token || !data.email) {
        throw new Error(data.error || "Admin sign in failed.");
      }

      onAdminSessionLogin(data.token, data.email);
      resetSensitiveFields();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to authenticate admin.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#020d20]/80 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
    >
      <div className="relative w-full max-w-md my-2 sm:my-4 max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-2xl groar-card-surface border border-slate-300 dark:border-[#2c394a] shadow-2xl">
        <div
          className="h-1 w-full"
          style={{
            background: "linear-gradient(90deg, #25afd2 0%, #6de18b 50%, #e2b000 100%)",
          }}
        />
        <div className="pointer-events-none absolute -top-20 -right-20 w-48 h-48 rounded-full bg-[#25afd2]/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-20 w-48 h-48 rounded-full bg-[#6de18b]/10 blur-3xl" />

        <div className="relative p-5 sm:p-8">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in modal"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center absolute top-3.5 right-3.5 rounded-lg text-slate-500 dark:text-[#9cb4cb] hover:bg-slate-200 dark:hover:bg-[#132741] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex flex-col items-center text-center mb-5">
            <BrandLogo className="w-12 h-12 mb-3" />
            <h2
              id="login-modal-title"
              className="font-display text-xl font-bold text-slate-900 dark:text-[#e9f3fb]"
            >
              Maranatha Academy Driving Theory
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-[#9cb4cb]">
              Register in seconds and sign in immediately with your email or username.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-200/80 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] mb-5">
            <button
              type="button"
              onClick={() => handleModeChange("signin")}
              className={`py-2 px-1 rounded-lg text-xs font-semibold transition-colors ${
                mode === "signin"
                  ? "bg-[#132741] text-[#e9f3fb]"
                  : "text-slate-600 dark:text-[#9cb4cb]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("register")}
              className={`py-2 px-1 rounded-lg text-xs font-semibold transition-colors ${
                mode === "register"
                  ? "bg-[#132741] text-[#e9f3fb]"
                  : "text-slate-600 dark:text-[#9cb4cb]"
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("admin")}
              className={`py-2 px-1 rounded-lg text-xs font-semibold transition-colors ${
                mode === "admin"
                  ? "bg-[#132741] text-[#e9f3fb]"
                  : "text-slate-600 dark:text-[#9cb4cb]"
              }`}
            >
              Admin
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-300 leading-relaxed">
              {error}
            </div>
          )}

          {infoMessage && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-[#6de18b] flex items-start gap-2 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          {mode === "signin" && (
            <div className="space-y-4">
              <form onSubmit={handleEmailSignIn} className="space-y-3" autoComplete="off">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                    Email Address or Username
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@example.com or username"
                    className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb]">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={handlePasswordReset}
                      disabled={loading}
                      className="text-[11px] font-medium text-[#25afd2] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-sm bg-[#25afd2] hover:bg-[#3cc0e1] text-[#020d20] transition-colors disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      <Mail className="w-4 h-4" />
                      Sign In
                    </>
                  )}
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-300 dark:border-[#2c394a]" />
                <span className="px-3 text-[11px] uppercase tracking-wider text-slate-500 dark:text-[#9cb4cb]">
                  Or
                </span>
                <div className="flex-grow border-t border-slate-300 dark:border-[#2c394a]" />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl font-semibold text-sm bg-[#132741] hover:bg-[#1a3457] text-[#e9f3fb] border border-[#2c394a] transition-colors disabled:opacity-60"
              >
                <Car className="w-4 h-4 text-[#6de18b]" />
                Continue with Google
              </button>

              <p className="text-center text-xs text-slate-500 dark:text-[#9cb4cb]">
                New student?{" "}
                <button
                  type="button"
                  onClick={() => handleModeChange("register")}
                  className="font-semibold text-[#25afd2] hover:underline"
                >
                  Create your account now
                </button>
              </p>
            </div>
          )}

          {mode === "register" && (
            <form onSubmit={handleStudentRegister} className="space-y-3" autoComplete="off">
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-[#6de18b] leading-relaxed">
                Instant activation — register with your email or username and start practicing immediately with no email verification or waiting.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                  Email Address or Username
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@example.com or kabo2026"
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                  Create Password (min 6 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create your password"
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                  Confirm Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmStudentPassword}
                  onChange={(e) => setConfirmStudentPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-sm bg-[#6de18b] hover:bg-[#82ea9d] text-[#020d20] transition-colors disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Creating &amp; Activating...
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    Create Account &amp; Start
                  </>
                )}
              </button>
            </form>
          )}

          {mode === "admin" && (
            checkingStatus ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#9cb4cb]">
                <Loader2 className="w-4 h-4 animate-spin" />
                Checking admin configuration...
              </div>
            ) : (
              <div className="space-y-4">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleLogin}
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl font-semibold text-sm bg-[#25afd2] hover:bg-[#3cc0e1] text-[#020d20] transition-colors disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Continue with Google (Cloud Sync)
                </button>
                <p className="text-[11px] text-center text-slate-500 dark:text-[#9cb4cb]">
                  Recommended: Sign in with <span className="font-mono">manyatseamogelang3@gmail.com</span> or <span className="font-mono">amogelangmanyatse283@gmail.com</span> so all exams, diagrams &amp; results sync permanently across every device.
                </p>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-slate-300 dark:border-[#2c394a]" />
                  <span className="px-3 text-[11px] uppercase tracking-wider text-slate-500 dark:text-[#9cb4cb]">
                    Or Password
                  </span>
                  <div className="flex-grow border-t border-slate-300 dark:border-[#2c394a]" />
                </div>

                <form onSubmit={handleAdminSubmit} className="space-y-3" autoComplete="off">
                  {!adminConfigured ? (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-[#e2b000] space-y-1 leading-relaxed">
                      <div className="font-semibold">Password Fallback (Session Only)</div>
                      <p>
                        Enter your admin username/email (such as <span className="font-mono">manyatseamogelang3</span>) and password below, or use Google Sign-In above for permanent cloud storage.
                      </p>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-[#132741]/60 border border-[#2c394a] text-xs text-[#9cb4cb] leading-relaxed">
                      {adminModeLabel === "env"
                        ? "Admin credentials are configured. Enter your admin email/username and password."
                        : "Enter your admin email/username and password, or use Google Cloud Sync above."}
                    </div>
                  )}

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                    Admin Email or Username
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="manyatseamogelang3 or manyatseamogelang3@gmail.com"
                    className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                    {adminConfigured ? "Admin Password" : "Create Admin Password (min 8 chars)"}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder={adminConfigured ? "Enter admin password" : "Choose your admin password"}
                    className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                  />
                </div>

                {!adminConfigured && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#9cb4cb] mb-1">
                      Confirm Admin Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmAdminPassword}
                      onChange={(e) => setConfirmAdminPassword(e.target.value)}
                      placeholder="Confirm admin password"
                      className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a] text-slate-900 dark:text-[#e9f3fb]"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-sm bg-[#e2b000] hover:bg-[#f0bf14] text-[#020d20] transition-colors disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Verifying...
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      {adminConfigured ? "Sign In as Admin" : "Set Password & Sign In"}
                    </>
                  )}
                </button>
              </form>
              </div>
            )
          )}

          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-[#2c394a] flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-[#9cb4cb]">
            <ShieldCheck className="w-4 h-4 text-[#6de18b] shrink-0" />
            <span>Each account is strictly private and verified</span>
          </div>
        </div>
      </div>
    </div>
  );
};
