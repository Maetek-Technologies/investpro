import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tile, type TileTone } from "./Tile";

describe("Tile", () => {
  it("renders label, value (mono) and sub-line", () => {
    render(<Tile label="Net liquidation" value="$148,203.17" sub="Reg T · 2× margin" />);
    expect(screen.getByText("Net liquidation")).toBeInTheDocument();
    expect(screen.getByText("$148,203.17").className).toContain("font-num");
    expect(screen.getByText("Reg T · 2× margin")).toBeInTheDocument();
  });

  it("omits sub when not given", () => {
    const { container } = render(<Tile label="Margin used" value="—" />);
    expect(container.firstElementChild?.children).toHaveLength(2);
  });

  it.each<[TileTone, string]>([
    ["neutral", "text-text"],
    ["gain", "text-gain"],
    ["loss", "text-loss"],
    ["live", "text-live"],
  ])("tone %s colours the value", (tone, cls) => {
    render(<Tile label="L" value="V" tone={tone} />);
    expect(screen.getByText("V").className).toContain(cls);
  });

  it("is a row on a phone: label and sub on the left, the value right and never split", () => {
    const { container } = render(
      <Tile label="Net liquidation" value="$12,500,000.00" sub="Reg T · 2× margin" />,
    );
    const tile = container.firstElementChild as HTMLElement;
    expect(tile.className).toMatch(/max-md:grid\b/);
    expect(tile.className).toContain("max-md:min-w-0");
    const value = screen.getByText("$12,500,000.00");
    expect(value.className).toContain("max-md:whitespace-nowrap");
    expect(value.className).toContain("max-md:col-start-2");
    expect(screen.getByText("Reg T · 2× margin").className).toContain("max-md:col-start-1");
  });
});
