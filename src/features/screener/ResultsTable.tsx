// Screener results (UI_SPEC §5.6): columns come from the response; the always-prepended
// `instrument_id` column is hidden and used for the row link. Headers sort (re-run). A
// leading checkbox column selects rows for "Send to watchlist…"; logo columns come first
// after it and show the image (see Logo.tsx).
import { useEffect, useRef, type KeyboardEvent, type MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useIsPhone } from "../../lib/useIsPhone";
import { DataTable, type DataTableColumn } from "../../components";
import { TriangleDownIcon, TriangleUpIcon } from "../../components/icons";
import type { ScreenerColumn, ScreenerSort } from "../../lib/types";
import { columnKey, formatCell, isLogoColumn, isNumericColumn } from "./cellFormat";
import { Logo } from "./Logo";

export type ResultRow = {
  instrumentId: string | null;
  symbol: string | null;
  cells: ScreenerColumn[];
};

/** Splits a raw row into its instrument id, symbol and the visible cells. */
export function toResultRow(row: ScreenerColumn[]): ResultRow {
  const idCol = row.find((c) => c.field.name === "instrument_id");
  const symCol = row.find((c) => c.field.name === "symbol");
  return {
    instrumentId: idCol?.value ?? null,
    symbol: symCol?.value ?? null,
    cells: row.filter((c) => c.field.name !== "instrument_id"),
  };
}

/**
 * React keys for a page of rows, unique even when the API repeats an instrument (or sends
 * rows without one): the instrument id (else the cell values), plus `#2`, `#3`… for repeats.
 */
export function resultRowKeys(rows: readonly ResultRow[]): Map<ResultRow, string> {
  const keys = new Map<ResultRow, string>();
  const seen = new Map<string, number>();
  for (const r of rows) {
    const base = r.instrumentId ?? JSON.stringify(r.cells.map((c) => c.value));
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    keys.set(r, n === 1 ? base : `${base}#${n}`);
  }
  return keys;
}

export type ResultsTableProps = {
  rows: readonly ResultRow[];
  sorts: readonly ScreenerSort[];
  onSort: (field: ScreenerColumn["field"], direction: "ASC" | "DESC") => void;
  sortDisabled?: boolean;
  /** Instrument ids of the checked rows. */
  selected: ReadonlySet<string>;
  /** Checks or unchecks one row. */
  onSelect: (instrumentId: string, checked: boolean) => void;
  /** Checks or unchecks every loaded row. */
  onSelectAll: (checked: boolean) => void;
};

const CHECKBOX = "h-4 w-4 shrink-0 cursor-pointer accent-accent disabled:cursor-not-allowed";

// The row itself is a link: clicks and keys on the checkbox mustn't reach it.
const stopClick = (e: MouseEvent) => e.stopPropagation();
const stopKeys = (e: KeyboardEvent) => e.stopPropagation();

function SelectAll({
  checked,
  indeterminate,
  disabled,
  onChange,
}: {
  checked: boolean;
  indeterminate: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const phone = useIsPhone();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    // Phone: the label makes the touch target 48 px.
    <label className="inline-flex items-center max-md:min-h-12 max-md:min-w-12">
      <input
        ref={ref}
        type="checkbox"
        className={CHECKBOX}
        aria-label="Select all loaded results"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {/* Phone: the sort buttons aren't beside it, so say what it does. */}
      {phone && (
        <span aria-hidden="true" className="ml-2">
          Select all
        </span>
      )}
    </label>
  );
}

function sameField(a: ScreenerColumn["field"], b: ScreenerColumn["field"]): boolean {
  return (
    a.name === b.name &&
    (a.period ?? null) === (b.period ?? null) &&
    (a.lookback ?? null) === (b.lookback ?? null)
  );
}

export function ResultsTable({
  rows,
  sorts,
  onSort,
  sortDisabled,
  selected,
  onSelect,
  onSelectAll,
}: ResultsTableProps) {
  const navigate = useNavigate();
  // Phone (A2-06): the filter sheet's "Sort by" sorts; header sort buttons would wrap
  // into three rows above the cards, so only "select all" stays there.
  const phone = useIsPhone();
  const cells = rows[0]?.cells ?? [];
  // Logo columns first (after the checkboxes), the rest in response order.
  const header = [...cells.filter(isLogoColumn), ...cells.filter((c) => !isLogoColumn(c))];
  const primary = sorts[0];

  const selectable = rows.filter((r) => r.instrumentId !== null);
  const checkedCount = selectable.filter((r) => selected.has(r.instrumentId ?? "")).length;

  const selectColumn: DataTableColumn<ResultRow> = {
    key: "__select",
    phone: "title",
    width: "40px",
    header: (
      <SelectAll
        checked={selectable.length > 0 && checkedCount === selectable.length}
        indeterminate={checkedCount > 0 && checkedCount < selectable.length}
        disabled={selectable.length === 0}
        onChange={onSelectAll}
      />
    ),
    cell: (row) => {
      const id = row.instrumentId;
      return (
        // The label fills the cell so a near miss doesn't open the instrument.
        <label
          className="-mx-3 flex h-9 items-center px-3 max-md:h-12 max-md:min-w-12"
          onClick={stopClick}
        >
          <input
            type="checkbox"
            className={CHECKBOX}
            aria-label={`Select ${row.symbol ?? "instrument"}`}
            checked={id !== null && selected.has(id)}
            disabled={id === null}
            onKeyDown={stopKeys}
            onChange={(e) => {
              if (id !== null) onSelect(id, e.target.checked);
            }}
          />
        </label>
      );
    },
  };

  const columns: DataTableColumn<ResultRow>[] = header.map((h, i) => {
    const key = columnKey(h);
    if (isLogoColumn(h)) {
      return {
        key,
        width: "44px",
        phone: "title",
        headerHidden: true,
        header: h.name,
        cell: (row) => <Logo url={row.cells.find((x) => columnKey(x) === key)?.value} />,
      };
    }
    const active = primary && sameField(primary.field, h.field);
    const dir = active ? (primary.direction ?? "DESC") : null;
    const next: "ASC" | "DESC" = dir === "DESC" ? "ASC" : "DESC";
    const isSymbol = h.field.name === "symbol";
    return {
      key,
      numeric: isNumericColumn(h),
      label: h.name,
      phone: isSymbol ? "title" : i < 8 ? "value" : "more",
      sort: dir === "ASC" ? "ascending" : dir === "DESC" ? "descending" : "none",
      header: phone ? (
        h.name
      ) : (
        <button
          type="button"
          disabled={sortDisabled}
          className="inline-flex items-center gap-1 uppercase hover:text-text disabled:cursor-not-allowed max-md:min-h-12 max-md:min-w-12"
          aria-label={`${h.name}: sort ${next === "ASC" ? "ascending" : "descending"}${
            dir ? ` (now ${dir === "ASC" ? "ascending" : "descending"})` : ""
          }`}
          onClick={() =>
            onSort({ name: h.field.name, period: h.field.period, lookback: h.field.lookback }, next)
          }
        >
          {h.name}
          {dir === "ASC" && <TriangleUpIcon size={12} />}
          {dir === "DESC" && <TriangleDownIcon size={12} />}
        </button>
      ),
      cell: (row) => {
        const c = row.cells.find((x) => columnKey(x) === key);
        if (!c) return "—";
        const text = formatCell(c);
        // Symbols exactly as given (OSI keeps its spaces): mono + white-space: pre.
        return isSymbol ? (
          <span className="font-num font-semibold whitespace-pre">{text}</span>
        ) : (
          text
        );
      },
    };
  });

  const keys = resultRowKeys(rows);

  return (
    <DataTable
      caption="Screener results"
      columns={[selectColumn, ...columns]}
      rows={rows}
      rowKey={(r) => keys.get(r) ?? ""}
      onRowClick={(r) => {
        if (r.instrumentId) navigate(`/instrument/${encodeURIComponent(r.instrumentId)}`);
      }}
      rowLabel={(r) => `Open ${r.symbol ?? "instrument"}`}
      maxHeight="560px"
    />
  );
}
