import type { ReactNode } from "react";

/**
 * Phone only (A1-04): a phone can't show a `title` tooltip, so the reason a control is
 * disabled is written out under it. Desktop keeps the tooltip and shows nothing here.
 */
export function PhoneReason({ children }: { children?: ReactNode }) {
  if (children === undefined || children === null || children === "") return null;
  return <p className="hidden text-[12px] text-text-2 max-md:block">{children}</p>;
}
