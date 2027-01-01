import type { PanelProps, PanelQuotaSnapshot } from "@infinitary/contracts";
import { Empty, MicroLabel } from "@infinitary/ui";
import { useEffect, useState } from "react";
import { Dial } from "./dial";
import styles from "./panel.css";
import { type Account, type UsageWindow, claudeAccountsOf, clockOf, countdownOf, summaryOf } from "./usage";

const MINUTE_MS = 60_000;

function useMinute(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), MINUTE_MS - (now % MINUTE_MS) + 50);
    return () => clearTimeout(timer);
  }, [now]);
  return now;
}

function Outlook({ window }: { window: UsageWindow }) {
  if (window.used === undefined) return null;
  if (!window.forecast) return <span>No forecast</span>;
  const { runsOutIn } = window.forecast;
  if (!runsOutIn) return null;
  return (
    <span className="runs-out">
      {runsOutIn === "now" ? "Out now" : <>Out in <span className="time">{runsOutIn}</span></>}
    </span>
  );
}

function Reset({ window, now }: { window: UsageWindow; now: number }) {
  if (window.resetsAtMs === undefined) return <span>{window.resetText}</span>;
  if (window.resetSinceReading) return <span>Has reset</span>;
  return (
    <span title={`Resets ${clockOf(window.resetsAtMs, now)}`}>
      Resets in <span className="time">{countdownOf(window.resetsAtMs - now)}</span>
    </span>
  );
}

function usedWords({ name, used }: UsageWindow): string {
  return used === undefined ? `${name} now: not read` : `${name} now: ${used}% used`;
}

function forecastWords({ name, forecast, resetsAtMs }: UsageWindow, now: number): string {
  if (!forecast || resetsAtMs === undefined) return `${name} forecast: not known yet`;
  const reset = `the reset at ${clockOf(resetsAtMs, now)}`;
  if (!forecast.runsOutIn) return `${name} forecast: ${forecast.percent}% used by ${reset}`;
  if (forecast.runsOutIn === "now") return `${name} forecast: used up until ${reset}`;
  return `${name} forecast: used up in ${forecast.runsOutIn}, before ${reset}`;
}

function Window({ window, now }: { window: UsageWindow; now: number }) {
  const { used } = window;
  const ahead = window.forecast?.percent;
  return (
    <li className="window">
      <div className="top">
        <span className="name">{window.name}</span>
        <Outlook window={window} />
      </div>
      <Reset window={window} now={now} />
      <div className="dials">
        <Dial label="Used" percent={used} says={usedWords(window)} />
        <Dial label="Forecast" percent={ahead} says={forecastWords(window, now)} />
      </div>
    </li>
  );
}

function Unread({ account }: { account: Account }) {
  if (account.status === "auth_required") return <Empty>Sign in again to read this account</Empty>;
  return <Empty>{account.detail ?? "Not read this time"}</Empty>;
}

function AccountGauges({ account, now }: { account: Account; now: number }) {
  return (
    <section className="account">
      {account.heading && <MicroLabel>{account.heading}</MicroLabel>}
      {account.stale && <span className="age">As of {countdownOf(now - account.measuredAt)} ago</span>}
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

export default function Panel({ reads, rail }: PanelProps) {
  const now = useMinute();
  const [snapshot, setSnapshot] = useState<PanelQuotaSnapshot>(null);
  useEffect(() => reads.subscribe("quota.snapshot", setSnapshot), [reads]);
  const accounts = claudeAccountsOf(snapshot, now);
  const summary = JSON.stringify(summaryOf(accounts));

  useEffect(() => {
    if (snapshot) rail?.summarize(JSON.parse(summary));
  }, [rail, snapshot, summary]);

  return (
    <div className="claude-gauges">
      <style>{styles}</style>
      {accounts.length ? (
        accounts.map((account) => <AccountGauges key={account.key} account={account} now={now} />)
      ) : (
        <Empty>No Claude reading yet</Empty>
      )}
    </div>
  );
}
