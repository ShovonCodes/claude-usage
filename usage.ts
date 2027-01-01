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

const TIME = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const DATE = new Intl.DateTimeFormat("en-US", { dateStyle: "short" });

const SHAPES = [
  { id: "five_hour", short: "5h", name: "5-hour" },
  { id: "seven_day", short: "7d", name: "7-day" },
];

export type Tone = "calm" | "hot" | "spent";

export type Forecast = { percent: number; runsOutIn?: string };

export type UsageWindow = {
  id: string;
  short: string;
  name: string;
  used?: number;
  forecast?: Forecast;
  resetsAtMs?: number;
  resetText?: string;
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

export function toneOf(percent: number): Tone {
  if (percent < 65) return "calm";
  if (percent < 85) return "hot";
  return "spent";
}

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

export function clockOf(ms: number, now: number): string {
  const time = TIME.format(ms);
  return DATE.format(ms) === DATE.format(now) ? time : `${WEEKDAY.format(ms)} ${time}`;
}

function forecastOf(used: number, window: PanelQuotaWindow, measuredAt: number, now: number): Forecast | undefined {
  if (window.resetsAtMs === undefined || !window.windowSeconds) return undefined;
  const lengthMs = window.windowSeconds * SECOND_MS;
  const elapsedMs = lengthMs - (window.resetsAtMs - measuredAt);
  if (elapsedMs < FORECAST_AFTER_MS) return undefined;
  const projected = Math.round((used * lengthMs) / elapsedMs);
  if (projected < 100) return { percent: projected };
  const runsOutAt = measuredAt + (elapsedMs * (100 - used)) / used;
  return { percent: 100, runsOutIn: countdownOf(runsOutAt - now) };
}

function readingOf(window: PanelQuotaWindow, measuredAt: number, now: number) {
  const resetSinceReading = window.resetsAtMs !== undefined && window.resetsAtMs <= now;
  if (window.percentRemaining === undefined || resetSinceReading) return { resetSinceReading };
  const used = 100 - window.percentRemaining;
  return { resetSinceReading, used: Math.round(used), forecast: forecastOf(used, window, measuredAt, now) };
}

function windowsOf(provider: PanelQuotaProvider, measuredAt: number, now: number): UsageWindow[] {
  return SHAPES.flatMap((shape) => {
    const window = provider.windows.find((each) => each.id === shape.id);
    if (!window) return [];
    const { resetsAtMs, resetText } = window;
    return [{ ...shape, resetsAtMs, resetText, ...readingOf(window, measuredAt, now) }];
  });
}

export function claudeAccountsOf(snapshot: PanelQuotaSnapshot, now: number): Account[] {
  if (!snapshot) return [];
  const claude = snapshot.providers.filter((provider) => provider.provider === "claude");
  return claude.map((provider, index) => {
    const measuredAt = provider.measuredAt ?? snapshot.fetchedAt;
    return {
      key: provider.accountLabel ?? String(index),
      heading: claude.length > 1 ? provider.accountLabel : undefined,
      status: provider.status,
      stale: provider.stale,
      measuredAt,
      detail: provider.detail,
      windows: windowsOf(provider, measuredAt, now),
    };
  });
}

function summaryPartOf({ short, used, forecast }: UsageWindow, stale: boolean): PanelSummaryPart {
  const now = used === undefined ? "–" : `${used}%`;
  const ahead = forecast ? (forecast.runsOutIn ?? `${forecast.percent}%`) : "–";
  const spent = [used, forecast?.percent].some((percent) => percent !== undefined && toneOf(percent) === "spent");
  return { text: `${short} ${now} >>> ${ahead}`, strong: spent && !stale };
}

export function summaryOf([account]: Account[]): PanelSummaryPart[] | null {
  if (!account?.windows.length) return null;
  return account.windows.map((window) => summaryPartOf(window, account.stale));
}
