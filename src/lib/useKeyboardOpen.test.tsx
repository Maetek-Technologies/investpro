import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { isTextField, useKeyboardOpen } from "./useKeyboardOpen";

function Probe({ enabled = true }: { enabled?: boolean }) {
  const open = useKeyboardOpen(enabled);
  return (
    <div>
      <p data-testid="state">{open ? "up" : "down"}</p>
      <input aria-label="Price" inputMode="decimal" />
      <input aria-label="Extended hours" type="checkbox" />
    </div>
  );
}

const size = (w: number, h: number) =>
  act(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: w });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: h });
    window.dispatchEvent(new Event("resize"));
  });

const state = () => screen.getByTestId("state").textContent;

describe("useKeyboardOpen", () => {
  afterEach(() => size(1024, 768));

  it("is up only while a text field has focus and the view has shrunk", () => {
    size(360, 755);
    render(<Probe />);
    act(() => screen.getByLabelText("Price").focus());
    expect(state()).toBe("down");
    size(360, 453); // the keyboard opens
    expect(state()).toBe("up");
    size(360, 755); // Back hides the keyboard; focus stays
    expect(state()).toBe("down");
    size(360, 453);
    act(() => screen.getByLabelText("Price").blur());
    expect(state()).toBe("down");
  });

  it("a shorter view with nothing being typed (split screen) is not the keyboard", () => {
    size(360, 755);
    render(<Probe />);
    act(() => screen.getByLabelText("Extended hours").focus());
    size(360, 400);
    expect(state()).toBe("down");
  });

  it("a rotation starts over, and it is off on desktop", () => {
    size(360, 755);
    const { unmount } = render(<Probe />);
    size(755, 360); // landscape: shorter, but a new width
    act(() => screen.getByLabelText("Price").focus());
    expect(state()).toBe("down");
    unmount();
    size(360, 755);
    render(<Probe enabled={false} />);
    act(() => screen.getByLabelText("Price").focus());
    size(360, 300);
    expect(state()).toBe("down");
  });

  it("knows which fields bring up the keyboard", () => {
    const input = (type: string) => Object.assign(document.createElement("input"), { type });
    expect(isTextField(input("text"))).toBe(true);
    expect(isTextField(input("search"))).toBe(true);
    expect(isTextField(input("datetime-local"))).toBe(true);
    expect(isTextField(input("checkbox"))).toBe(false);
    expect(isTextField(document.createElement("textarea"))).toBe(true);
    expect(isTextField(document.createElement("select"))).toBe(false);
    expect(isTextField(null)).toBe(false);
  });
});
