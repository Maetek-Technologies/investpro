// Phone layout (UI_SPEC §4.1, ANDROID_PLAN.md A1-01 and A1-02).
import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as ipc from "../../lib/ipc";
import { createQueryClient } from "../../lib/queryClient";
import { PHONE_QUERY } from "../../lib/useIsPhone";
import { unnamedControls } from "../../test/a11y";
import { useOmniStore } from "../omni/omniStore";
import { Shell } from "./Shell";
import { MORE_UPDATE_LABEL, updateRow } from "./BottomNav";
import { PRIMARY_ITEMS } from "./SideNav";

vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => Promise.resolve(() => {})) }));

vi.mock("../../lib/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/ipc")>();
  return Object.fromEntries(
    Object.entries(actual).map(([name, value]) => [
      name,
      typeof value === "function" ? vi.fn(() => new Promise(() => {})) : value,
    ]),
  );
});

function setWidth(phone: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query === PHONE_QUERY,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderShell(path = "/portfolio") {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<Shell />}>
            <Route path="*" element={<Where />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const where = () => screen.getByTestId("where");
const nav = () => screen.getByRole("navigation", { name: "Primary" });

beforeEach(() => {
  setWidth(true);
  vi.mocked(ipc.getLiveTrading).mockResolvedValue(false);
  useOmniStore.getState().setOpen(false);
});
afterEach(() => vi.unstubAllGlobals());

describe("phone shell", () => {
  it("shows the live switch and Cancel all on every Pro screen", () => {
    for (const { to } of [...PRIMARY_ITEMS, { to: "/settings" }]) {
      const view = renderShell(to);
      expect(screen.getByRole("button", { name: "LIVE TRADING OFF" })).toBeVisible();
      expect(screen.getByRole("button", { name: /^Cancel all/ })).toBeVisible();
      view.unmount();
    }
  });

  it("reaches every Pro screen from the bottom bar", async () => {
    const user = userEvent.setup();
    renderShell();
    for (const item of [...PRIMARY_ITEMS, { label: "Settings", to: "/settings" }]) {
      if (!within(nav()).queryByRole("link", { name: item.label })) {
        await user.click(within(nav()).getByRole("button", { name: "More" }));
        const more = screen.getByRole("dialog", { name: "More" });
        await user.click(within(more).getByRole("link", { name: item.label }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      } else {
        await user.click(within(nav()).getByRole("link", { name: item.label }));
      }
      expect(where()).toHaveTextContent(item.to);
    }
  });

  it("opens account and status, and Esc gives focus back", async () => {
    const user = userEvent.setup();
    renderShell();
    const button = screen.getByRole("button", { name: /^Account and status\. Disconnected$/ });
    await user.click(button);
    const sheet = screen.getByRole("dialog", { name: "Account and status" });
    expect(within(sheet).getByText("Market status")).toBeVisible();
    expect(within(sheet).getByRole("button", { name: /^Mode: Pro/ })).toBeVisible();
    expect(unnamedControls()).toEqual([]);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("search opens full screen with the field focused", async () => {
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole("button", { name: "Search symbols" }));
    const sheet = screen.getByRole("dialog", { name: "Search" });
    expect(within(sheet).getByRole("combobox", { name: "Search symbols" })).toHaveFocus();
  });

  it("choosing a page closes the Omni dock", async () => {
    const user = userEvent.setup();
    renderShell();
    await user.click(within(nav()).getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Omni AI" }));
    expect(screen.getByTestId("omni-dock")).toBeVisible();
    expect(screen.getByRole("button", { name: "LIVE TRADING OFF" })).toBeVisible();
    await user.click(within(nav()).getByRole("link", { name: "Orders" }));
    expect(screen.queryByTestId("omni-dock")).not.toBeInTheDocument();
  });

  it("shows why live trading couldn't be turned on", async () => {
    vi.mocked(ipc.getLiveTrading).mockResolvedValue(true);
    vi.mocked(ipc.setLiveTrading).mockRejectedValue({ kind: "blocked", message: "Not now." });
    const user = userEvent.setup();
    renderShell();
    await user.click(await screen.findByRole("button", { name: "LIVE TRADING ON" }));
    await waitFor(() => expect(screen.getAllByText("Not now.")[0]).toBeVisible());
  });

  it("hides the bottom bar while the keyboard is up, and keeps it mounted", () => {
    const size = (h: number) =>
      act(() => {
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 360 });
        Object.defineProperty(window, "innerHeight", { configurable: true, value: h });
        window.dispatchEvent(new Event("resize"));
      });
    size(755);
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/orders"]}>
          <Routes>
            <Route element={<Shell />}>
              <Route path="*" element={<input aria-label="Quantity" inputMode="decimal" />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const wrap = screen.getByTestId("bottom-nav-wrap");
    act(() => screen.getByLabelText("Quantity").focus());
    size(453);
    expect(wrap).toHaveClass("hidden");
    expect(within(wrap).getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
    size(755);
    expect(wrap).not.toHaveClass("hidden");
    expect(nav()).toBeVisible();
  });

  it("desktop keeps the side nav and status bar", () => {
    setWidth(false);
    renderShell();
    expect(within(nav()).getByRole("link", { name: "Settings" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More" })).not.toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  });
});

describe("phone update notice (A4-02)", () => {
  it("marks More and leads from it to Settings → Updates", async () => {
    const user = userEvent.setup();
    vi.mocked(ipc.getAvailableUpdate).mockResolvedValue({
      available: true,
      currentVersion: "0.2.3",
      version: "0.3.0",
    });
    renderShell();
    const more = await within(nav()).findByRole("button", { name: MORE_UPDATE_LABEL });
    expect(screen.getByTestId("update-dot")).toBeInTheDocument();
    await user.click(more);
    const sheet = screen.getByRole("dialog", { name: "More" });
    await user.click(within(sheet).getByRole("link", { name: updateRow("0.3.0") }));
    expect(where()).toHaveTextContent("/settings");
  });

  it("shows nothing without a newer version", async () => {
    vi.mocked(ipc.getAvailableUpdate).mockResolvedValue(null);
    renderShell();
    await waitFor(() => expect(ipc.getAvailableUpdate).toHaveBeenCalled());
    expect(within(nav()).getByRole("button", { name: "More" })).toBeInTheDocument();
    expect(screen.queryByTestId("update-dot")).not.toBeInTheDocument();
  });
});
