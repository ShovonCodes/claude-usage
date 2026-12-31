import type {
  PanelQuotaProvider,
  PanelQuotaSnapshot,
  PanelQuotaWindow,
  PanelSummaryPart,
} from "@infinitary/contracts";

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const FORECAST_AFTER_MS = 10 * MINUTE_MS;
const FINAL_STRETCH_MS = HOUR_MS;

const TIME = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const DAY_KEY = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });

type Shape = { id: string; short: string; name: string; showResetAbove: number; hasFinalStretch: boolean };

const SHAPES: Shape[] = [
  { id: "five_hour", short: "5h", name: "5-hour", showResetAbove: 75, hasFinalStretch: true },
  { id: "seven_day", short: "7d", name: "7-day", showResetAbove: 50, hasFinalStretch: false },
];

export type Level = "green" | "yellow" | "orange" | "red";

export type Forecast =
  | { kind: "percent"; percent: number; level: Level }
  | { kind: "spent-in"; countdown: string }
  | { kind: "too-early" };

export type UsageWindow = {
  id: string;
  short: string;
  name: string;
  /** Absent when unread or when the window reset after the reading: show a dash, never 0. */
  used?: number;
  left?: number;
  level?: Level;
  forecast?: Forecast;
  resetsAtMs?: number;
  resetText?: string;
  /** Brightens the reset past a threshold or in the 5-hour window's last hour. */
  resetWorthSaying: boolean;
  resetSinceReading: boolean;
};

export type Account = {
  key: string;
  heading?: string;
  status: PanelQuotaProvider["status"];
  stale: boolean;
  measuredAt: number;
  detail?: string;
  windows: UsageWindow[];
};

export function levelOf(percent: number): Level {
  if (percent < 40) return "green";
  if (percent < 65) return "yellow";
  if (percent < 85) return "orange";
  return "red";
}

/** A countdown such as "3d4h", "1h58m", "47m" or "now". */
export function countdownOf(ms: number): string {
  const remaining = Math.max(0, ms);
  const days = Math.floor(remaining / DAY_MS);
  const hours = Math.floor((remaining % DAY_MS) / HOUR_MS);
  const minutes = Math.floor((remaining % HOUR_MS) / MINUTE_MS);
  if (days > 0) return hours > 0 ? `${days}d${hours}h` : `${days}d`;
  if (hours > 0) return minutes > 0 ? `${hours}h${minutes}m` : `${hours}h`;
  if (minutes > 0) return `${minutes}m`;
  return "now";
}

function forecastOf(usedRaw: number, window: PanelQuotaWindow, measuredAt: number, now: number): Forecast {
  if (window.resetsAtMs === undefined || !window.windowSeconds) return { kind: "too-early" };
  const lengthMs = window.windowSeconds * SECOND_MS;
  const elapsedMs = lengthMs - Math.max(0, window.resetsAtMs - measuredAt);
  if (elapsedMs < FORECAST_AFTER_MS) return { kind: "too-early" };
  const projected = Math.round((usedRaw * lengthMs) / elapsedMs);
  if (projected < 100) return { kind: "percent", percent: projected, level: levelOf(projected) };
  const spentAt = measuredAt + (elapsedMs * (100 - usedRaw)) / usedRaw;
  return { kind: "spent-in", countdown: countdownOf(spentAt - now) };
}

function usageWindowOf(shape: Shape, window: PanelQuotaWindow, measuredAt: number, now: number): UsageWindow {
  const resetSinceReading = window.resetsAtMs !== undefined && window.resetsAtMs <= now;
  const read = typeof window.percentRemaining === "number" && !resetSinceReading;
  const usedRaw = read ? 100 - (window.percentRemaining as number) : undefined;
  const used = usedRaw === undefined ? undefined : Math.round(usedRaw);
  const untilReset = window.resetsAtMs === undefined ? undefined : window.resetsAtMs - now;
  const inFinalStretch =
    shape.hasFinalStretch && untilReset !== undefined && untilReset >= MINUTE_MS && untilReset < FINAL_STRETCH_MS;
  return {
    id: shape.id,
    short: shape.short,
    name: shape.name,
    used,
    left: used === undefined ? undefined : 100 - used,
    level: used === undefined ? undefined : levelOf(used),
    forecast: usedRaw === undefined ? undefined : forecastOf(usedRaw, window, measuredAt, now),
    resetsAtMs: window.resetsAtMs,
    resetText: window.resetText,
    resetWorthSaying: inFinalStretch || (used !== undefined && used > shape.showResetAbove),
    resetSinceReading,
  };
}

function windowsOf(provider: PanelQuotaProvider, measuredAt: number, now: number): UsageWindow[] {
  return SHAPES.flatMap((shape) => {
    const window = provider.windows.find((each) => each.id === shape.id);
    return window ? [usageWindowOf(shape, window, measuredAt, now)] : [];
  });
}

export function claudeAccountsOf(snapshot: PanelQuotaSnapshot, now: number): Account[] {
  if (!snapshot) return [];
  const claude = snapshot.providers.filter((provider) => provider.provider === "claude");
  return claude.map((provider, index) => {
    const measuredAt = provider.measuredAt ?? snapshot.fetchedAt;
    return {
      key: provider.accountLabel ?? String(index),
      heading: claude.length > 1 && provider.accountLabel ? `${provider.label} · ${provider.accountLabel}` : undefined,
      status: provider.status,
      stale: provider.stale,
      measuredAt,
      detail: provider.detail,
      windows: windowsOf(provider, measuredAt, now),
    };
  });
}

function dayKeyOf(ms: number): string {
  return DAY_KEY.format(ms);
}

/** The reset in the viewer's own time zone: "8:50 PM", "Tomorrow 9:00 AM" or "Wed 10:00 AM". */
export function resetClockOf(resetsAtMs: number, now: number): string {
  const time = TIME.format(resetsAtMs);
  if (dayKeyOf(resetsAtMs) === dayKeyOf(now)) return time;
  if (dayKeyOf(resetsAtMs) === dayKeyOf(now + DAY_MS)) return `Tomorrow ${time}`;
  return `${WEEKDAY.format(resetsAtMs)} ${time}`;
}

export function ageOf(measuredAt: number, now: number): string {
  const age = countdownOf(now - measuredAt);
  return age === "now" ? "As of just now" : `As of ${age} ago`;
}

export function forecastWords(forecast: Forecast | undefined): string {
  if (forecast?.kind === "percent") return `${forecast.percent}%`;
  if (forecast?.kind === "spent-in") return forecast.countdown;
  return "–";
}

export function isRed(window: UsageWindow): boolean {
  const forecast = window.forecast;
  return window.level === "red" || forecast?.kind === "spent-in" || (forecast?.kind === "percent" && forecast.level === "red");
}

export function summaryOf(accounts: Account[]): PanelSummaryPart[] | null {
  const account = accounts[0];
  if (!account || !account.windows.length) return null;
  return account.windows.map((window) => ({
    text: `${window.short} ${window.used === undefined ? "–" : `${window.used}%`} >>> ${forecastWords(window.forecast)}`,
    strong: isRed(window) && !account.stale,
  }));
}
