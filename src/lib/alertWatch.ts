// Android (ANDROID_PLAN A3): whether price alerts are watched while InvestPro is off screen.
// Rust is the source of truth (`get_alert_watch`, `alert-watch-changed`); `off` always means
// the setting is off, so the cached setting follows it (e.g. "Stop" in the notification).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTauriEvent } from "./events";
import { getAlertWatch } from "./ipc";
import { isAndroid } from "./isAndroid";
import { settingsKey } from "./settings";
import type { Settings } from "./types";

export const alertWatchKey = ["alertWatch"] as const;

export function useAlertWatch() {
  return useQuery({
    queryKey: alertWatchKey,
    queryFn: getAlertWatch,
    enabled: isAndroid(),
    staleTime: Infinity,
  });
}

/** Mount once (in the Shell). */
export function useAlertWatchUpdates(): void {
  const queryClient = useQueryClient();
  useTauriEvent("alert-watch-changed", (payload) => {
    queryClient.setQueryData(alertWatchKey, payload);
    if (payload.state === "off") {
      queryClient.setQueryData<Settings>(settingsKey, (s) => s && { ...s, trayMode: false });
    }
  });
}
