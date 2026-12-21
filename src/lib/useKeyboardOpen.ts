// Phone only (UI_SPEC §4.1, A2-03): is the on-screen keyboard up? Android shrinks the web
// view when it opens, so: a text field has focus and the view is well under the tallest it
// has been at this width. A rotation (new width) starts over; split screen alone doesn't
// count, because nothing is being typed.
import { useEffect, useState } from "react";

/** Below this share of the tallest height seen, the keyboard is taken to be up. */
export const KEYBOARD_RATIO = 0.8;

/**
 * How long a lost focus waits before it counts (A2-09). Tapping a button above the
 * keyboard moves focus off the field before the tap's mouseup and click; reacting at once
 * moves the layout (the bottom bar comes back) and the click lands on whatever is under
 * the finger now. The resize when the keyboard really goes still counts at once.
 */
export const BLUR_DELAY_MS = 400;

const NOT_TYPED = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** True when `el` brings up the keyboard. */
export function isTextField(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) return !NOT_TYPED.has(el.type);
  return el instanceof HTMLElement && el.isContentEditable === true;
}

export function useKeyboardOpen(enabled: boolean): boolean {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let width = window.innerWidth;
    let tallest = window.innerHeight;
    const check = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        tallest = window.innerHeight;
      }
      tallest = Math.max(tallest, window.innerHeight);
      setOpen(isTextField(document.activeElement) && window.innerHeight < tallest * KEYBOARD_RATIO);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(check, BLUR_DELAY_MS);
    };
    // Focus landing on a text field counts at once; on anything else (the tapped button),
    // like focus leaving, only after the delay.
    const focused = () => (isTextField(document.activeElement) ? check() : later());
    window.addEventListener("resize", check);
    document.addEventListener("focusin", focused);
    document.addEventListener("focusout", later);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", check);
      document.removeEventListener("focusin", focused);
      document.removeEventListener("focusout", later);
    };
  }, [enabled]);

  return enabled && open;
}
