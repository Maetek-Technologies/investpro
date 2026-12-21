import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as ipc from "../../lib/ipc";
import { createQueryClient } from "../../lib/queryClient";
import type { WatchlistDetail } from "../../lib/types";
import { omniScreenerState } from "./omniHandoff";
import {
  BEFORE_RUN_TEXT,
  FROM_OMNI_TEXT,
  NO_RESULTS_TEXT,
  NO_SAVED_TEXT,
  NOT_FOUND_TEXT,
  ScreenerPage,
} from "./ScreenerPage";
import { ALREADY_IN_WATCHLIST, sendRowsToWatchlist, summaryText } from "./SendToWatchlist";
import { resultRowKeys, toResultRow } from "./ResultsTable";
import { AAPL_ID, CATALOG, GME_ID, PAGE, SAVED, SAVED_ID, row } from "./testData";
import { unnamedControls } from "../../test/a11y";

vi.mock("../../lib/ipc", () => ({
  getScreenerCatalog: vi.fn(),
  runScreener: vi.fn(),
  listSavedScreeners: vi.fn(),
  saveScreener: vi.fn(),
  updateSavedScreener: vi.fn(),
  deleteSavedScreener: vi.fn(),
  listWatchlists: vi.fn(),
  getWatchlist: vi.fn(),
  addWatchlistItem: vi.fn(),
  fetchLogo: vi.fn(),
}));

const m = {
  catalog: vi.mocked(ipc.getScreenerCatalog),
  run: vi.mocked(ipc.runScreener),
  list: vi.mocked(ipc.listSavedScreeners),
  save: vi.mocked(ipc.saveScreener),
  update: vi.mocked(ipc.updateSavedScreener),
  del: vi.mocked(ipc.deleteSavedScreener),
  lists: vi.mocked(ipc.listWatchlists),
  get: vi.mocked(ipc.getWatchlist),
  add: vi.mocked(ipc.addWatchlistItem),
  logo: vi.mocked(ipc.fetchLogo),
};

const CORE_ID = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";

function core(ids: string[]): WatchlistDetail {
  return {
    id: CORE_ID,
    name: "Core",
    created_at: "2026-11-02T14:30:00Z",
    items: ids.map((id, i) => ({
      id: `item-${i}`,
      added_at: "2026-11-02T14:31:00Z",
      instrument: {
        id,
        symbol: id === AAPL_ID ? "AAPL" : "X",
      } as WatchlistDetail["items"][number]["instrument"],
    })),
  };
}

function Location() {
  const loc = useLocation();
  return <p data-testid="location">{loc.pathname}</p>;
}

function renderAt(path: string, state?: unknown) {
  const client = createQueryClient();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: path, state }]}>
        <Location />
        <Routes>
          <Route path="/screeners" element={<ScreenerPage />} />
          <Route path="/screeners/:id" element={<ScreenerPage />} />
          <Route path="/instrument/:id" element={<p>Instrument page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

const location = () => screen.getByTestId("location").textContent;

describe("ScreenerPage", () => {
  beforeEach(() => {
    for (const fn of Object.values(m)) fn.mockReset();
    m.catalog.mockResolvedValue(CATALOG);
    m.list.mockResolvedValue([SAVED]);
    m.run.mockResolvedValue(PAGE);
    m.lists.mockResolvedValue([{ id: CORE_ID, name: "Core", created_at: "2026-11-02T14:30:00Z" }]);
  });

  it("builds filters from the catalog, runs, and shows columns from the response", async () => {
    const user = userEvent.setup();
    renderAt("/screeners");
    expect(await screen.findByText(BEFORE_RUN_TEXT)).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Over $10B" })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Field (filter 1)"), "market_cap");
    expect(screen.getByLabelText("Operator (filter 1)")).toHaveValue("GREATER_OR_EQUAL");
    await user.type(screen.getByLabelText("Value (filter 1)"), "10000000000");
    await user.click(screen.getByRole("button", { name: "Run" }));

    await waitFor(() =>
      expect(m.run).toHaveBeenCalledWith({
        filters: [
          {
            left: { name: "market_cap" },
            op: { name: "GREATER_OR_EQUAL" },
            right: [{ value: "10000000000" }],
          },
        ],
        // A new screener starts sorted by Market Cap, largest first.
        sorts: [{ field: { name: "market_cap" }, direction: "DESC" }],
      }),
    );
    const table = await screen.findByRole("table", { name: "Screener results" });
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(headers).toEqual(["", "Symbol", "Price", "Market Cap"]);
    expect(within(table).getByText("$3.15T")).toBeInTheDocument();
    expect(within(table).getByText("$210.12")).toBeInTheDocument();
    expect(screen.getByText("Showing 2 of 2")).toBeInTheDocument();

    await user.click(within(table).getByRole("row", { name: "Open AAPL" }));
    expect(location()).toBe(`/instrument/${AAPL_ID}`);
    // P7-05: every control on the populated screen has an accessible name.
    expect(unnamedControls()).toEqual([]);
  });

  it("checks values before running and shows Rust's errors on the right row", async () => {
    const user = userEvent.setup();
    renderAt("/screeners");
    await user.click(await screen.findByRole("button", { name: "Run" }));
    expect(screen.getByText("Choose a field.")).toBeInTheDocument();
    expect(m.run).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText("Field (filter 1)"), "market_cap");
    await user.type(screen.getByLabelText("Value (filter 1)"), "1e9");
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(screen.getByText("Enter a number.")).toBeInTheDocument();
    expect(m.run).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText("Value (filter 1)"));
    await user.type(screen.getByLabelText("Value (filter 1)"), "5");
    m.run.mockRejectedValueOnce({
      kind: "validation",
      message: "Some fields need attention.",
      details: { "filters.0": "That period isn't available for Market Cap." },
    });
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(
      await screen.findByText("That period isn't available for Market Cap."),
    ).toBeInTheDocument();
  });

  it("shows the empty and error states", async () => {
    const user = userEvent.setup();
    m.run.mockResolvedValueOnce({ rows: [], totalItems: 0 });
    renderAt("/screeners");
    await user.click(await screen.findByRole("button", { name: "Remove filter 1" }));
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText(NO_RESULTS_TEXT)).toBeInTheDocument();
    expect(m.run).toHaveBeenCalledWith({
      filters: [],
      sorts: [{ field: { name: "market_cap" }, direction: "DESC" }],
    });

    m.run.mockRejectedValueOnce({
      kind: "network",
      message: "Couldn't reach ClearStreet.",
      requestId: "rq-9",
    });
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText("Couldn't reach ClearStreet.")).toBeInTheDocument();
    expect(screen.getByText("rq-9")).toBeInTheDocument();
  });

  it("loads and runs a saved screener; sorting re-runs; Load more appends without duplicates", async () => {
    const user = userEvent.setup();
    m.run.mockResolvedValueOnce({ ...PAGE, nextPageToken: "tok-2", totalItems: 3 });
    renderAt(`/screeners/${SAVED_ID}`);
    await waitFor(() =>
      expect(m.run).toHaveBeenCalledWith({ filters: SAVED.filters, sorts: SAVED.sorts }),
    );
    expect(screen.getByRole("heading", { name: "Over $10B" })).toBeInTheDocument();
    expect(screen.getByLabelText("Value (filter 1)")).toHaveValue("10000000000");
    expect(await screen.findByText("Showing 2 of 3")).toBeInTheDocument();

    m.run.mockResolvedValueOnce({
      rows: [row(GME_ID, "GME", "24.00", "11000000000"), row("x-3", "NOSH", "12.40", "850000000")],
      totalItems: 3,
    });
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Showing 3 of 3")).toBeInTheDocument();
    expect(m.run).toHaveBeenLastCalledWith({
      filters: SAVED.filters,
      sorts: SAVED.sorts,
      page_token: "tok-2",
    });

    m.run.mockResolvedValueOnce(PAGE);
    await user.click(screen.getByRole("button", { name: /^Price: sort descending/ }));
    await waitFor(() =>
      expect(m.run).toHaveBeenLastCalledWith({
        filters: SAVED.filters,
        sorts: [{ field: { name: "price" }, direction: "DESC" }],
      }),
    );
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();

    m.update.mockResolvedValue(SAVED);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(m.update).toHaveBeenCalledWith(SAVED_ID, {
      filters: SAVED.filters,
      sorts: [{ field: { name: "price" }, direction: "DESC" }],
      columns: [],
    });
    await waitFor(() => expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument());
  });

  it("Load more repeats the request that produced the results, not the edited builder", async () => {
    const user = userEvent.setup();
    m.run.mockResolvedValueOnce({ ...PAGE, nextPageToken: "tok-2", totalItems: 3 });
    renderAt(`/screeners/${SAVED_ID}`);
    expect(await screen.findByText("Showing 2 of 3")).toBeInTheDocument();

    // Edit the filter value after the run (the card collapsed; open it), then load more.
    await user.click(screen.getByRole("button", { name: "Over $10B" }));
    const value = screen.getByLabelText("Value (filter 1)");
    await user.clear(value);
    await user.type(value, "5");
    m.run.mockResolvedValueOnce({
      rows: [row("x-3", "NOSH", "12.40", "850000000")],
      totalItems: 3,
    });
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Showing 3 of 3")).toBeInTheDocument();
    expect(m.run).toHaveBeenLastCalledWith({
      filters: SAVED.filters,
      sorts: SAVED.sorts,
      page_token: "tok-2",
    });
  });

  it("ignores a Load more response that arrives after a newer run", async () => {
    const user = userEvent.setup();
    m.run.mockResolvedValueOnce({ ...PAGE, nextPageToken: "tok-2", totalItems: 9 });
    renderAt(`/screeners/${SAVED_ID}`);
    expect(await screen.findByText("Showing 2 of 9")).toBeInTheDocument();

    let resolveMore: (p: typeof PAGE) => void = () => {};
    m.run.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveMore = resolve;
        }),
    );
    await user.click(screen.getByRole("button", { name: "Load more" }));
    // A new run (sorting) finishes first.
    m.run.mockResolvedValueOnce({ rows: [row(GME_ID, "GME", "24.00", "11000000000")] });
    await user.click(screen.getByRole("button", { name: /^Price: sort descending/ }));
    expect(await screen.findByText("Showing 1")).toBeInTheDocument();

    // The old page arrives late: dropped.
    resolveMore({ rows: [row("x-3", "NOSH", "12.40", "850000000")], totalItems: 9 });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByText("Showing 1")).toBeInTheDocument();
    expect(screen.queryByText("NOSH")).not.toBeInTheDocument();
  });

  it("saves a new screener and opens it", async () => {
    const user = userEvent.setup();
    m.save.mockResolvedValue({
      ...SAVED,
      id: "11111111-2222-4333-8444-555555555555",
      name: "Mine",
    });
    renderAt("/screeners");
    await user.selectOptions(await screen.findByLabelText("Field (filter 1)"), "symbol");
    await user.type(screen.getByLabelText("Value (filter 1)"), "AAPL");
    await user.click(screen.getByRole("button", { name: "Save screener" }));
    await user.type(screen.getByLabelText("Screener name"), "Mine");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(m.save).toHaveBeenCalledWith({
      name: "Mine",
      filters: [{ left: { name: "symbol" }, op: { name: "EQUAL" }, right: [{ value: "AAPL" }] }],
      sorts: [{ field: { name: "market_cap" }, direction: "DESC" }],
    });
    await waitFor(() => expect(location()).toBe("/screeners/11111111-2222-4333-8444-555555555555"));
  });

  it("Esc cancels the name form and focus returns to its button (P7-05)", async () => {
    const user = userEvent.setup();
    renderAt("/screeners");
    await screen.findByLabelText("Field (filter 1)");
    const open = screen.getByRole("button", { name: "Save screener" });
    open.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Screener name")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByLabelText("Screener name")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save screener" })).toHaveFocus();
    expect(m.save).not.toHaveBeenCalled();
  });

  it("renames and deletes a saved screener (Rust raises the confirm)", async () => {
    const user = userEvent.setup();
    renderAt(`/screeners/${SAVED_ID}`);
    m.update.mockResolvedValue({ ...SAVED, name: "Big" });
    await user.click(await screen.findByRole("button", { name: "Rename…" }));
    const name = screen.getByLabelText("New name");
    await user.clear(name);
    await user.type(name, "Big");
    await user.click(screen.getByRole("button", { name: "Rename" }));
    expect(m.update).toHaveBeenCalledWith(SAVED_ID, { name: "Big" });

    m.del.mockRejectedValueOnce({
      kind: "cancelled_by_user",
      message: "Cancelled. Nothing was sent.",
    });
    await user.click(screen.getByRole("button", { name: "Delete screener" }));
    await waitFor(() => expect(m.del).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Cancelled. Nothing was sent.")).not.toBeInTheDocument();
    expect(location()).toBe(`/screeners/${SAVED_ID}`);

    m.del.mockResolvedValueOnce(undefined);
    await user.click(screen.getByRole("button", { name: "Delete screener" }));
    await waitFor(() => expect(location()).toBe("/screeners"));
  });

  it("says when a saved screener is missing, and when there are none", async () => {
    m.list.mockResolvedValue([]);
    renderAt("/screeners/00000000-0000-4000-8000-000000000000");
    expect(await screen.findByText(NOT_FOUND_TEXT)).toBeInTheDocument();
    expect(screen.getByText(NO_SAVED_TEXT)).toBeInTheDocument();
  });

  it("Omni OPEN_SCREENER: filters loaded, NOT run, unknown parts listed (SAFETY.md §6)", async () => {
    renderAt(
      "/screeners",
      omniScreenerState({
        filters: [
          { left: { name: "sector" }, op: { name: "EQUAL" }, right: [{ value: "Technology" }] },
          {
            left: { name: "market_cap" },
            op: { name: "GREATER_OR_EQUAL" },
            right: [{ value: "10000000000" }],
          },
          {
            left: { name: "dividend_yield" },
            op: { name: "GREATER_THAN" },
            right: [{ value: "1" }],
          },
        ],
        sorts: [{ direction: "DESC", field: { name: "market_cap" } }],
      }),
    );
    expect(await screen.findByTestId("screener-notice")).toHaveTextContent(FROM_OMNI_TEXT);
    expect(screen.getByTestId("screener-ignored")).toHaveTextContent(
      "Filter on dividend_yield (not a screener field).",
    );
    expect(screen.getByLabelText("Field (filter 1)")).toHaveValue("sector");
    expect(screen.getByLabelText("Value (filter 2)")).toHaveValue("10000000000");
    expect(screen.getByLabelText("Sort by")).toHaveValue("market_cap");
    expect(screen.getByLabelText("Order")).toHaveValue("DESC");
    expect(screen.getByText(BEFORE_RUN_TEXT)).toBeInTheDocument();
    expect(m.run).not.toHaveBeenCalled();
  });

  it("Send to watchlist adds new symbols and skips ones already there", async () => {
    const user = userEvent.setup();
    m.get.mockResolvedValue(core([AAPL_ID]));
    m.add.mockResolvedValue(undefined);
    renderAt(`/screeners/${SAVED_ID}`);
    await user.click(await screen.findByRole("button", { name: "Send to watchlist…" }));
    expect(await screen.findByLabelText("Watchlist")).toHaveValue(CORE_ID);
    await user.click(screen.getByRole("button", { name: "Add 2 symbols" }));
    expect(await screen.findByTestId("send-summary")).toHaveTextContent(
      "Added 1 symbol to Core. Skipped 1 already in it.",
    );
    expect(m.add).toHaveBeenCalledTimes(1);
    expect(m.add).toHaveBeenCalledWith(CORE_ID, GME_ID);
  });
});

describe("ScreenerPage: logos, sort, collapse, selection", () => {
  beforeEach(() => {
    for (const fn of Object.values(m)) fn.mockReset();
    m.catalog.mockResolvedValue(CATALOG);
    m.list.mockResolvedValue([SAVED]);
    m.run.mockResolvedValue(PAGE);
    m.lists.mockResolvedValue([{ id: CORE_ID, name: "Core", created_at: "2026-11-02T14:30:00Z" }]);
  });

  it("shows logo columns as images loaded through Rust, first, with a placeholder on failure", async () => {
    const withLogo = (r: ReturnType<typeof row>, url: string | null) => [
      ...r,
      { name: "Logo", field: { name: "logo_url", value_type: "STRING" }, value: url },
    ];
    m.run.mockResolvedValue({
      rows: [
        withLogo(
          row(AAPL_ID, "AAPL", "210.12", "3150000000000"),
          "https://cdn.example.com/aapl.png",
        ),
        withLogo(row(GME_ID, "GME", "24.00", "11000000000"), "https://cdn.example.com/gme.png"),
      ],
      totalItems: 2,
    });
    m.logo.mockImplementation((url) =>
      url.endsWith("aapl.png")
        ? Promise.resolve("data:image/png;base64,iVBORw0KGgo=")
        : Promise.reject({ kind: "api", message: "Couldn't load this logo." }),
    );
    renderAt(`/screeners/${SAVED_ID}`);
    const table = await screen.findByRole("table", { name: "Screener results" });
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    // Checkbox column, then the logo (header visually hidden), then the rest.
    expect(headers).toEqual(["", "Logo", "Symbol", "Price", "Market Cap"]);
    const img = await within(table).findByTestId("screener-logo");
    expect(img).toHaveAttribute("src", "data:image/png;base64,iVBORw0KGgo=");
    expect(within(table).getAllByTestId("screener-logo-placeholder")).toHaveLength(1);
    expect(within(table).queryByText(/https:\/\//)).not.toBeInTheDocument();
    expect(m.logo).toHaveBeenCalledWith("https://cdn.example.com/aapl.png");
  });

  it("the filters card collapses after a run with results and opens again", async () => {
    const user = userEvent.setup();
    renderAt(`/screeners/${SAVED_ID}`);
    expect(await screen.findByText("Showing 2 of 2")).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Over $10B" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByTestId("card-summary")).toHaveTextContent(
      "1 filter · Sorted by Market Cap, descending",
    );
    expect(screen.getByLabelText("Value (filter 1)")).not.toBeVisible();
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Value (filter 1)")).toBeVisible();
  });

  it("stays open when the run finds nothing", async () => {
    m.run.mockResolvedValue({ rows: [], totalItems: 0 });
    renderAt(`/screeners/${SAVED_ID}`);
    expect(await screen.findByText(NO_RESULTS_TEXT)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Over $10B" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("the sort picker sets the sort used by Run and saved with the screener", async () => {
    const user = userEvent.setup();
    renderAt(`/screeners/${SAVED_ID}`);
    expect(await screen.findByText("Showing 2 of 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Over $10B" }));
    expect(screen.getByLabelText("Sort by")).toHaveValue("market_cap");

    await user.selectOptions(screen.getByLabelText("Sort by"), "price");
    await user.selectOptions(screen.getByLabelText("Order"), "ASC");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Run" }));
    await waitFor(() =>
      expect(m.run).toHaveBeenLastCalledWith({
        filters: SAVED.filters,
        sorts: [{ field: { name: "price" }, direction: "ASC" }],
      }),
    );

    // "No sort" clears it; Order is then disabled.
    await user.click(screen.getByRole("button", { name: "Over $10B" }));
    await user.selectOptions(screen.getByLabelText("Sort by"), "");
    expect(screen.getByLabelText("Order")).toBeDisabled();
    m.update.mockResolvedValue(SAVED);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(m.update).toHaveBeenCalledWith(SAVED_ID, {
      filters: SAVED.filters,
      sorts: [],
      columns: [],
    });
  });

  it("sends only the checked rows; the checkbox doesn't open the instrument", async () => {
    const user = userEvent.setup();
    m.get.mockResolvedValue(core([]));
    m.add.mockResolvedValue(undefined);
    renderAt(`/screeners/${SAVED_ID}`);
    const table = await screen.findByRole("table", { name: "Screener results" });

    await user.click(within(table).getByRole("checkbox", { name: "Select GME" }));
    expect(location()).toBe(`/screeners/${SAVED_ID}`);
    expect(
      within(table).getByRole("checkbox", { name: "Select all loaded results" }),
    ).toHaveProperty("indeterminate", true);

    await user.click(screen.getByRole("button", { name: "Send 1 to watchlist…" }));
    expect(await screen.findByTestId("send-scope")).toHaveTextContent(
      "Adds the 1 result you checked.",
    );
    await user.click(screen.getByRole("button", { name: "Add 1 symbol" }));
    expect(await screen.findByTestId("send-summary")).toHaveTextContent("Added 1 symbol to Core.");
    expect(m.add).toHaveBeenCalledTimes(1);
    expect(m.add).toHaveBeenCalledWith(CORE_ID, GME_ID);
  });

  it("select all checks every loaded row; unchecking all sends everything again", async () => {
    const user = userEvent.setup();
    renderAt(`/screeners/${SAVED_ID}`);
    const table = await screen.findByRole("table", { name: "Screener results" });
    const all = within(table).getByRole("checkbox", { name: "Select all loaded results" });
    await user.click(all);
    expect(within(table).getByRole("checkbox", { name: "Select AAPL" })).toBeChecked();
    expect(within(table).getByRole("checkbox", { name: "Select GME" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Send 2 to watchlist…" })).toBeInTheDocument();
    await user.click(all);
    expect(screen.getByRole("button", { name: "Send to watchlist…" })).toBeInTheDocument();
    expect(unnamedControls()).toEqual([]);
  });
});

describe("ScreenerPage on a phone (A2-06)", () => {
  beforeEach(() => {
    for (const fn of Object.values(m)) fn.mockReset();
    m.catalog.mockResolvedValue(CATALOG);
    m.list.mockResolvedValue([SAVED]);
    m.run.mockResolvedValue(PAGE);
    m.lists.mockResolvedValue([{ id: CORE_ID, name: "Core", created_at: "2026-11-02T14:30:00Z" }]);
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the filters in a sheet: errors open it, a run with results closes it", async () => {
    const user = userEvent.setup();
    renderAt("/screeners");
    expect(await screen.findByText(BEFORE_RUN_TEXT)).toBeInTheDocument();
    expect(screen.getByTestId("filter-summary")).toHaveTextContent("Sorted by Market Cap");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Field (filter 1)")).not.toBeVisible();

    // Run with an unfinished filter: nothing is sent and the sheet opens on the problem.
    await user.click(screen.getByRole("button", { name: "Run" }));
    const sheet = screen.getByRole("dialog", { name: "Filters" });
    expect(within(sheet).getByText("Choose a field.")).toBeInTheDocument();
    expect(m.run).not.toHaveBeenCalled();

    await user.selectOptions(within(sheet).getByLabelText("Field (filter 1)"), "market_cap");
    await user.type(within(sheet).getByLabelText("Value (filter 1)"), "10000000000");
    await user.click(within(sheet).getByRole("button", { name: "Run" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(m.run).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Showing 2 of 2")).toBeInTheDocument();
    expect(screen.getByTestId("filter-summary")).toHaveTextContent("1 filter");
    // Results are cards; sorting is the sheet's "Sort by", so no header sort buttons.
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /: sort / })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select all loaded results" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Edit filters" }));
    expect(
      within(screen.getByRole("dialog", { name: "Filters" })).getByLabelText("Value (filter 1)"),
    ).toHaveValue("10000000000");
    await user.click(screen.getByRole("button", { name: "Close Filters" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("a saved screener runs on open with its actions in the sheet", async () => {
    const user = userEvent.setup();
    renderAt(`/screeners/${SAVED_ID}`);
    expect(await screen.findByText("Showing 2 of 2")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit filters" }));
    const sheet = screen.getByRole("dialog", { name: "Over $10B" });
    for (const name of ["Save changes", "Rename…", "Save as new…", "Delete screener"]) {
      expect(within(sheet).getByRole("button", { name })).toBeInTheDocument();
    }
  });
});

describe("sendRowsToWatchlist", () => {
  const rows = [
    toResultRow(row(AAPL_ID, "AAPL", "1", "1")),
    toResultRow(row(GME_ID, "GME", "1", "1")),
    toResultRow(row("id-3", "NOSH", "1", "1")),
    toResultRow(row("id-4", "PROH", "1", "1")),
    toResultRow(row(GME_ID, "GME", "1", "1")),
  ];

  beforeEach(() => {
    m.get.mockReset();
    m.add.mockReset();
  });

  it("adds one at a time, counts 409s as skipped and keeps going after a refusal", async () => {
    m.get.mockResolvedValue(core([AAPL_ID]));
    m.add
      .mockRejectedValueOnce({ kind: "api", message: ALREADY_IN_WATCHLIST, httpStatus: 409 })
      .mockRejectedValueOnce({ kind: "api", message: "Instrument not found: NOSH" })
      .mockResolvedValueOnce(undefined);
    const s = await sendRowsToWatchlist(CORE_ID, rows);
    expect(s).toEqual({
      watchlistName: "Core",
      added: 1,
      skipped: 3,
      failed: [{ symbol: "NOSH", message: "Instrument not found: NOSH" }],
      notTried: 0,
    });
    expect(summaryText(s)).toBe("Added 1 symbol to Core. Skipped 3 already in it. Couldn't add 1.");
  });

  it("stops at a network error and reports what wasn't tried", async () => {
    m.get.mockResolvedValue(core([]));
    m.add
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce({ kind: "network", message: "Offline." });
    const s = await sendRowsToWatchlist(CORE_ID, rows);
    expect(s.added).toBe(1);
    expect(s.failed).toEqual([{ symbol: "GME", message: "Offline." }]);
    expect(s.notTried).toBe(2);
    expect(m.add).toHaveBeenCalledTimes(2);
  });
});

describe("resultRowKeys", () => {
  it("keeps keys unique within a page when instruments repeat or have no id", () => {
    const a = toResultRow(row(AAPL_ID, "AAPL", "1", "1"));
    const a2 = toResultRow(row(AAPL_ID, "AAPL", "2", "2"));
    const noId = { instrumentId: null, symbol: "X", cells: a.cells };
    const noId2 = { ...noId };
    const keys = resultRowKeys([a, a2, noId, noId2]);
    expect(new Set(keys.values()).size).toBe(4);
    expect(keys.get(a)).toBe(AAPL_ID);
    expect(keys.get(a2)).toBe(`${AAPL_ID}#2`);
  });
});
