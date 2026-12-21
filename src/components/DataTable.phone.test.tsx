// Phone cards (UI_SPEC §7.1, ANDROID_PLAN.md A1-03).
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable, type DataTableColumn } from "./DataTable";

type Row = { symbol: string; qty: string; ref: string };
const OSI = "TSLA  250117C00190000";
const ROWS: Row[] = [
  { symbol: OSI, qty: "-2", ref: "abc" },
  { symbol: "AAPL", qty: "10", ref: "def" },
];
const onSort = vi.fn();
const onCancel = vi.fn();

const COLUMNS: DataTableColumn<Row>[] = [
  {
    key: "symbol",
    header: "Symbol",
    cell: (r) => <span className="whitespace-pre">{r.symbol}</span>,
  },
  {
    key: "qty",
    header: <button onClick={onSort}>Sort by quantity</button>,
    label: "Qty",
    numeric: true,
    cell: (r) => r.qty,
  },
  { key: "ref", header: "Ref", phone: "more", cell: (r) => r.ref },
  {
    key: "actions",
    header: "Actions",
    headerHidden: true,
    cell: (r) => (
      <button
        onClick={(e) => {
          e.stopPropagation();
          onCancel(r.symbol);
        }}
      >
        Cancel
      </button>
    ),
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterEach(() => vi.unstubAllGlobals());

function renderCards(onRowClick = vi.fn()) {
  render(
    <DataTable
      caption="Positions"
      columns={COLUMNS}
      rows={ROWS}
      rowKey={(r) => r.symbol}
      onRowClick={onRowClick}
      rowLabel={(r) => `Open ${r.symbol}`}
    />,
  );
  return { onRowClick, cards: within(screen.getByRole("list", { name: "Positions" })) };
}

describe("DataTable on a phone", () => {
  it("shows a card per row instead of a table, with every value", () => {
    const { cards } = renderCards();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const [first] = cards.getAllByRole("listitem");
    expect(within(first).getByText("Qty")).toBeVisible();
    expect(within(first).getByText("-2")).toBeVisible();
    // Padded option symbol, unchanged (CLAUDE.md rule 6).
    expect(first.textContent).toContain(OSI);
  });

  it("keeps `more` columns behind More details", async () => {
    const { cards, onRowClick } = renderCards();
    const [first] = cards.getAllByRole("listitem");
    expect(within(first).getByText("abc")).not.toBeVisible();
    await userEvent.click(within(first).getByText("More details"));
    expect(within(first).getByText("abc")).toBeVisible();
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it("opens a row by tap or Enter, and an action doesn't open it", async () => {
    const user = userEvent.setup();
    const { onRowClick } = renderCards();
    await user.click(screen.getByText("AAPL"));
    expect(onRowClick).toHaveBeenLastCalledWith(ROWS[1]);
    screen.getByRole("group", { name: "Open AAPL" }).focus();
    await user.keyboard("{Enter}");
    expect(onRowClick).toHaveBeenCalledTimes(2);
    await user.click(screen.getAllByRole("button", { name: "Cancel" })[1]);
    expect(onCancel).toHaveBeenCalledWith("AAPL");
    expect(onRowClick).toHaveBeenCalledTimes(2);
  });

  it("keeps a text header (a glossary term) in the cards only (A5-02)", () => {
    render(
      <DataTable
        caption="Holdings"
        columns={[
          { key: "name", header: "Name", cell: (r: Row) => r.symbol },
          {
            key: "value",
            header: <abbr title="what it means">Value</abbr>,
            textHeader: true,
            cell: (r: Row) => r.qty,
          },
        ]}
        rows={ROWS}
        rowKey={(r) => r.symbol}
      />,
    );
    // Once per card, nothing above the list.
    expect(screen.getAllByText("Value")).toHaveLength(ROWS.length);
    const list = screen.getByRole("list", { name: "Holdings" });
    for (const v of screen.getAllByText("Value")) expect(list).toContainElement(v);
  });

  it("offers the header's sort buttons once, above the cards", async () => {
    renderCards();
    await userEvent.click(screen.getByRole("button", { name: "Sort by quantity" }));
    expect(onSort).toHaveBeenCalledTimes(1);
  });
});
