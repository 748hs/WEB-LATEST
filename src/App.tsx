import React, { Component, useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { Loader2, LogIn, ShieldAlert, Car, CheckCircle2 } from "lucide-react";
import { auth } from "./firebase";
import {
  ensureUserProfile,
  recordUserLoginPresence,
  subscribeAllAttempts,
  subscribeAllSentReports,
  subscribeAnnouncements,
  subscribeCurrentUser,
  subscribeExams,
  subscribeStudentAttempts,
  subscribeStudentSentReports,
  updateUserPresence,
  updateUserProfile,
} from "./services/db";
import {
  fetchAdminBootstrap,
  fetchStudentBootstrap,
  serverLogoutStudent,
  updateServerStudentPresence,
  updateServerStudentProfile,
} from "./services/portalApi";
import type {
  Announcement,
  Exam,
  ExamAttempt,
  SentStudentReport,
  UserProfile,
} from "./types";
import { useDeviceMode } from "./hooks/useDeviceMode";
import { Header } from "./components/Header";
import { BrandLogo } from "./components/BrandLogo";
import { LoginModal } from "./components/LoginModal";
import { StudentDashboard } from "./components/StudentDashboard";
import { AdminDashboard } from "./components/AdminDashboard";
import { ExamRoom } from "./components/ExamRoom";
import { ExamReview } from "./components/ExamReview";

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || "Unexpected application error." };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 app-canvas-bg">
          <div className="max-w-md w-full p-6 rounded-2xl groar-card-surface space-y-3 text-center">
            <ShieldAlert className="w-8 h-8 text-red-400 mx-auto" />
            <h1 className="font-display text-lg font-bold">Something went wrong</h1>
            <p className="text-xs text-[#9cb4cb] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#25afd2] text-[#020d20]"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const deviceMode = useDeviceMode();
  const isPhoneMode = deviceMode === "phone";

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem("groar_theme") !== "light";
    } catch {
      return true;
    }
  });

  const [authReady, setAuthReady] = useState(false);
  const [hasFirebaseSession, setHasFirebaseSession] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [adminSession, setAdminSession] = useState<{ token: string; email: string } | null>(null);
  const [studentSession, setStudentSession] = useState<{ token: string; user: UserProfile } | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);

  const [activePortal, setActivePortal] = useState<"student" | "admin">("student");
  const [exams, setExams] = useState<Exam[]>([]);
  const [studentAttempts, setStudentAttempts] = useState<ExamAttempt[]>([]);
  const [allAttempts, setAllAttempts] = useState<ExamAttempt[]>([]);
  const [studentSentReports, setStudentSentReports] = useState<SentStudentReport[]>([]);
  const [allSentReports, setAllSentReports] = useState<SentStudentReport[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [serverStudents, setServerStudents] = useState<UserProfile[]>([]);

  const [activeExam, setActiveExam] = useState<Exam | null>(null);
  const [reviewAttempt, setReviewAttempt] = useState<ExamAttempt | null>(null);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add("dark");
      try {
        localStorage.setItem("groar_theme", "dark");
      } catch {
        // ignore storage failure
      }
    } else {
      document.documentElement.classList.remove("dark");
      try {
        localStorage.setItem("groar_theme", "light");
      } catch {
        // ignore storage failure
      }
    }
  }, [isDark]);

  useEffect(() => {
    let unsubUserDoc: (() => void) | undefined;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = undefined;
      }
      if (!fbUser) {
        setHasFirebaseSession(false);
        setUser(null);
        setAuthReady(true);
        return;
      }
      setHasFirebaseSession(true);
      setAdminSession(null);
      setStudentSession(null);
      try {
        const profile = await ensureUserProfile(fbUser);
        setUser(profile);
        setActivePortal(profile.role === "admin" ? "admin" : "student");
        if (profile.theme) {
          setIsDark(profile.theme !== "light");
        }
        void recordUserLoginPresence(fbUser.uid).catch(() => {});
        unsubUserDoc = subscribeCurrentUser(
          fbUser.uid,
          fbUser.email,
          (liveProfile) => {
            if (liveProfile) setUser(liveProfile);
          },
          console.error
        );
      } catch (err) {
        console.error(err);
      } finally {
        setAuthReady(true);
      }
    });
    return () => {
      unsub();
      if (unsubUserDoc) unsubUserDoc();
    };
  }, []);

  const effectiveUser: UserProfile | null = user
    ? adminSession
      ? { ...user, role: "admin" }
      : user
    : adminSession
    ? {
        uid: "admin_server_session",
        email: adminSession.email,
        displayName: "Academy Administrator",
        role: "admin",
        blocked: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
    : studentSession
    ? studentSession.user
    : null;

  const refreshServerData = async () => {
    if (user) return;
    if (adminSession?.token) {
      try {
        const data = await fetchAdminBootstrap(adminSession.token);
        setExams(data.exams);
        setAllAttempts(data.attempts);
        setAnnouncements(data.announcements);
        setServerStudents(data.students);
        setAllSentReports(Array.isArray(data.sentReports) ? data.sentReports : []);
      } catch (err) {
        console.error(err);
      }
      return;
    }
    if (studentSession?.token) {
      try {
        const data = await fetchStudentBootstrap(studentSession.token);
        setStudentSession((prev) =>
          prev ? { ...prev, user: data.user } : null
        );
        setExams(data.exams);
        setStudentAttempts(data.attempts);
        setAnnouncements(data.announcements);
        setStudentSentReports(Array.isArray(data.sentReports) ? data.sentReports : []);
      } catch (err) {
        if (err instanceof Error && err.message.toLowerCase().includes("suspended")) {
          setStudentSession((prev) =>
            prev ? { ...prev, user: { ...prev.user, blocked: true } } : null
          );
        } else {
          console.error(err);
        }
      }
    }
  };

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      if (adminSession?.token || studentSession?.token) {
        void refreshServerData();
        const timer = window.setInterval(() => {
          void refreshServerData();
        }, 5000);
        return () => window.clearInterval(timer);
      }
      setExams([]);
      setStudentAttempts([]);
      setAllAttempts([]);
      setStudentSentReports([]);
      setAllSentReports([]);
      setAnnouncements([]);
      setServerStudents([]);
      return;
    }

    const isAdminUser = effectiveUser?.role === "admin";
    const unsubExams = subscribeExams(isAdminUser, setExams, console.error);
    const unsubStudentAttempts = subscribeStudentAttempts(
      user.uid,
      setStudentAttempts,
      console.error
    );
    const unsubStudentReports = subscribeStudentSentReports(
      user.uid,
      setStudentSentReports,
      console.error
    );
    const unsubAnnouncements = subscribeAnnouncements(
      isAdminUser,
      setAnnouncements,
      console.error
    );
    const unsubAllAttempts = isAdminUser
      ? subscribeAllAttempts(setAllAttempts, console.error)
      : undefined;
    const unsubAllReports = isAdminUser
      ? subscribeAllSentReports(setAllSentReports, console.error)
      : undefined;

    return () => {
      unsubExams();
      unsubStudentAttempts();
      unsubStudentReports();
      unsubAnnouncements();
      if (unsubAllAttempts) unsubAllAttempts();
      if (unsubAllReports) unsubAllReports();
    };
  }, [authReady, user?.uid, effectiveUser?.role, adminSession?.token, studentSession?.token]);

  // Presence heartbeat & visibility/focus/activity/tab-close tracking for automatic Online/Offline status
  useEffect(() => {
    const firebaseUid = user?.uid || null;
    const srvStudentToken = !user ? studentSession?.token || null : null;
    if (!firebaseUid && !srvStudentToken) return;

    let lastPushAt = 0;

    const pushPresence = (online: boolean, keepalive = false) => {
      if (online) {
        lastPushAt = Date.now();
      }
      if (firebaseUid) {
        void updateUserPresence(firebaseUid, online).catch(() => {});
      } else if (srvStudentToken) {
        void updateServerStudentPresence(srvStudentToken, online, keepalive);
      }
    };

    // Push immediate active presence when session mounts
    if (document.visibilityState === "visible" && navigator.onLine !== false) {
      pushPresence(true);
    }

    const handleVisibility = () => {
      pushPresence(document.visibilityState === "visible" && navigator.onLine !== false);
    };

    const handleFocus = () => {
      if (navigator.onLine !== false) {
        pushPresence(true);
      }
    };

    const handleActivity = () => {
      if (
        document.visibilityState === "visible" &&
        navigator.onLine !== false &&
        Date.now() - lastPushAt >= 15_000
      ) {
        pushPresence(true);
      }
    };

    const handleOnline = () => {
      if (document.visibilityState === "visible") {
        pushPresence(true);
      }
    };

    const handleOffline = () => {
      pushPresence(false, true);
    };

    const handlePageHide = () => {
      pushPresence(false, true);
    };

    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine !== false) {
        pushPresence(true);
      }
    }, 20_000);

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("pointerdown", handleActivity, { passive: true });
    window.addEventListener("keydown", handleActivity, { passive: true });
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handlePageHide);

    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("pointerdown", handleActivity);
      window.removeEventListener("keydown", handleActivity);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
    };
  }, [user?.uid, studentSession?.token]);

  const handleToggleTheme = async (nextDark: boolean) => {
    setIsDark(nextDark);
    const themeVal = nextDark ? "dark" : "light";
    if (user) {
      try {
        await updateUserProfile(user.uid, { theme: themeVal });
      } catch {
        // ignore background preference sync error
      }
    } else if (studentSession?.token) {
      try {
        const updated = await updateServerStudentProfile(studentSession.token, {
          theme: themeVal,
        });
        setStudentSession((prev) => (prev ? { ...prev, user: updated } : null));
      } catch {
        // ignore background preference sync error
      }
    }
  };

  const handleLogout = async () => {
    if (user?.uid) {
      await updateUserPresence(user.uid, false).catch(() => {});
    }
    if (adminSession?.token) {
      try {
        await fetch("/api/admin/auth/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${adminSession.token}` },
        });
      } catch {
        // ignore network error on logout
      }
      setAdminSession(null);
    }
    if (studentSession?.token) {
      await serverLogoutStudent(studentSession.token);
      setStudentSession(null);
    }
    await signOut(auth);
    setUser(null);
    setExams([]);
    setStudentAttempts([]);
    setAllAttempts([]);
    setStudentSentReports([]);
    setAllSentReports([]);
    setAnnouncements([]);
    setServerStudents([]);
    setActiveExam(null);
    setReviewAttempt(null);
    setActivePortal("student");
  };

  return (
    <ErrorBoundary>
      <div
        data-device-mode={deviceMode}
        className="min-h-screen flex flex-col design-atmosphere app-canvas-bg"
      >
        <Header
          user={effectiveUser}
          activePortal={activePortal}
          onSwitchPortal={(portal) => {
            setActiveExam(null);
            setReviewAttempt(null);
            setActivePortal(portal);
          }}
          onOpenLogin={() => setLoginOpen(true)}
          onLogout={handleLogout}
          isPhoneMode={isPhoneMode}
        />

        <div className="flex-1">
          {!authReady ? (
            <div className="min-h-[70vh] flex items-center justify-center gap-2 text-sm text-[#25afd2]">
              <Loader2 className="w-5 h-5 animate-spin" />
              Loading portal...
            </div>
          ) : !effectiveUser ? (
            <main className="mx-auto max-w-5xl px-4 sm:px-6 py-12 sm:py-20">
              <div className="rounded-2xl groar-card-surface overflow-hidden">
                <div
                  className="h-1.5 w-full"
                  style={{
                    background:
                      "linear-gradient(90deg, #25afd2 0%, #6de18b 50%, #e2b000 100%)",
                  }}
                />
                <div className="p-8 sm:p-12 space-y-6">
                  <div className="flex items-center gap-4">
                    <BrandLogo className="w-14 h-14 shrink-0" />
                    <div>
                      <h1 className="font-display text-2xl sm:text-4xl font-bold text-slate-900 dark:text-[#e9f3fb] tracking-tight">
                        Welcome to Maranatha Academy Driving Theory!
                      </h1>
                    </div>
                  </div>

                  <p className="text-base text-slate-700 dark:text-[#c7d8e8] leading-relaxed max-w-3xl">
                    Preparing for your Botswana driving theory test doesn't have to be difficult. Maranatha Academy Driving Theory is designed specifically for learners in Botswana to help you study smarter, practice with confidence, and pass your learner's licence examination on your first attempt.
                  </p>

                  <div
                    className={`grid gap-4 pt-2 ${
                      isPhoneMode ? "grid-cols-1" : "grid-cols-3"
                    }`}
                  >
                    {[
                      "Botswana Road Signs & Rules Practice",
                      "Instant Automatic Marking & Answer Review",
                      "Private Score & Progress Tracking",
                    ].map((feature) => (
                      <div
                        key={feature}
                        className="p-4 rounded-xl bg-slate-100 dark:bg-[#091628] border border-slate-200 dark:border-[#2c394a] flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-[#e9f3fb]"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#6de18b] shrink-0" />
                        <span>{feature}</span>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setLoginOpen(true)}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] transition-colors"
                    >
                      <LogIn className="w-4 h-4" />
                      Sign In to Start Practice
                    </button>
                    <div className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-[#9cb4cb]">
                      <Car className="w-4 h-4 text-[#e2b000]" />
                      <span>Success on the road begins with knowledge, preparation, and practice.</span>
                    </div>
                  </div>
                </div>
              </div>
            </main>
          ) : effectiveUser.blocked ? (
            <main className="mx-auto max-w-md px-4 py-16">
              <div className="p-6 rounded-2xl groar-card-surface text-center space-y-3">
                <ShieldAlert className="w-8 h-8 text-red-400 mx-auto" />
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#e9f3fb]">
                  Account Suspended
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#9cb4cb]">
                  Your student access has been temporarily restricted by an administrator.
                </p>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a]"
                >
                  Logout
                </button>
              </div>
            </main>
          ) : activeExam ? (
            <ExamRoom
              exam={activeExam}
              user={effectiveUser}
              isPhoneMode={isPhoneMode}
              serverToken={!user ? studentSession?.token || null : null}
              onExit={() => setActiveExam(null)}
              onSubmitted={(attempt) => {
                setActiveExam(null);
                setReviewAttempt(attempt);
                if (!user && studentSession?.token) {
                  setStudentAttempts((prev) => [attempt, ...prev]);
                  void refreshServerData();
                }
              }}
            />
          ) : reviewAttempt ? (
            <ExamReview
              attempt={reviewAttempt}
              exam={exams.find((e) => e.id === reviewAttempt.examId) || null}
              isAdminView={activePortal === "admin" && effectiveUser.role === "admin"}
              onBack={() => setReviewAttempt(null)}
              onRetake={
                activePortal === "student"
                  ? (examId) => {
                      const target = exams.find((e) => e.id === examId && e.published);
                      if (target) {
                        setReviewAttempt(null);
                        setActiveExam(target);
                      }
                    }
                  : undefined
              }
            />
          ) : activePortal === "admin" && effectiveUser.role === "admin" ? (
            <AdminDashboard
              user={effectiveUser}
              exams={exams}
              attempts={allAttempts}
              announcements={announcements}
              sentReports={allSentReports}
              isPhoneMode={isPhoneMode}
              hasFirebaseSession={hasFirebaseSession}
              serverToken={!hasFirebaseSession ? adminSession?.token || null : null}
              initialStudents={!hasFirebaseSession ? serverStudents : undefined}
              onServerDataChanged={refreshServerData}
              onViewAttempt={(attempt) => setReviewAttempt(attempt)}
              onConnectFirebase={() => setLoginOpen(true)}
            />
          ) : (
            <StudentDashboard
              user={effectiveUser}
              exams={exams.filter((e) => e.published)}
              attempts={studentAttempts}
              announcements={announcements.filter((a) => a.published)}
              sentReports={studentSentReports}
              isDark={isDark}
              isPhoneMode={isPhoneMode}
              serverToken={!user ? studentSession?.token || null : null}
              onToggleTheme={handleToggleTheme}
              onStartExam={(exam) => setActiveExam(exam)}
              onViewAttempt={(attempt) => setReviewAttempt(attempt)}
              onProfileUpdated={(next) => {
                if (user) {
                  setUser(next);
                } else if (studentSession) {
                  setStudentSession((prev) => (prev ? { ...prev, user: next } : null));
                }
              }}
              onLogout={handleLogout}
            />
          )}
        </div>

        <footer className="mt-auto groar-glass-surface border-t py-4 px-4 sm:px-6">
          <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#9cb4cb]">
            <span>Maranatha Academy Driving Theory · Botswana</span>
            <span>Practice regularly. Drive safely.</span>
          </div>
        </footer>

        <LoginModal
          isOpen={loginOpen}
          onClose={() => setLoginOpen(false)}
          onAdminSessionLogin={(token, email) => {
            setStudentSession(null);
            setStudentAttempts([]);
            setStudentSentReports([]);
            setExams([]);
            setAllAttempts([]);
            setAllSentReports([]);
            setServerStudents([]);
            setActiveExam(null);
            setReviewAttempt(null);
            setAdminSession({ token, email });
            setActivePortal("admin");
          }}
          onStudentSessionLogin={(token, nextUser) => {
            setAdminSession(null);
            setAllAttempts([]);
            setAllSentReports([]);
            setServerStudents([]);
            setExams([]);
            setStudentAttempts([]);
            setStudentSentReports([]);
            setActiveExam(null);
            setReviewAttempt(null);
            setStudentSession({ token, user: nextUser });
            setActivePortal("student");
            setIsDark(nextUser.theme !== "light");
          }}
        />
      </div>
    </ErrorBoundary>
  );
}

export default App;
