import type { UserProfile } from "../types";

export const ONLINE_HEARTBEAT_STALE_MS = 150_000; // 2.5 minutes freshness window

function parseIsoMs(value?: string | null): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function isStudentOnline(
  student: Pick<UserProfile, "isOnline" | "lastSeenAt" | "lastLoginAt" | "blocked">,
  nowMs: number = Date.now()
): boolean {
  if (student.blocked || student.isOnline !== true) return false;
  const activityMs = parseIsoMs(student.lastSeenAt) ?? parseIsoMs(student.lastLoginAt);
  if (activityMs === null) return false;
  return nowMs - activityMs <= ONLINE_HEARTBEAT_STALE_MS;
}

export function formatLastSeenLabel(
  student: Pick<UserProfile, "isOnline" | "lastSeenAt" | "lastLoginAt" | "blocked">,
  nowMs: number = Date.now()
): string {
  if (isStudentOnline(student, nowMs)) {
    return "Active now";
  }

  const lastMs = parseIsoMs(student.lastSeenAt) ?? parseIsoMs(student.lastLoginAt);
  if (lastMs === null) {
    return "No login recorded yet";
  }

  const diffMs = Math.max(0, nowMs - lastMs);
  const diffMinutes = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMs / 3_600_000);

  if (diffMinutes < 1) {
    return "Last seen just now";
  }
  if (diffMinutes < 60) {
    return `Last seen ${diffMinutes} ${diffMinutes === 1 ? "minute" : "minutes"} ago`;
  }

  // Compare calendar days in local timezone so "yesterday" and week counts match human reading
  const nowDate = new Date(nowMs);
  const seenDate = new Date(lastMs);
  const startOfToday = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  ).getTime();
  const startOfSeenDay = new Date(
    seenDate.getFullYear(),
    seenDate.getMonth(),
    seenDate.getDate()
  ).getTime();
  const calendarDaysDiff = Math.round((startOfToday - startOfSeenDay) / 86_400_000);

  if (calendarDaysDiff === 0 || diffHours < 24) {
    const hrs = Math.max(1, diffHours);
    return `Last seen ${hrs} ${hrs === 1 ? "hour" : "hours"} ago`;
  }

  if (calendarDaysDiff === 1) {
    return "Last seen yesterday";
  }

  if (calendarDaysDiff < 7) {
    return `Last seen ${calendarDaysDiff} days ago`;
  }

  if (calendarDaysDiff < 42) {
    const weeks = Math.max(1, Math.floor(calendarDaysDiff / 7));
    return `Last seen ${weeks} ${weeks === 1 ? "week" : "weeks"} ago`;
  }

  return `Last seen ${seenDate.toLocaleDateString("en-BW", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
}

export function formatLastLoginDetails(
  student: Pick<UserProfile, "lastLoginAt" | "lastSeenAt">
): string {
  const loginMs = parseIsoMs(student.lastLoginAt) ?? parseIsoMs(student.lastSeenAt);
  if (loginMs === null) return "Not yet logged in";
  return new Date(loginMs).toLocaleString("en-BW", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getStudentActivitySummary(
  student: Pick<UserProfile, "isOnline" | "lastSeenAt" | "lastLoginAt" | "blocked">,
  nowMs: number = Date.now()
): {
  online: boolean;
  statusText: "Active now" | "Offline";
  lastSeenLabel: string;
  lastLoginLabel: string;
} {
  const online = isStudentOnline(student, nowMs);
  return {
    online,
    statusText: online ? "Active now" : "Offline",
    lastSeenLabel: formatLastSeenLabel(student, nowMs),
    lastLoginLabel: formatLastLoginDetails(student),
  };
}
