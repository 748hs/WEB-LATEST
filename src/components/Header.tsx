import React from "react";
import { LogIn, LogOut, ShieldCheck, GraduationCap } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import type { UserProfile } from "../types";

interface HeaderProps {
  user: UserProfile | null;
  activePortal: "student" | "admin";
  onSwitchPortal: (portal: "student" | "admin") => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  isPhoneMode: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  activePortal,
  onSwitchPortal,
  onOpenLogin,
  onLogout,
  isPhoneMode,
}) => {
  return (
    <header className="sticky top-0 z-40 groar-glass-surface border-b">
      <div
        className={`mx-auto max-w-7xl px-3 sm:px-6 flex items-center justify-between gap-3 ${
          isPhoneMode ? "h-14" : "h-16"
        }`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <BrandLogo className={isPhoneMode ? "h-8 w-8 shrink-0" : "h-9 w-9 shrink-0"} />
          <span className="font-display font-bold tracking-tight text-slate-900 dark:text-[#e9f3fb] whitespace-nowrap truncate text-sm sm:text-lg">
            Maranatha Academy Driving Theory
          </span>
        </div>

        {!isPhoneMode && (
          <nav className="flex items-center gap-5 shrink-0">
            {user?.role === "admin" && (
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#091628] border border-slate-300 dark:border-[#2c394a]">
                <button
                  type="button"
                  onClick={() => onSwitchPortal("student")}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    activePortal === "student"
                      ? "bg-[#132741] text-[#e9f3fb] shadow-sm"
                      : "text-slate-600 dark:text-[#9cb4cb] hover:text-slate-900 dark:hover:text-[#e9f3fb]"
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  Student Portal
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchPortal("admin")}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    activePortal === "admin"
                      ? "bg-[#132741] text-[#e9f3fb] shadow-sm"
                      : "text-slate-600 dark:text-[#9cb4cb] hover:text-slate-900 dark:hover:text-[#e9f3fb]"
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#e2b000]" />
                  Admin Portal
                </button>
              </div>
            )}

            {user ? (
              <div className="flex items-center gap-3 shrink-0">
                <div className="hidden lg:flex flex-col items-end leading-tight">
                  <span className="text-xs font-semibold text-slate-900 dark:text-[#e9f3fb] max-w-[160px] truncate">
                    {user.displayName}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-[#9cb4cb] max-w-[180px] truncate">
                    {user.role === "admin"
                      ? "Administrator"
                      : user.email.replace(/@learners\.maranatha\.local$/i, "")}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] hover:bg-[#1a3457] border border-[#2c394a] transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Logout
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </button>
            )}
          </nav>
        )}

        {isPhoneMode && (
          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={onLogout}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#132741] text-[#e9f3fb] border border-[#2c394a] whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenLogin}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#25afd2] text-[#020d20] whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </button>
            )}
          </div>
        )}
      </div>

      {isPhoneMode && user?.role === "admin" && (
        <div className="border-t border-slate-200 dark:border-[#2c394a] px-3 py-1 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSwitchPortal("student")}
            className={`min-h-[36px] flex-1 flex items-center justify-center gap-1.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              activePortal === "student"
                ? "bg-[#132741] text-[#e9f3fb]"
                : "text-slate-600 dark:text-[#9cb4cb]"
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            Student Portal
          </button>
          <button
            type="button"
            onClick={() => onSwitchPortal("admin")}
            className={`min-h-[36px] flex-1 flex items-center justify-center gap-1.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              activePortal === "admin"
                ? "bg-[#132741] text-[#e9f3fb]"
                : "text-slate-600 dark:text-[#9cb4cb]"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#e2b000]" />
            Admin Portal
          </button>
        </div>
      )}
    </header>
  );
};
