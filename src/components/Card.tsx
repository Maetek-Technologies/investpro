import { useId, type HTMLAttributes, type ReactNode } from "react";
import { cx } from "./cx";
import { TriangleDownIcon } from "./icons";

export type CardProps = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  /** Section title (15 / 600). Also the card's accessible name. */
  title?: ReactNode;
  /** Header-right controls (buttons, Segmented, LastUpdated…). */
  actions?: ReactNode;
  /** Remove body padding (e.g. a DataTable that runs edge to edge). */
  flush?: boolean;
  /**
   * Makes the card collapsible: the title becomes a disclosure button (`aria-expanded`)
   * that calls this. The body stays mounted while collapsed (hidden), so nothing in it
   * loses its state.
   */
  onToggleCollapsed?: () => void;
  /** Collapsed state of a collapsible card. */
  collapsed?: boolean;
  /** Shown after the title while collapsed (e.g. "3 filters · Sorted by Price"). */
  collapsedSummary?: ReactNode;
};

/** UI_SPEC §7 Card: `--s1` panel, `--line` border, `--r-md` radius. */
export function Card({
  title,
  actions,
  flush = false,
  onToggleCollapsed,
  collapsed = false,
  collapsedSummary,
  children,
  className,
  ...rest
}: CardProps) {
  const titleId = useId();
  const bodyId = useId();
  const hasHeader = title !== undefined || actions !== undefined;
  const collapsible = onToggleCollapsed !== undefined && title !== undefined;
  const isCollapsed = collapsible && collapsed;
  return (
    <section
      aria-labelledby={title !== undefined ? titleId : undefined}
      className={cx("flex min-w-0 flex-col rounded-md border border-line bg-s1", className)}
      {...rest}
    >
      {hasHeader && (
        <header
          className={cx(
            "flex min-h-12 items-center justify-between gap-3 px-4 py-2 max-md:flex-wrap",
            !isCollapsed && "border-b border-line-soft",
          )}
        >
          {title !== undefined ? (
            <div className="flex min-w-0 items-center gap-3">
              <h2 id={titleId} className="text-[15px] font-semibold text-text">
                {collapsible ? (
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    aria-controls={bodyId}
                    onClick={onToggleCollapsed}
                    className="inline-flex items-center gap-2 rounded-sm text-left hover:text-text-2 max-md:min-h-12"
                  >
                    <TriangleDownIcon
                      size={10}
                      className={cx(
                        "shrink-0 text-muted transition-transform duration-150 ease-out",
                        isCollapsed && "-rotate-90",
                      )}
                    />
                    {title}
                  </button>
                ) : (
                  title
                )}
              </h2>
              {isCollapsed && collapsedSummary !== undefined && (
                <span className="truncate text-[12px] text-muted" data-testid="card-summary">
                  {collapsedSummary}
                </span>
              )}
            </div>
          ) : (
            <span />
          )}
          {actions && (
            <div className="flex shrink-0 items-center gap-2 max-md:max-w-full max-md:shrink max-md:flex-wrap">
              {actions}
            </div>
          )}
        </header>
      )}
      <div id={bodyId} hidden={isCollapsed} className={cx("min-w-0 flex-1", !flush && "p-4")}>
        {children}
      </div>
    </section>
  );
}
