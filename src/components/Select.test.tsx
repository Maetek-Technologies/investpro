import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Select, unavailableLines } from "./Select";

const OPTIONS = [
  { value: "LIMIT", label: "Limit" },
  { value: "MARKET", label: "Market" },
  { value: "STOP", label: "Stop", disabled: true, title: "Not allowed with this TIF" },
];

describe("Select", () => {
  it("renders options and reports changes", async () => {
    const onChange = vi.fn();
    render(
      <Select aria-label="Order type" options={OPTIONS} defaultValue="LIMIT" onChange={onChange} />,
    );
    const select = screen.getByRole("combobox", { name: "Order type" });
    expect(select).toHaveValue("LIMIT");
    await userEvent.selectOptions(select, "MARKET");
    expect(select).toHaveValue("MARKET");
    expect(onChange).toHaveBeenCalled();
  });

  it("keeps disabled options visible with a tooltip", () => {
    render(<Select aria-label="Order type" options={OPTIONS} />);
    const stop = screen.getByRole("option", { name: "Stop" });
    expect(stop).toBeDisabled();
    expect(stop).toHaveAttribute("title", "Not allowed with this TIF");
  });

  it("disabled state", () => {
    render(<Select aria-label="Order type" options={OPTIONS} disabled />);
    expect(screen.getByRole("combobox")).toBeDisabled();
  });

  it("writes the reasons out for a phone, one line per reason, hidden on desktop", () => {
    const opts = [
      ...OPTIONS,
      {
        value: "STOP_LIMIT",
        label: "Stop limit",
        disabled: true,
        title: "Not allowed with this TIF",
      },
      { value: "TRAIL", label: "Trailing", disabled: true, title: "Other reason." },
      { value: "X", label: "No reason given", disabled: true },
    ];
    expect(unavailableLines(opts)).toEqual([
      "Unavailable: Stop, Stop limit. Not allowed with this TIF",
      "Unavailable: Trailing. Other reason.",
    ]);
    render(<Select aria-label="Order type" options={opts} />);
    const line = screen.getByText("Unavailable: Trailing. Other reason.");
    expect(line.className).toContain("hidden");
    expect(line.className).toContain("max-md:block");
  });

  it("adds nothing when every option can be chosen", () => {
    const { container } = render(<Select aria-label="Side" options={OPTIONS.slice(0, 2)} />);
    expect(container.children).toHaveLength(1);
  });
});
