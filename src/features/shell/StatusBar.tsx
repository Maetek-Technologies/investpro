import { Fragment, useState, type ReactNode } from "react";
import { LastUpdated } from "../../components";
import { useTauriEvent } from "../../lib/events";
import { daysUntil } from "../../lib/format";
import {
  STATUS_BAR_POLLERS,
  intervalFor,
  isDegraded,
  mergeHealth,
  type PollerHealthMap,
} from "./pollerStatus";
import { useSessionStore } from "./sessionStore";

/** Connection, pollers and key expiry: the status bar, or the phone's status button. */
export function useConnectionStatus() {
  const session = useSessionStore((s) => s.session);
  const buildInfo = useSessionStore((s) => s.buildInfo);

  const [health, setHealth] = useState<PollerHealthMap>({});
  const [marketOpen, setMarketOpen] = useState<boolean | null>(null);
  useTauriEvent("poller-health", (event) => setHealth((prev) => mergeHealth(prev, event)));
  useTauriEvent("market-status", (event) => setMarketOpen(event.isOpen));

  const isConnected = session?.state === "connected";
  const isExpired = session?.state === "expired";
  const host = isConnected ? session.host : (buildInfo?.host ?? "—");

  const expiryDays = isConnected && session.keyExpiresAt ? daysUntil(session.keyExpiresAt) : null;
  const expirySoon = expiryDays !== null && expiryDays <= 7;

  const degraded = isConnected && isDegraded(health);
  const dotClass = degraded
    ? "bg-live"
    : isConnected
      ? "bg-gain"
      : isExpired
        ? "bg-loss"
        : "bg-muted";
  const label = degraded
    ? "Connection degraded"
    : isConnected
      ? "Connected"
      : isExpired
        ? "Session expired"
        : "Disconnected";

  return { host, health, marketOpen, expiryDays, expirySoon, dotClass, label };
}

export type ConnectionStatus = ReturnType<typeof useConnectionStatus>;

function PollerStatus({
  status: { health, marketOpen },
  kind,
  label,
}: {
  status: ConnectionStatus;
  kind: (typeof STATUS_BAR_POLLERS)[number]["kind"];
  label: string;
}) {
  const h = health[kind];
  if (h?.state === "paused") return <span className="font-num tabular-nums">{label} paused</span>;
  if (h?.lastOkAt) {
    return <LastUpdated at={h.lastOkAt} intervalMs={intervalFor(kind, marketOpen)} label={label} />;
  }
  return <span className="font-num tabular-nums">{label} —</span>;
}

function Connection({ status }: { status: ConnectionStatus }) {
  return (
    <span className="flex items-center gap-1.5 text-text-2">
      <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-pill ${status.dotClass}`} />
      <span>{status.label}</span>
      <span aria-hidden="true" className="text-muted">
        ·
      </span>
      <span className="font-num tabular-nums text-muted">{status.host}</span>
    </span>
  );
}

function KeyExpiry({ status: { expiryDays, expirySoon } }: { status: ConnectionStatus }) {
  if (expiryDays === null) return null;
  return (
    <span className={expirySoon ? "font-medium text-live" : "text-muted"}>
      Key expires in {expiryDays} {expiryDays === 1 ? "day" : "days"}
    </span>
  );
}

/** The status bar's contents as separate lines, for the phone's status sheet. */
export function PollerStatuses({ status }: { status: ConnectionStatus }) {
  return (
    <>
      <Connection status={status} />
      {STATUS_BAR_POLLERS.map(({ kind, label }) => (
        <PollerStatus key={kind} status={status} kind={kind} label={label} />
      ))}
      <KeyExpiry status={status} />
    </>
  );
}

/** `notice`: optional right-side notice, e.g. "Update available" (P8-04, from the shell). */
export function StatusBar({ notice }: { notice?: ReactNode } = {}) {
  const status = useConnectionStatus();

  return (
    <footer className="flex h-7 shrink-0 items-center justify-between gap-4 border-t border-line bg-s1 px-3 text-[12px] text-muted">
      <div className="flex min-w-0 items-center gap-3">
        <Connection status={status} />
        {STATUS_BAR_POLLERS.map(({ kind, label }) => (
          <Fragment key={kind}>
            <span aria-hidden="true" className="text-line">
              |
            </span>
            <PollerStatus status={status} kind={kind} label={label} />
          </Fragment>
        ))}
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {notice}
        <KeyExpiry status={status} />
      </div>
    </footer>
  );
}
