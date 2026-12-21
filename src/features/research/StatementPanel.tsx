import { DataTable, EmptyState, ErrorState, type DataTableColumn } from "../../components";
import { PhoneReason } from "../../components/PhoneReason";
import { cx } from "../../components/cx";
import { useIsPhone } from "../../lib/useIsPhone";
import { toAppError, type StatementKind } from "../../lib/types";
import { LoadMore, PanelSkeleton } from "./PanelStates";
import { useStatements } from "./queries";
import {
  STATEMENT_TITLES,
  filedLine,
  formatLine,
  periodLabel,
  statementRows,
  type LineDef,
} from "./statements";

/**
 * Income statement / balance sheet / cash flow (UI_SPEC §5.6): one row per line item,
 * one right-aligned mono column per period (newest first). "Show older periods" loads
 * the next 8 periods.
 */
export function StatementPanel({
  instrumentId,
  kind,
}: {
  instrumentId: string;
  kind: StatementKind;
}) {
  const q = useStatements(instrumentId, kind);
  const phone = useIsPhone();
  const title = STATEMENT_TITLES[kind];
  if (q.isPending) return <PanelSkeleton label={`Loading ${title.toLowerCase()}`} rows={8} />;
  if (q.isError && !q.data) {
    return <ErrorState error={toAppError(q.error)} onRetry={() => void q.refetch()} />;
  }
  const periods = q.data.pages.flatMap((p) => p.items);
  if (periods.length === 0) {
    return (
      <EmptyState text={`ClearStreet has no ${title.toLowerCase()} data for this instrument.`} />
    );
  }
  const currency = periods[0]?.reported_currency ?? "USD";
  const rows = statementRows(kind, periods);

  const columns: DataTableColumn<LineDef>[] = [
    {
      key: "line",
      header: "Line item",
      width: "280px",
      cell: (l) => <span className={cx(l.strong && "font-semibold text-text")}>{l.label}</span>,
    },
    ...periods.map((p, i): DataTableColumn<LineDef> => ({
      key: `${p.year}-${p.period}-${p.period_type}-${i}`,
      // A phone has no hover, and a non-string header would be drawn as a control above
      // the cards; the filing dates are written out under the note instead.
      header: phone ? (
        periodLabel(p)
      ) : (
        <span title={`Filed ${p.filing_date}`}>{periodLabel(p)}</span>
      ),
      numeric: true,
      cell: (l) => (
        <span className={cx(l.strong && "font-semibold text-text")}>
          {formatLine(p.values[l.key], l.format ?? "money", p.reported_currency)}
        </span>
      ),
    })),
  ];

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">
        Amounts in {currency} · newest period first · from company filings
      </p>
      <PhoneReason>{filedLine(periods)}</PhoneReason>
      <DataTable
        caption={`${title} by period, amounts in ${currency}`}
        columns={columns}
        rows={rows}
        rowKey={(l) => l.key}
      />
      {q.isFetchNextPageError && (
        <ErrorState error={toAppError(q.error)} onRetry={() => void q.fetchNextPage()} />
      )}
      {q.hasNextPage && !q.isFetchNextPageError && (
        <LoadMore
          label="Show older periods"
          loading={q.isFetchingNextPage}
          onClick={() => void q.fetchNextPage()}
        />
      )}
    </div>
  );
}
