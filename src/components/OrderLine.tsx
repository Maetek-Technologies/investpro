import { cx } from "./cx";
import { useIsPhone } from "../lib/useIsPhone";

/** An option (OSI) symbol inside a line of text: padded root, date, C/P, strike. */
const OSI = /([A-Z0-9]{1,6} *\d{6}[CP]\d{8})/;

/**
 * An order in one mono line, e.g. "BUY 2 TSLA  270117C00190000 LMT 4.20". Spaces are kept
 * exactly (CLAUDE.md rule 6). On a phone the line wraps, so the price is never cut off, but
 * an option symbol is never split over two lines.
 */
export function OrderLine({ text, className }: { text: string; className?: string }) {
  const phone = useIsPhone();
  if (!phone) {
    return <span className={cx("font-num whitespace-pre tabular-nums", className)}>{text}</span>;
  }
  return (
    <span className={cx("min-w-0 font-num whitespace-pre-wrap tabular-nums", className)}>
      {text.split(OSI).map((part, i) =>
        // With one capture group, every odd part is a symbol.
        i % 2 === 1 ? (
          <span key={i} className="whitespace-pre">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </span>
  );
}
