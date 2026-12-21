// Android Back for modals (ANDROID_PLAN A1-04): Back closes the open sheet or dialog, then
// goes back a page, then leaves the app. The last two are Tauri's default, which applies
// only while no listener is registered, so the listener exists only while a modal is open.
import { onBackButtonPress } from "@tauri-apps/api/app";
import type { PluginListener } from "@tauri-apps/api/core";
import { useEffect, useRef } from "react";
import { isAndroid } from "./isAndroid";

type Entry = { onBack: () => void };

/** Open modals, the most recent last. Back goes to the last one only. */
const stack: Entry[] = [];
let handle: PluginListener | null = null;
// Register and unregister one after the other, so there is never more than one listener.
let chain: Promise<void> = Promise.resolve();

function sync(): void {
  chain = chain
    .then(async () => {
      const want = stack.length > 0;
      if (want && !handle) {
        handle = await onBackButtonPress(() => stack[stack.length - 1]?.onBack());
      } else if (!want && handle) {
        const old = handle;
        handle = null;
        await old.unregister();
      }
    })
    // Without the listener Back keeps Tauri's default; nothing else to do.
    .catch(() => undefined);
}

/**
 * While `active`, Android Back calls `onBack` (only for the most recently opened modal)
 * instead of going back a page. Does nothing on desktop.
 */
export function useBackButton(active: boolean, onBack: () => void): void {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (!active || !isAndroid()) return;
    const entry: Entry = { onBack: () => latest.current() };
    stack.push(entry);
    sync();
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      sync();
    };
  }, [active]);
}

/** Tests only: wait for pending register/unregister calls. */
export function settledForTests(): Promise<void> {
  return chain;
}
