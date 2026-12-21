// Watchlist table (UI_SPEC §5.6): SYMBOL, LAST, CHG, CHG %, BID, ASK, VOLUME, row actions
// "Trade" and "Remove". Live prices come from the quote poller via useQuotes. Trade opens
// the order ticket with the symbol, side Buy (Pro), or the Guided trade (Guided), the same
// way as the instrument page's Buy; it never sends anything.
import { Link, useNavigate } from "react-router-dom";
import {
  Button,
  Change,
  DataTable,
  decimalSign,
  PhoneReason,
  Price,
  TAP_TARGET,
  type DataTableColumn,
} from "../../components";
import { cx } from "../../components/cx";
import { fmtPctRaw, fmtQty } from "../../lib/format";
import type { Instrument, MarketDataSnapshot, WatchlistItemEntry } from "../../lib/types";
import { useQuotes } from "../../lib/useQuotes";
import { instrumentPath } from "../market/instrument";
import { useTicketStore } from "../orders/useTicketStore";
import { useMode } from "../shell/modeStore";
import { guidedUnavailable } from "../trade/availability";
import { itemInstrumentIds } from "./queries";

/** Trade can't open anything without the instrument's details. */
export const TRADE_NO_INSTRUMENT = "This symbol's details didn't load.";

const DASH = "—";

export type WatchlistRow = { item: WatchlistItemEntry; snapshot: MarketDataSnapshot | undefined };

/** Pairs each item with its live snapshot. `owner` is the quote subscription key. */
export function useWatchlistRows(
  owner: string,
  items: readonly WatchlistItemEntry[],
): WatchlistRow[] {
  const quotes = useQuotes(owner, itemInstrumentIds(items));
  const byId = new Map(quotes.map((q) => [q.instrumentId, q.snapshot]));
  return items.map((item) => ({
    item,
    snapshot: item.instrument ? byId.get(item.instrument.id) : undefined,
  }));
}

export function rowSymbol(item: WatchlistItemEntry): string {
  return item.instrument?.symbol ?? DASH;
}

/** OSI symbols keep their exact spacing: monospace, `white-space: pre` (CLAUDE.md rule 6). */
export function SymbolCell({ item }: { item: WatchlistItemEntry }) {
  const symbol = rowSymbol(item);
  const cls = "font-num font-semibold whitespace-pre text-text tabular-nums";
  if (!item.instrument) return <span className={cls}>{symbol}</span>;
  return (
    <Link
      to={instrumentPath(item.instrument.id)}
      className={cx(cls, "hover:underline", TAP_TARGET)}
    >
      {symbol}
    </Link>
  );
}

export function PriceOrDash({ value }: { value: string | null | undefined }) {
  return value ? <Price value={value} /> : <span className="font-num">{DASH}</span>;
}

/** Signed, coloured percent that is already a percent ("0.9707" → "+0.97%"). */
export function PctChange({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="font-num">{DASH}</span>;
  const sign = decimalSign(value);
  const tone =
    sign === "positive" ? "text-gain" : sign === "negative" ? "text-loss" : "text-text-2";
  return (
    <span data-sign={sign} className={cx("font-num tabular-nums", tone)}>
      {fmtPctRaw(value)}
    </span>
  );
}

function volume(s: MarketDataSnapshot | undefined): string {
  const v = s?.session.cumulative_volume ?? s?.cumulative_volume;
  return v === null || v === undefined ? DASH : fmtQty(String(v));
}

export type WatchlistTableProps = {
  watchlistName: string;
  rows: readonly WatchlistRow[];
  onRemove: (item: WatchlistItemEntry) => void;
  /** Item id whose removal is in flight (its button is disabled). */
  removingId?: string;
};

export function WatchlistTable({ watchlistName, rows, onRemove, removingId }: WatchlistTableProps) {
  const guided = useMode() === "guided";
  const openTicket = useTicketStore((s) => s.openTicket);
  const navigate = useNavigate();
  const tradeReason = (inst: Instrument | null | undefined): string | null =>
    !inst ? TRADE_NO_INSTRUMENT : guided ? guidedUnavailable(inst) : null;
  const trade = (inst: Instrument) => {
    if (guided) {
      navigate(`/trade/${encodeURIComponent(inst.id)}?side=buy`);
      return;
    }
    openTicket({ symbol: inst.symbol, instrumentId: inst.id, instrument: inst, side: "BUY" });
    navigate("/orders");
  };
  const columns: DataTableColumn<WatchlistRow>[] = [
    { key: "symbol", header: "Symbol", cell: (r) => <SymbolCell item={r.item} /> },
    {
      key: "last",
      header: "Last",
      numeric: true,
      cell: (r) => <PriceOrDash value={r.snapshot?.last_trade?.price} />,
    },
    {
      key: "chg",
      header: "Chg",
      numeric: true,
      cell: (r) =>
        r.snapshot?.session.change ? (
          <Change value={r.snapshot.session.change} format="price" />
        ) : (
          DASH
        ),
    },
    {
      key: "chgPct",
      header: "Chg %",
      numeric: true,
      cell: (r) => <PctChange value={r.snapshot?.session.change_percent} />,
    },
    {
      key: "bid",
      header: "Bid",
      numeric: true,
      cell: (r) => <PriceOrDash value={r.snapshot?.last_quote?.bid} />,
    },
    {
      key: "ask",
      header: "Ask",
      numeric: true,
      cell: (r) => <PriceOrDash value={r.snapshot?.last_quote?.ask} />,
    },
    { key: "volume", header: "Volume", numeric: true, cell: (r) => volume(r.snapshot) },
    {
      key: "actions",
      header: "Actions",
      headerHidden: true,
      width: "170px",
      cell: (r) => {
        const symbol = rowSymbol(r.item);
        const inst = r.item.instrument;
        const reason = tradeReason(inst);
        return (
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              size="sm"
              disabled={reason !== null}
              title={reason ?? undefined}
              aria-label={`Trade ${symbol}`}
              onClick={() => inst && reason === null && trade(inst)}
            >
              Trade
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={removingId === r.item.id}
              aria-label={`Remove ${symbol}`}
              onClick={() => onRemove(r.item)}
            >
              Remove
            </Button>
            {reason && (
              <div className="hidden basis-full text-right max-md:block">
                <PhoneReason>{reason}</PhoneReason>
              </div>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(r) => r.item.id}
      density="comfortable"
      caption={`Watchlist ${watchlistName}`}
    />
  );
}
