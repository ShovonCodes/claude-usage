import type { PanelProps, PanelQuotaSnapshot } from "@infinitary/contracts";
import { Empty, MicroLabel } from "@infinitary/ui";
import { useEffect, useState } from "react";
import {
  type Account,
  type UsageWindow,
  ageOf,
  claudeAccountsOf,
  countdownOf,
  forecastWords,
  resetClockOf,
  summaryOf,
} from "./quota";
import styles from "./panel.css";

const MINUTE_MS = 60_000;

function useMinute(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(Date.now());
      timer = setTimeout(tick, MINUTE_MS - (Date.now() % MINUTE_MS) + 50);
    };
    timer = setTimeout(tick, MINUTE_MS - (Date.now() % MINUTE_MS) + 50);
    return () => clearTimeout(timer);
  }, []);
  return now;
}

function percent(value: number | undefined): string {
  return value === undefined ? "–" : `${value}%`;
}

function Reset({ window, now }: { window: UsageWindow; now: number }) {
  if (window.resetsAtMs === undefined) return window.resetText ? <span className="reset">{window.resetText}</span> : null;
  const clock = resetClockOf(window.resetsAtMs, now);
  if (window.resetSinceReading) return <span className="reset">Reset at {clock}</span>;
  return (
    <span className="reset" data-worth-saying={window.resetWorthSaying || undefined} title={`Resets ${clock}`}>
      <span aria-hidden>{"\u21bb "}</span>
      <span className="visually-hidden">Resets </span>
      {clock} · {countdownOf(window.resetsAtMs - now)}
    </span>
  );
}

function ForecastFigure({ window }: { window: UsageWindow }) {
  const forecast = window.forecast;
  const level = forecast?.kind === "percent" ? forecast.level : forecast?.kind === "spent-in" ? "red" : undefined;
  return (
    <span className="figure" data-level={level} data-strong={forecast?.kind === "spent-in" || undefined}>
      {forecastWords(forecast)}
    </span>
  );
}

function forecastCaption(window: UsageWindow): string {
  if (window.forecast?.kind === "spent-in") return "until used up";
  if (window.forecast?.kind === "too-early") return "too early to tell";
  return "by reset";
}

function describe(window: UsageWindow): string {
  if (window.used === undefined) return `${window.name}: not read`;
  const forecast = window.forecast;
  const ahead =
    forecast?.kind === "percent"
      ? `, on pace for ${forecast.percent}% used by reset`
      : forecast?.kind === "spent-in"
        ? `, on pace to be used up in ${forecast.countdown}`
        : "";
  return `${window.name}: ${window.used}% used, ${window.left}% left${ahead}`;
}

function Window({ window, now }: { window: UsageWindow; now: number }) {
  return (
    <li className="window" aria-label={describe(window)} title={describe(window)}>
      <div className="top">
        <MicroLabel>{window.name}</MicroLabel>
        <Reset window={window} now={now} />
      </div>
      <div className="numbers">
        <span className="figure" data-level={window.level} data-strong>
          {percent(window.used)}
        </span>
        <span className="arrow" aria-hidden>
          {">>>"}
        </span>
        <ForecastFigure window={window} />
        <span className="caption">used now</span>
        <span />
        <span className="caption">{forecastCaption(window)}</span>
      </div>
    </li>
  );
}

function Unread({ account }: { account: Account }) {
  if (account.status === "auth_required") return <Empty>Sign in again to read this account</Empty>;
  if (account.detail) return <Empty>{account.detail}</Empty>;
  return <Empty>Not read this time</Empty>;
}

function AccountUsage({ account, now }: { account: Account; now: number }) {
  return (
    <section className="account" data-stale={account.stale || undefined}>
      {account.heading && <MicroLabel>{account.heading}</MicroLabel>}
      {account.stale && <span className="age">{ageOf(account.measuredAt, now)}</span>}
      {account.windows.length ? (
        <ul className="windows">
          {account.windows.map((window) => (
            <Window key={window.id} window={window} now={now} />
          ))}
        </ul>
      ) : (
        <Unread account={account} />
      )}
    </section>
  );
}

export default function Panel({ reads, rail, theme }: PanelProps) {
  const now = useMinute();
  const [snapshot, setSnapshot] = useState<PanelQuotaSnapshot>(null);
  useEffect(() => reads.subscribe("quota.snapshot", setSnapshot), [reads]);
  const accounts = claudeAccountsOf(snapshot, now);
  const summary = JSON.stringify(summaryOf(accounts));

  useEffect(() => {
    rail?.summarize(JSON.parse(summary));
  }, [rail, summary]);

  return (
    <div className="claude-usage" data-theme={theme}>
      <style>{styles}</style>
      {accounts.length ? (
        accounts.map((account) => <AccountUsage key={account.key} account={account} now={now} />)
      ) : (
        <Empty>No Claude reading yet</Empty>
      )}
    </div>
  );
}
