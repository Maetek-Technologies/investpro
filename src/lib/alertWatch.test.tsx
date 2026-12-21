import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { alertWatchKey, useAlertWatchUpdates } from "./alertWatch";
import { createQueryClient } from "./queryClient";
import { settingsKey } from "./settings";
import type { AlertWatch, Settings } from "./types";

type Listener = (event: { payload: unknown }) => void;
const listeners = new Map<string, Listener>();
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn((event: string, cb: Listener) => {
    listeners.set(event, cb);
    return Promise.resolve(() => listeners.delete(event));
  }),
}));

function Probe() {
  useAlertWatchUpdates();
  return null;
}

const SETTINGS: Settings = {
  density: "compact",
  defaultOrderType: "LIMIT",
  defaultTif: "DAY",
  notificationsAlerts: true,
  notificationsExpiry: true,
  trayMode: true,
  omniDockWidth: 460,
  safetyTourSeen: true,
};

describe("useAlertWatchUpdates (A3-01)", () => {
  it("stores the state, and 'off' (Stop in the notification) unticks the setting", async () => {
    const client = createQueryClient();
    client.setQueryData(settingsKey, SETTINGS);
    render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(listeners.get("alert-watch-changed")).toBeDefined());
    const emit = (state: AlertWatch["state"]) =>
      act(() =>
        listeners.get("alert-watch-changed")?.({ payload: { state, notifications: "allowed" } }),
      );

    emit("stopped");
    expect(client.getQueryData(alertWatchKey)).toEqual({
      state: "stopped",
      notifications: "allowed",
    });
    expect(client.getQueryData<Settings>(settingsKey)?.trayMode).toBe(true);

    emit("off");
    expect(client.getQueryData(alertWatchKey)).toEqual({ state: "off", notifications: "allowed" });
    expect(client.getQueryData<Settings>(settingsKey)?.trayMode).toBe(false);
  });
});
