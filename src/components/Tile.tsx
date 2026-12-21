import type { ReactNode } from "react";
import { cx } from "./cx";

export type TileTone = "neutral" | "gain" | "loss" | "live";

export type TileProps = {
  /** Caps label, e.g. "NET LIQUIDATION". */
  label: ReactNode;
  /** Formatted value (string or e.g. `<Change />`). Figure L: mono 24 / 600. */
  value: ReactNode;
  /** Sub-line, e.g. "+0.82% today" or "Reg T · 2× margin". */
  sub?: ReactNode;
  /** Value colour. Callers must still show a sign/arrow for gain/loss (UI_SPEC §1). */
  tone?: TileTone;
  className?: string;
};

const TONE: Record<TileTone, string> = {
  neutral: "text-text",
  gain: "text-gain",
  loss: "text-loss",
  live: "text-live",
};

/**
 * UI_SPEC §7 Tile: dashboard figure tile. On a phone (§4.1) it is a row: label and sub-line
 * on the left, the value on the right on one line (a figure is never split).
 */
export function Tile({ label, value, sub, tone = "neutral", className }: TileProps) {
  return (
    <div
      data-tone={tone}
      className={cx(
        "flex min-w-[200px] flex-col gap-2 rounded-md border border-line bg-s1 p-4",
        "max-md:grid max-md:min-w-0 max-md:grid-cols-[1fr_auto] max-md:items-center max-md:gap-x-3 max-md:gap-y-0.5 max-md:px-3 max-md:py-2.5",
        className,
      )}
    >
      <div className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase max-md:col-start-1 max-md:row-start-1">
        {label}
      </div>
      <div
        className={cx(
          "font-num text-[24px] leading-7 font-semibold tabular-nums",
          "max-md:col-start-2 max-md:row-start-1 max-md:text-right max-md:text-[18px] max-md:whitespace-nowrap",
          sub !== undefined && "max-md:row-span-2",
          TONE[tone],
        )}
      >
        {value}
      </div>
      {sub !== undefined && (
        <div className="text-[12px] text-muted max-md:col-start-1 max-md:row-start-2">{sub}</div>
      )}
    </div>
  );
}
