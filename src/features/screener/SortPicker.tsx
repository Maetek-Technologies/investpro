// "Sort by" in the screener builder: the screener's first sort (field + direction). It is
// saved with the screener and used on the next Run; clicking a results header also sets it.
import { useId } from "react";
import { Field, Select } from "../../components";
import type { ScreenerSort } from "../../lib/types";
import { isLogoField } from "./cellFormat";
import type { CatalogInfo } from "./model";

export const NO_SORT = "";

/** The sort a new screener starts with: Market Cap, largest first (when the catalog has it). */
export function defaultSorts(info: CatalogInfo): ScreenerSort[] {
  return info.byName.has("market_cap")
    ? [{ field: { name: "market_cap" }, direction: "DESC" }]
    : [];
}

export function sortLabel(s: ScreenerSort, info: CatalogInfo): string {
  const field = info.byName.get(s.field.name);
  const name = field?.displayName ?? s.field.name;
  return `${name}, ${s.direction === "ASC" ? "ascending" : "descending"}`;
}

export type SortPickerProps = {
  info: CatalogInfo;
  sorts: readonly ScreenerSort[];
  onChange: (sorts: ScreenerSort[]) => void;
  disabled?: boolean;
};

export function SortPicker({ info, sorts, onChange, disabled }: SortPickerProps) {
  const fieldId = useId();
  const dirId = useId();
  const primary = sorts[0];
  const name = primary?.field.name ?? NO_SORT;
  const direction = primary?.direction ?? "DESC";

  const fieldOptions = [
    { value: NO_SORT, label: "No sort" },
    ...info.fields
      .filter((f) => !isLogoField(f.name))
      .map((f) => ({ value: f.name, label: f.displayName })),
  ];
  // A sort on a field the catalog no longer lists still shows (Rust will reject it on Run).
  if (name !== NO_SORT && !info.byName.has(name)) {
    fieldOptions.push({ value: name, label: name });
  }

  return (
    <div className="flex flex-wrap items-end gap-3" role="group" aria-label="Sort">
      <Field label="Sort by" id={fieldId} className="w-56 max-md:w-full">
        <Select
          value={name}
          disabled={disabled}
          options={fieldOptions}
          onChange={(e) => {
            const next = e.target.value;
            // A new field starts from its default period/lookback.
            onChange(next === NO_SORT ? [] : [{ field: { name: next }, direction }]);
          }}
        />
      </Field>
      <Field label="Order" id={dirId} className="w-56 max-md:w-full">
        <Select
          value={direction}
          disabled={disabled || name === NO_SORT}
          options={[
            { value: "DESC", label: "Descending (largest first)" },
            { value: "ASC", label: "Ascending (smallest first)" },
          ]}
          onChange={(e) => {
            if (!primary) return;
            const dir = e.target.value === "ASC" ? "ASC" : "DESC";
            onChange([{ ...primary, direction: dir }, ...sorts.slice(1)]);
          }}
        />
      </Field>
    </div>
  );
}
