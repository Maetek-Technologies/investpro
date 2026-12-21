import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const unregister = vi.fn(() => Promise.resolve());
let pressed: (() => void) | null = null;
const onBackButtonPress = vi.fn((handler: () => void) => {
  pressed = handler;
  return Promise.resolve({ unregister });
});
vi.mock("@tauri-apps/api/app", () => ({
  onBackButtonPress: (handler: () => void) => onBackButtonPress(handler),
}));
let android = true;
vi.mock("./isAndroid", () => ({ isAndroid: () => android }));

const { useBackButton, settledForTests } = await import("./backButton");

function Modal({ open, onBack }: { open: boolean; onBack: () => void }) {
  useBackButton(open, onBack);
  return null;
}

async function settle() {
  await act(async () => {
    await settledForTests();
  });
}

describe("useBackButton (A1-04)", () => {
  beforeEach(() => {
    android = true;
    pressed = null;
    onBackButtonPress.mockClear();
    unregister.mockClear();
  });

  it("takes Back only while a modal is open, so Tauri's default applies otherwise", async () => {
    const onBack = vi.fn();
    const view = render(<Modal open={false} onBack={onBack} />);
    await settle();
    expect(onBackButtonPress).not.toHaveBeenCalled();

    view.rerender(<Modal open onBack={onBack} />);
    await settle();
    expect(onBackButtonPress).toHaveBeenCalledTimes(1);
    pressed?.();
    expect(onBack).toHaveBeenCalledTimes(1);

    view.rerender(<Modal open={false} onBack={onBack} />);
    await settle();
    expect(unregister).toHaveBeenCalledTimes(1);
  });

  it("closes only the most recently opened modal, with one listener for all", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const view = render(
      <>
        <Modal open onBack={first} />
        <Modal open onBack={second} />
      </>,
    );
    await settle();
    expect(onBackButtonPress).toHaveBeenCalledTimes(1);
    pressed?.();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();

    view.rerender(
      <>
        <Modal open onBack={first} />
        <Modal open={false} onBack={second} />
      </>,
    );
    await settle();
    expect(unregister).not.toHaveBeenCalled();
    pressed?.();
    expect(first).toHaveBeenCalledTimes(1);

    view.unmount();
    await settle();
    expect(unregister).toHaveBeenCalledTimes(1);
  });

  it("uses the latest handler without re-registering", async () => {
    const a = vi.fn();
    const b = vi.fn();
    const view = render(<Modal open onBack={a} />);
    await settle();
    view.rerender(<Modal open onBack={b} />);
    await settle();
    pressed?.();
    expect(b).toHaveBeenCalledTimes(1);
    expect(a).not.toHaveBeenCalled();
    expect(onBackButtonPress).toHaveBeenCalledTimes(1);
    view.unmount();
    await settle();
  });

  it("does nothing on desktop", async () => {
    android = false;
    const view = render(<Modal open onBack={vi.fn()} />);
    await settle();
    expect(onBackButtonPress).not.toHaveBeenCalled();
    view.unmount();
  });
});
