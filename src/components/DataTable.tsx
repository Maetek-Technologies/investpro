import { Fragment, useContext, type KeyboardEvent, type ReactNode } from "react";
import { useIsPhone } from "../lib/useIsPhone";
import { cx } from "./cx";
import { DensityContext, effectiveDensity, type DataTableDensity } from "./density";

export type { DataTableDensity };

export type DataTableColumn<T> = {
  /** Stable column key (React key). */
  key: string;
  /** Column header (11 / 600 caps, `--muted`). */
  header: ReactNode;
  /** Cell renderer. */
  cell: (row: T) => ReactNode;
  /** Numeric column: right-aligned, mono, tabular figures (UI_SPEC §2). */
  numeric?: boolean;
  /** Optional CSS width, e.g. "120px" or "20%". */
  width?: string;
  /** Visually hidden header text, for action columns. */
  headerHidden?: boolean;
  /** Sortable column's current order, set as `aria-sort` on its header. */
  sort?: "ascending" | "descending" | "none";
  /**
   * Where the value goes on a phone card (UI_SPEC §7.1). Default: the first column is the
   * title, hidden-header columns (actions) get a full-width line, the rest are label + value.
   * "more" puts it behind "More details": never use that for anything the user needs to
   * judge an order or a position.
   */
  phone?: "title" | "value" | "full" | "more";
  /** Plain-text label for the phone card when `header` is a control (e.g. a sort button). */
  label?: string;
  /**
   * The header is text with markup (e.g. a glossary term), not a control: on a phone it
   * shows in each card only, not in the row of controls above the cards.
   */
  textHeader?: boolean;
};

export type DataTableProps<T> = {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  /** Makes rows clickable and keyboard-activatable (Enter / Space). */
  onRowClick?: (row: T) => void;
  /**
   * compact 36 px rows, comfortable 44 px (rows with action buttons). The user's Settings
   * density (`DensityContext`) applies on top: "comfortable" there makes every table
   * comfortable; a table that asks for comfortable always gets it.
   */
  density?: DataTableDensity;
  /** Table caption, visually hidden (e.g. "Positions", UI_SPEC §9). */
  caption?: string;
  /** Max height of the scroll box; the header sticks while rows scroll. */
  maxHeight?: string;
  /** Accessible label for a row (used when rows are clickable). */
  rowLabel?: (row: T) => string;
  /** Extra classes for a row, e.g. a highlight; replaces the zebra background when set. */
  rowClassName?: (row: T) => string | undefined;
  /** Content for a full-width row under a row (not clickable); null for none. */
  belowRow?: (row: T) => ReactNode;
  className?: string;
};

/** The phone layout of {@link DataTable}: one card per row, nothing scrolls sideways. */
function CardList<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  onKeyDown,
  caption,
  rowLabel,
  rowClassName,
  belowRow,
  className,
}: Omit<DataTableProps<T>, "density" | "maxHeight"> & {
  onKeyDown: (e: KeyboardEvent<HTMLElement>, row: T) => void;
}) {
  const place = (c: DataTableColumn<T>, i: number) =>
    c.phone ?? (i === 0 ? "title" : c.headerHidden ? "full" : "value");
  const at = (where: string) => columns.filter((c, i) => place(c, i) === where);
  const titles = at("title");
  const values = at("value");
  const full = at("full");
  const more = at("more");
  // Sort buttons and "select all" live in the header, so they need a place here too.
  const controls = columns.filter(
    (c) => !c.headerHidden && !c.textHeader && typeof c.header !== "string",
  );

  const pairs = (cols: readonly DataTableColumn<T>[], row: T) => (
    <dl className="grid grid-cols-[repeat(2,minmax(min-content,1fr))] gap-x-4 gap-y-2">
      {cols.map((c) => (
        <div key={c.key} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
            {c.label ?? c.header}
          </dt>
          <dd
            className={cx(
              "text-text",
              // A number is never split: half of one reads as another number.
              c.numeric && "font-num whitespace-nowrap tabular-nums",
            )}
          >
            {c.cell(row)}
          </dd>
        </div>
      ))}
    </dl>
  );

  return (
    <div className={cx("w-full text-[14px]", className)}>
      {controls.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 border-b border-line px-3 text-[12px] font-semibold text-muted *:min-h-12">
          {controls.map((c) => (
            <Fragment key={c.key}>{c.header}</Fragment>
          ))}
        </div>
      )}
      <ul aria-label={caption}>
        {rows.map((row) => {
          const below = belowRow?.(row) ?? null;
          return (
            <li
              key={rowKey(row)}
              className={cx(
                "flex flex-col gap-3 border-b border-line-soft p-3",
                rowClassName?.(row) ?? "bg-s1",
              )}
            >
              <div
                tabIndex={onRowClick ? 0 : undefined}
                role={onRowClick ? "group" : undefined}
                aria-label={onRowClick && rowLabel ? rowLabel(row) : undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={onRowClick ? (e) => onKeyDown(e, row) : undefined}
                className={cx("flex flex-col gap-3", onRowClick && "cursor-pointer")}
              >
                <div className="flex min-w-0 flex-wrap items-center gap-3 text-[15px]">
                  {titles.map((c) => (
                    <Fragment key={c.key}>{c.cell(row)}</Fragment>
                  ))}
                </div>
                {values.length > 0 && pairs(values, row)}
                {full.map((c) => (
                  <div key={c.key}>{c.cell(row)}</div>
                ))}
              </div>
              {more.length > 0 && (
                <details>
                  <summary className="flex min-h-12 cursor-pointer items-center text-[13px] text-accent-text">
                    More details
                  </summary>
                  {pairs(more, row)}
                </details>
              )}
              {below !== null && <div>{below}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * UI_SPEC §7 DataTable: real `<table>` with `<th scope="col">`, sticky header, zebra rows,
 * right-aligned numeric columns, inside a horizontally scrolling box.
 * On a phone, cards instead (§7.1).
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  density: requested,
  caption,
  maxHeight,
  rowLabel,
  rowClassName,
  belowRow,
  className,
}: DataTableProps<T>) {
  const density = effectiveDensity(useContext(DensityContext), requested);
  const phone = useIsPhone();
  const rowHeight = density === "compact" ? "h-9" : "h-11";

  function handleKeyDown(e: KeyboardEvent<HTMLElement>, row: T) {
    if (!onRowClick) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onRowClick(row);
    }
  }

  if (phone) {
    return (
      <CardList
        columns={columns}
        rows={rows}
        rowKey={rowKey}
        onRowClick={onRowClick}
        onKeyDown={handleKeyDown}
        caption={caption}
        rowLabel={rowLabel}
        rowClassName={rowClassName}
        belowRow={belowRow}
        className={className}
      />
    );
  }

  return (
    <div
      className={cx("w-full overflow-x-auto", maxHeight && "overflow-y-auto", className)}
      style={maxHeight ? { maxHeight } : undefined}
    >
      <table className="w-full border-collapse text-[13px]" data-density={density}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                aria-sort={c.sort}
                style={c.width ? { width: c.width } : undefined}
                className={cx(
                  "sticky top-0 z-10 h-8 border-b border-line bg-s1 px-3 text-[11px] font-semibold tracking-[0.06em] whitespace-nowrap text-muted uppercase",
                  c.numeric ? "text-right" : "text-left",
                )}
              >
                {c.headerHidden ? <span className="sr-only">{c.header}</span> : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const extra = rowClassName?.(row);
            const below = belowRow?.(row) ?? null;
            return (
              <Fragment key={rowKey(row)}>
                <tr
                  tabIndex={onRowClick ? 0 : undefined}
                  aria-label={onRowClick && rowLabel ? rowLabel(row) : undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={onRowClick ? (e) => handleKeyDown(e, row) : undefined}
                  className={cx(
                    rowHeight,
                    "border-b border-line-soft",
                    extra ?? "odd:bg-s1 even:bg-row-alt",
                    onRowClick &&
                      "cursor-pointer transition-colors duration-150 ease-out hover:bg-s2 focus-visible:-outline-offset-2",
                  )}
                >
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={cx(
                        "px-3 whitespace-nowrap text-text",
                        c.numeric && "text-right font-num tabular-nums",
                      )}
                    >
                      {c.cell(row)}
                    </td>
                  ))}
                </tr>
                {below !== null && (
                  <tr className="border-b border-line-soft bg-s1">
                    <td colSpan={columns.length} className="px-3 py-2 text-text">
                      {below}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
