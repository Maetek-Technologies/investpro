import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OrderLine } from "./OrderLine";

const TEXT = "BUY 100 TSLA  270117C00190000 LMT 182.50";

const setPhone = (matches: boolean) =>
  vi.stubGlobal("matchMedia", () => ({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));

afterEach(() => vi.unstubAllGlobals());

describe("OrderLine", () => {
  it("wraps on a phone, keeping the text exact and the option symbol whole", () => {
    setPhone(true);
    const { container } = render(<OrderLine text={TEXT} />);
    expect(container.textContent).toBe(TEXT);
    expect(container.firstElementChild).toHaveClass("whitespace-pre-wrap");
    const symbol = screen.getByText(
      (_, el) => el?.textContent === "TSLA  270117C00190000" && el.children.length === 0,
    );
    expect(symbol).toHaveClass("whitespace-pre");
  });

  it("doesn't split a stock order", () => {
    setPhone(true);
    const { container } = render(<OrderLine text="SELL 5 AAPL MKT" />);
    expect(container.textContent).toBe("SELL 5 AAPL MKT");
    expect(container.firstElementChild?.children).toHaveLength(0);
  });

  it("is one unwrapped line on desktop", () => {
    setPhone(false);
    render(<OrderLine text={TEXT} />);
    expect(screen.getByText(/LMT 182\.50$/)).toHaveClass("whitespace-pre");
  });
});
