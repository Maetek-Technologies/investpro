import type { ComponentPropsWithRef } from "react";
import { cx } from "./cx";
import { INPUT_BASE } from "./inputStyles";
import { PhoneReason } from "./PhoneReason";

export type SelectOption = {
  value: string;
  label: string;
  /** Disabled options stay visible (UI_SPEC §5.4: disabled with a tooltip, not hidden). */
  disabled?: boolean;
  /** Tooltip explaining why the option is disabled. */
  title?: string;
};

export type SelectProps = Omit<ComponentPropsWithRef<"select">, "children"> & {
  options: readonly SelectOption[];
};

/**
 * The phone's text for disabled options (UI_SPEC §4.1): one line per reason, e.g.
 * "Unavailable: Stop, Stop limit. VWAP and TWAP work with market or limit orders only."
 */
export function unavailableLines(options: readonly SelectOption[]): string[] {
  const byReason = new Map<string, string[]>();
  for (const o of options) {
    if (!o.disabled || !o.title) continue;
    byReason.set(o.title, [...(byReason.get(o.title) ?? []), o.label]);
  }
  return [...byReason].map(([reason, labels]) => `Unavailable: ${labels.join(", ")}. ${reason}`);
}

/**
 * UI_SPEC §7 Select: a styled native `<select>`. Wrap it in `Field` for a label. A phone's
 * picker can't show the tooltip on a disabled option, so the reasons are written out under
 * the select there (`PhoneReason`).
 */
export function Select({ options, className, ...rest }: SelectProps) {
  return (
    <>
      <select className={cx(INPUT_BASE, "pr-8", className)} {...rest}>
        {options.map((o) => (
          <option
            key={o.value}
            value={o.value}
            disabled={o.disabled}
            title={o.title}
            className="bg-s1 text-text"
          >
            {o.label}
          </option>
        ))}
      </select>
      {unavailableLines(options).map((line) => (
        <PhoneReason key={line}>{line}</PhoneReason>
      ))}
    </>
  );
}
