// Settings → Notifications (UI_SPEC §5.10): alert notifications, expiry-day reminders
// (P6-05) and tray mode (P5-03, P5-04). Android has no tray: its "Watch price alerts in the
// background" (the same `trayMode` setting) runs a foreground service instead (A3-01).
import { Checkbox, Skeleton } from "../../components";
import { isAndroid } from "../../lib/isAndroid";
import { useSettings, useUpdateSettings } from "../../lib/settings";
import { toAppError, type SettingsPatch } from "../../lib/types";

export const ALERTS_LABEL = "Show a desktop notification when an alert fires";
export const ALERTS_LABEL_ANDROID = "Show a notification when an alert fires";
export const EXPIRY_LABEL = "Remind me on expiry day about held options near or in the money";
export const EXPIRY_HINT =
  "From 9:00 New York time on the day a contract you hold expires, once a day, for contracts in the money or within 2% of it. Only while InvestPro is running and connected.";
export const TRAY_LABEL = "Keep running in the tray when the window is closed";
export const TRAY_HINT =
  "Prices for your alerts and your positions keep updating in the background so alerts still fire. Closing the window turns live trading off. Use the tray icon to show InvestPro again or quit.";

export const WATCH_LABEL = "Watch price alerts in the background";
export const WATCH_HINT =
  "Keeps InvestPro running while it's off screen, with a notification that stays until you stop it, so price alerts still fire. Only prices for your alerts are checked; P&L alerts and expiry reminders wait until you open the app. Closing InvestPro from your recent apps stops it. Uses more battery. Live trading turns off whenever you leave the app. Turning it on asks to allow notifications.";

export function NotificationSettings() {
  const settings = useSettings();
  const update = useUpdateSettings();

  if (!settings.data) {
    return settings.isError ? (
      <p role="alert" className="text-[13px] text-loss-text">
        {toAppError(settings.error).message}
      </p>
    ) : (
      <Skeleton w="100%" h={48} />
    );
  }
  const s = settings.data;
  const set = (patch: SettingsPatch) => update.mutate(patch);
  const android = isAndroid();

  return (
    <div className="flex flex-col gap-3">
      <Checkbox
        label={android ? ALERTS_LABEL_ANDROID : ALERTS_LABEL}
        checked={s.notificationsAlerts}
        disabled={update.isPending}
        onChange={(e) => set({ notificationsAlerts: e.target.checked })}
      />
      <div className="flex flex-col gap-1">
        <Checkbox
          label={EXPIRY_LABEL}
          checked={s.notificationsExpiry}
          disabled={update.isPending}
          aria-describedby="expiry-reminders-hint"
          onChange={(e) => set({ notificationsExpiry: e.target.checked })}
        />
        <p id="expiry-reminders-hint" className="pl-6 text-[12px] text-muted">
          {EXPIRY_HINT}
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <Checkbox
          label={android ? WATCH_LABEL : TRAY_LABEL}
          checked={s.trayMode}
          disabled={update.isPending}
          aria-describedby="tray-mode-hint"
          onChange={(e) => set({ trayMode: e.target.checked })}
        />
        <p id="tray-mode-hint" className="pl-6 text-[12px] text-muted">
          {android ? WATCH_HINT : TRAY_HINT}
        </p>
      </div>
      {update.isError && (
        <p role="alert" className="text-[13px] text-loss-text">
          {toAppError(update.error).message}
        </p>
      )}
    </div>
  );
}
