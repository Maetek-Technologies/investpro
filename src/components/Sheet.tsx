import { useEffect, useId, useRef, type ReactNode } from "react";
import { useBackButton } from "../lib/backButton";
import { trapTab } from "../lib/keyboard";
import { cx } from "./cx";
import { IconButton } from "./IconButton";
import { CloseIcon } from "./icons";

export type SheetProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  /** Covers the whole screen instead of rising from the bottom. */
  full?: boolean;
  children: ReactNode;
};

/**
 * Phone panel (UI_SPEC §4.1): a modal over the screen. The content stays mounted while
 * closed, so what it shows keeps following events. Closed by the button, Esc or a tap
 * outside, or Android Back; focus goes back to the button that opened it.
 */
export function Sheet({ open, title, onClose, full = false, children }: SheetProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useBackButton(open, onClose);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    const sheet = panel.current;
    const target = sheet?.querySelector<HTMLElement>("input") ?? sheet;
    target?.focus();
    return () => {
      // Only when focus was lost with the sheet (a chosen link may have moved it).
      const active = document.activeElement;
      const lost = active === null || active === document.body || sheet?.contains(active);
      if (lost && opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [open]);

  return (
    <div
      hidden={!open}
      className={cx("fixed inset-0 z-40 flex-col justify-end bg-bg/80", open && "flex")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        role={open ? "dialog" : undefined}
        aria-modal={open ? "true" : undefined}
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.defaultPrevented) {
            e.preventDefault();
            onClose();
          } else if (panel.current) {
            trapTab(e, panel.current);
          }
        }}
        className={cx(
          "flex flex-col bg-s1 outline-none",
          full ? "h-full" : "max-h-[85%] rounded-t-lg border-t border-line",
        )}
      >
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-line pr-1 pl-4">
          <h2 id={titleId} className="text-[16px] font-semibold text-text">
            {title}
          </h2>
          <IconButton label={`Close ${title}`} icon={<CloseIcon />} onClick={onClose} />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}
