// Alerts (`/alerts`, UI_SPEC §5.6): table of rules (SYMBOL, CONDITION, STATUS, LAST FIRED)
// and the "New alert" form. Rules are checked in Rust on every quote / portfolio poll; a
// fire sends an OS notification (Rust), announces in the live region and highlights the
// row (`useAlertFired`, mounted in the Shell). Alerts only notify: they never trade.
import { useState } from "react";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Skeleton,
  type DataTableColumn,
} from "../../components";
import { cx } from "../../components/cx";
import { useAlertWatch } from "../../lib/alertWatch";
import { openNotificationSettings } from "../../lib/ipc";
import { isAndroid } from "../../lib/isAndroid";
import { toAppError, type AlertRule, type AlertWatchState } from "../../lib/types";
import { AlertForm } from "./AlertForm";
import { AlertActionError, AlertButtons, AlertStatusBadge, useAlertActions } from "./AlertControls";
import { alertName, conditionText, lastFiredText, repeatText, subjectText } from "./alertFormat";
import { useAlertHighlights, useAlerts } from "./queries";

export const NO_ALERTS_TEXT = "No alerts yet. Get notified when a price or P&L crosses a line.";
export const RUNS_WHILE_OPEN_TEXT =
  "Alerts are checked while InvestPro is running and its window is open. With tray mode off they pause while the window is minimized or hidden; turn on tray mode in Settings to keep them running in the background.";

/** Android (A3): where background watching stands, instead of the tray-mode note. */
export const WATCH_TEXT: Record<AlertWatchState, string> = {
  off: "Alerts are checked only while InvestPro is open. To get price alerts while it's in the background, turn on \u201cWatch price alerts in the background\u201d in Settings.",
  starting: "Starting to watch price alerts in the background\u2026",
  watching:
    "Price alerts are also checked while InvestPro is in the background. P&L alerts are checked only while it's open.",
  stopped:
    "Price alerts are not being watched in the background: Android stopped it. They're checked only while InvestPro is open.",
  no_notifications:
    "Price alerts are not being watched in the background: notifications are off for InvestPro, so an alert couldn't reach you.",
};

/**
 * When saved alerts are checked: the tray-mode note on the desktop, where background
 * watching stands on Android (A3). Also under "Your alerts" in the coach dock (A5-06).
 */
export function AlertRunsNote({ size }: { size: "text-[12px]" | "text-[13px]" }) {
  const watch = useAlertWatch();
  if (!isAndroid()) return <p className={cx(size, "text-muted")}>{RUNS_WHILE_OPEN_TEXT}</p>;
  const state: AlertWatchState = watch.data?.state ?? "off";
  const warn = state === "stopped" || state === "no_notifications";
  return (
    <p className={cx(size, warn ? "text-live" : "text-muted")} data-testid="alert-watch">
      {WATCH_TEXT[state]}
    </p>
  );
}

/** Android (A3-02): notifications refused or turned off for InvestPro. */
export const NOTIFICATIONS_OFF_TEXT =
  "Notifications are off for InvestPro. Alerts still show on this screen while the app is open, but can't reach you as notifications. Turn them on in Android settings.";
export const OPEN_NOTIFICATION_SETTINGS = "Open notification settings";

type FormState = { mode: "closed" } | { mode: "new" } | { mode: "edit"; rule: AlertRule };

export function AlertsPage() {
  const alerts = useAlerts();
  const fired = useAlertHighlights((s) => s.fired);
  const android = isAndroid();
  const watch = useAlertWatch();
  const watchState: AlertWatchState = watch.data?.state ?? "off";
  const notificationsOff =
    watch.data !== undefined &&
    (watch.data.notifications === "denied" || watchState === "no_notifications");
  const [settingsError, setSettingsError] = useState<string | null>(null);

  async function openSettings() {
    setSettingsError(null);
    try {
      await openNotificationSettings();
    } catch (e) {
      setSettingsError(toAppError(e).message);
    }
  }
  const [form, setForm] = useState<FormState>({ mode: "closed" });
  const actions = useAlertActions((rule) => {
    if (form.mode === "edit" && form.rule.id === rule.id) setForm({ mode: "closed" });
  });

  const columns: DataTableColumn<AlertRule>[] = [
    {
      key: "symbol",
      header: "Symbol",
      cell: (r) =>
        r.symbol ? (
          <span className="font-num font-semibold whitespace-pre text-text">{r.symbol}</span>
        ) : (
          <span className="font-semibold text-text">{subjectText(r)}</span>
        ),
    },
    {
      key: "condition",
      header: "Condition",
      cell: (r) => (
        <span>
          {conditionText(r)} <span className="text-muted">· {repeatText(r)}</span>
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => <AlertStatusBadge rule={r} />,
    },
    {
      key: "lastFired",
      header: "Last fired",
      cell: (r) => <span className="font-num tabular-nums">{lastFiredText(r)}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      headerHidden: true,
      cell: (r) => (
        <div className="flex justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Edit alert: ${alertName(r)}`}
            onClick={() => setForm({ mode: "edit", rule: r })}
          >
            Edit
          </Button>
          <AlertButtons rule={r} actions={actions} />
        </div>
      ),
    },
  ];

  const newButton = (
    <Button size="sm" onClick={() => setForm({ mode: "new" })} disabled={form.mode === "new"}>
      New alert
    </Button>
  );

  let body;
  if (alerts.isPending) {
    body = (
      <div className="flex flex-col gap-2 p-4" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} w="100%" h={36} />
        ))}
      </div>
    );
  } else if (alerts.isError) {
    body = <ErrorState error={toAppError(alerts.error)} onRetry={() => void alerts.refetch()} />;
  } else if (alerts.data.length === 0) {
    body = <EmptyState text={NO_ALERTS_TEXT} action={newButton} />;
  } else {
    body = (
      <DataTable
        caption="Alert rules"
        density="comfortable"
        columns={columns}
        rows={alerts.data}
        rowKey={(r) => r.id}
        rowClassName={(r) => (fired[r.id] !== undefined ? "bg-live-soft" : undefined)}
      />
    );
  }

  return (
    <section aria-labelledby="alerts-title" className="flex max-w-[1100px] flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <h1 id="alerts-title" className="text-[22px] font-bold text-text">
          Alerts
        </h1>
        {alerts.isSuccess && alerts.data.length > 0 && newButton}
      </div>
      <AlertRunsNote size="text-[13px]" />
      {android && notificationsOff && (
        <div className="flex flex-col items-start gap-2" data-testid="notifications-off">
          <p className="text-[13px] text-text">{NOTIFICATIONS_OFF_TEXT}</p>
          <Button onClick={() => void openSettings()}>{OPEN_NOTIFICATION_SETTINGS}</Button>
          {settingsError && (
            <p role="alert" className="text-[13px] text-loss-text">
              {settingsError}
            </p>
          )}
        </div>
      )}

      {form.mode !== "closed" && (
        <AlertForm
          key={form.mode === "edit" ? form.rule.id : "new"}
          editing={form.mode === "edit" ? form.rule : undefined}
          onDone={() => setForm({ mode: "closed" })}
        />
      )}

      <AlertActionError error={actions.error} />

      <Card flush>{body}</Card>
    </section>
  );
}
