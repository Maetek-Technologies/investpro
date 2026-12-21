import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAlertWatchUpdates } from "../../lib/alertWatch";
import { useAnnounceStore } from "../../lib/announce";
import * as ipc from "../../lib/ipc";
import { createQueryClient } from "../../lib/queryClient";
import type { AlertRule, AppError } from "../../lib/types";
import { useSessionStore } from "../shell/sessionStore";
import { AAPL_ID, TSLA_CALL_OSI, instrument } from "../watchlists/testData";
import { NO_QUOTES_TEXT } from "./AlertControls";
import {
  NO_ALERTS_TEXT,
  NOTIFICATIONS_OFF_TEXT,
  OPEN_NOTIFICATION_SETTINGS,
  RUNS_WHILE_OPEN_TEXT,
  WATCH_TEXT,
  AlertsPage,
} from "./AlertsPage";
import { useAlertFired, useAlertHighlights } from "./queries";
import { MSG } from "./schema";
import { unnamedControls } from "../../test/a11y";

type Listener = (event: { payload: unknown }) => void;
const listeners = new Map<string, Listener>();

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn((event: string, cb: Listener) => {
    listeners.set(event, cb);
    return Promise.resolve(() => listeners.delete(event));
  }),
}));

vi.mock("../../lib/ipc", () => ({
  listAlerts: vi.fn(),
  saveAlert: vi.fn(),
  deleteAlert: vi.fn(),
  getPositions: vi.fn(),
  searchInstruments: vi.fn(),
  getAlertWatch: vi.fn(),
  openNotificationSettings: vi.fn(),
}));

const m = {
  list: vi.mocked(ipc.listAlerts),
  save: vi.mocked(ipc.saveAlert),
  del: vi.mocked(ipc.deleteAlert),
  positions: vi.mocked(ipc.getPositions),
  search: vi.mocked(ipc.searchInstruments),
};

function rule(over: Partial<AlertRule> = {}): AlertRule {
  return {
    id: "r1",
    instrumentId: AAPL_ID,
    symbol: "AAPL",
    kind: "price_above",
    value: "215.00",
    repeat: "once",
    enabled: true,
    createdAt: "2026-12-08T14:00:00.000Z",
    updatedAt: "2026-12-08T14:00:00.000Z",
    ...over,
  };
}

function FiredListener() {
  useAlertFired();
  return null;
}

function WatchListener() {
  useAlertWatchUpdates();
  return null;
}

function renderPage() {
  const client = createQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FiredListener />
        <WatchListener />
        <AlertsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AlertsPage", () => {
  beforeEach(() => {
    for (const fn of Object.values(m)) fn.mockReset();
    listeners.clear();
    useAnnounceStore.setState({ message: "", seq: 0 });
    useAlertHighlights.setState({ fired: {}, next: 1 });
    useSessionStore.setState({
      session: { state: "connected", accounts: [], selectedAccountId: 19816 } as never,
    });
    m.positions.mockResolvedValue([]);
  });

  it("the form takes focus on open; Esc closes it and focus returns to New alert (P7-05)", async () => {
    const user = userEvent.setup();
    m.list.mockResolvedValue([rule()]);
    renderPage();
    const open = await screen.findByRole("button", { name: "New alert" });
    open.focus();
    await user.keyboard("{Enter}");
    const form = screen.getByRole("form", { name: "New alert" });
    expect(within(form).getByLabelText("Type")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("form", { name: "New alert" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New alert" })).toHaveFocus();
    expect(m.save).not.toHaveBeenCalled();
  });

  it("empty state → New alert → pick a symbol → save sends the exact input", async () => {
    const user = userEvent.setup();
    m.list.mockResolvedValueOnce([]).mockResolvedValue([rule()]);
    m.search.mockResolvedValue([instrument()]);
    m.save.mockResolvedValue(rule());
    renderPage();

    expect(await screen.findByText(NO_ALERTS_TEXT)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "New alert" }));
    const form = screen.getByRole("form", { name: "New alert" });

    // Validation before Rust: a market rule needs a symbol and a value.
    await user.click(within(form).getByRole("button", { name: "Save alert" }));
    expect(await within(form).findByText(MSG.instrument)).toBeInTheDocument();
    expect(within(form).getByText(MSG.value)).toBeInTheDocument();
    expect(m.save).not.toHaveBeenCalled();

    await user.type(within(form).getByRole("combobox", { name: "Symbol" }), "AA");
    await user.click(await screen.findByRole("option", { name: /AAPL/ }));
    expect(within(form).getByText("AAPL")).toBeInTheDocument();
    await user.type(within(form).getByLabelText("Price"), "215.00");
    await user.click(within(form).getByRole("button", { name: "Every time" }));
    await user.click(within(form).getByRole("button", { name: "Save alert" }));

    await waitFor(() =>
      expect(m.save).toHaveBeenCalledWith({
        instrumentId: AAPL_ID,
        symbol: "AAPL",
        kind: "price_above",
        value: "215.00",
        repeat: "every_time",
        enabled: true,
      }),
    );
    // Form closes; the list refetches.
    await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    expect(await screen.findByRole("cell", { name: "Price above 215.00 · Once" })).toBeVisible();
  });

  it("portfolio P&L rule: position select, negative value allowed, no instrument sent", async () => {
    const user = userEvent.setup();
    m.list.mockResolvedValue([]);
    m.save.mockResolvedValue(rule({ kind: "position_pnl_below", value: "-500" }));
    renderPage();
    await user.click(await screen.findByRole("button", { name: "New alert" }));
    const form = screen.getByRole("form", { name: "New alert" });
    await user.selectOptions(within(form).getByLabelText("Type"), "position_pnl_below");
    expect(within(form).getByLabelText("Position")).toHaveValue("");
    await user.type(within(form).getByLabelText("P&L ($)"), "-500");
    await user.click(within(form).getByRole("button", { name: "Save alert" }));
    await waitFor(() =>
      expect(m.save).toHaveBeenCalledWith({
        kind: "position_pnl_below",
        value: "-500",
        repeat: "once",
        enabled: true,
      }),
    );
  });

  it("shows Rust's field errors on the form", async () => {
    const user = userEvent.setup();
    m.list.mockResolvedValue([rule()]);
    const err: AppError = {
      kind: "validation",
      message: "Check the highlighted fields.",
      details: { value: "Use at most 4 decimal places." },
    };
    m.save.mockRejectedValue(err);
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Edit alert: AAPL Price above 215.00" }),
    );
    const form = screen.getByRole("form", { name: "Edit alert" });
    expect(within(form).getByLabelText("Price")).toHaveValue("215.00");
    await user.click(within(form).getByRole("button", { name: "Save alert" }));
    expect(await within(form).findByText("Use at most 4 decimal places.")).toBeInTheDocument();
    expect(m.save).toHaveBeenCalledWith(expect.objectContaining({ id: "r1" }));
    // An edit leaves `enabled` to Rust (a rule that fired meanwhile stays off).
    expect(m.save.mock.calls[0][0]).not.toHaveProperty("enabled");
  });

  it("lists rules with OSI symbols exact; turn off and delete", async () => {
    const user = userEvent.setup();
    const osi = rule({
      id: "r2",
      symbol: TSLA_CALL_OSI,
      kind: "price_below",
      value: "1.5",
      repeat: "every_time",
      enabled: false,
    });
    const fired = rule({
      id: "r3",
      enabled: false,
      lastFiredAt: "2026-12-08T15:04:05.000Z",
      lastValue: "215.10",
    });
    m.list.mockResolvedValue([rule(), osi, fired]);
    m.save.mockResolvedValue(rule({ enabled: false }));
    m.del.mockResolvedValue();
    renderPage();

    const table = await screen.findByRole("table", { name: "Alert rules" });
    const osiCell = within(table).getByText(
      (_, el) => el?.tagName === "SPAN" && el.textContent === TSLA_CALL_OSI,
    );
    expect(osiCell.textContent).toBe("TSLA  270115C00250000");
    expect(osiCell).toHaveClass("whitespace-pre");
    expect(within(table).getByText("Fired")).toBeInTheDocument();
    expect(within(table).getByText(/· 215\.10$/)).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Turn off alert: AAPL Price above 215.00" }),
    );
    await waitFor(() =>
      expect(m.save).toHaveBeenCalledWith(expect.objectContaining({ id: "r1", enabled: false })),
    );
    await waitFor(() => expect(useAnnounceStore.getState().message).toBe("Alert turned off."));

    await user.click(
      // Accessible names collapse whitespace; the visible cell above keeps both spaces.
      screen.getByRole("button", {
        name: /^Delete alert: TSLA\s+270115C00250000 Price below 1\.50$/,
      }),
    );
    await waitFor(() => expect(m.del).toHaveBeenCalledWith("r2"));

    // "Keep alert" in Rust's native dialog: nothing to report.
    m.del.mockRejectedValueOnce({ kind: "cancelled_by_user", message: "Cancelled." });
    await user.click(
      screen.getAllByRole("button", { name: "Delete alert: AAPL Price above 215.00" })[0],
    );
    await waitFor(() => expect(m.del).toHaveBeenCalledWith("r1"));
    expect(screen.queryByText("Cancelled.")).not.toBeInTheDocument();
    // P7-05: every control on the populated screen has an accessible name.
    expect(unnamedControls()).toEqual([]);
  });

  it("flags a rule whose quotes ClearStreet refuses", async () => {
    m.list.mockResolvedValue([
      rule({ quoteUnavailable: true }),
      rule({ id: "r2", symbol: "MSFT" }),
    ]);
    renderPage();
    const table = await screen.findByRole("table", { name: "Alert rules" });
    expect(within(table).getAllByText(NO_QUOTES_TEXT)).toHaveLength(1);
    expect(within(table).getByText(NO_QUOTES_TEXT).closest("tr")).toHaveTextContent("AAPL");
  });

  it("alert-fired: announces, highlights the row, refetches", async () => {
    m.list.mockResolvedValue([rule()]);
    renderPage();
    const table = await screen.findByRole("table", { name: "Alert rules" });
    const row = within(table).getByText("AAPL").closest("tr");
    expect(row).not.toHaveClass("bg-live-soft");
    await waitFor(() => expect(listeners.has("alert-fired")).toBe(true));

    act(() => {
      listeners.get("alert-fired")?.({
        payload: { alertId: "r1", message: "AAPL is at 215.10, above 215.00.", at: "x" },
      });
    });
    expect(useAnnounceStore.getState().message).toBe("AAPL is at 215.10, above 215.00.");
    await waitFor(() =>
      expect(within(table).getByText("AAPL").closest("tr")).toHaveClass("bg-live-soft"),
    );
    await waitFor(() => expect(m.list).toHaveBeenCalledTimes(2));
  });
});

describe("AlertsPage on Android (A3-01)", () => {
  beforeEach(() => {
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Linux; Android 17; Pixel) wv" });
    vi.mocked(ipc.listAlerts).mockReset().mockResolvedValue([]);
    vi.mocked(ipc.getAlertWatch).mockReset();
    listeners.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("says whether price alerts are watched in the background, and follows changes", async () => {
    vi.mocked(ipc.getAlertWatch).mockResolvedValue({ state: "watching", notifications: "allowed" });
    renderPage();
    const line = await screen.findByTestId("alert-watch");
    await waitFor(() => expect(line).toHaveTextContent(WATCH_TEXT.watching));
    expect(screen.queryByText(RUNS_WHILE_OPEN_TEXT)).not.toBeInTheDocument();
  });

  it("is honest when Android stopped it", async () => {
    vi.mocked(ipc.getAlertWatch).mockResolvedValue({ state: "stopped", notifications: "allowed" });
    renderPage();
    const line = await screen.findByTestId("alert-watch");
    await waitFor(() => expect(line).toHaveTextContent(WATCH_TEXT.stopped));
    expect(line).toHaveClass("text-live");
    expect(screen.queryByTestId("notifications-off")).not.toBeInTheDocument();
  });

  it("A3-02: says nothing is watched without notifications, and opens Android's settings", async () => {
    vi.mocked(ipc.getAlertWatch).mockResolvedValue({
      state: "no_notifications",
      notifications: "denied",
    });
    vi.mocked(ipc.openNotificationSettings).mockReset().mockResolvedValue(undefined);
    renderPage();
    const line = await screen.findByTestId("alert-watch");
    await waitFor(() => expect(line).toHaveTextContent(WATCH_TEXT.no_notifications));
    expect(line).toHaveClass("text-live");
    expect(screen.getByText(NOTIFICATIONS_OFF_TEXT)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: OPEN_NOTIFICATION_SETTINGS }));
    expect(ipc.openNotificationSettings).toHaveBeenCalledTimes(1);
  });

  it("A3-02: refused notifications show even with background watching off, and follow changes", async () => {
    vi.mocked(ipc.getAlertWatch).mockResolvedValue({ state: "off", notifications: "denied" });
    vi.mocked(ipc.openNotificationSettings)
      .mockReset()
      .mockRejectedValue({ kind: "internal", message: "Couldn't open notification settings." });
    renderPage();
    expect(await screen.findByText(NOTIFICATIONS_OFF_TEXT)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: OPEN_NOTIFICATION_SETTINGS }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't open notification settings.",
    );
    // Turned back on in Android settings: Rust reads it on return and says so.
    await waitFor(() => expect(listeners.get("alert-watch-changed")).toBeDefined());
    act(() =>
      listeners.get("alert-watch-changed")?.({
        payload: { state: "off", notifications: "allowed" },
      }),
    );
    await waitFor(() => expect(screen.queryByText(NOTIFICATIONS_OFF_TEXT)).not.toBeInTheDocument());
  });

  it("A3-02: never asked yet is not called refused", async () => {
    vi.mocked(ipc.getAlertWatch).mockResolvedValue({ state: "off", notifications: "not_asked" });
    renderPage();
    const line = await screen.findByTestId("alert-watch");
    await waitFor(() => expect(line).toHaveTextContent(WATCH_TEXT.off));
    expect(screen.queryByTestId("notifications-off")).not.toBeInTheDocument();
  });
});
