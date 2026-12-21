import { useSyncExternalStore } from "react";

/** Below Tailwind's `md` (768 px) the phone layout is used (UI_SPEC §4.1). */
export const PHONE_QUERY = "(max-width: 767.98px)";

const query = () =>
  typeof window.matchMedia === "function" ? window.matchMedia(PHONE_QUERY) : null;

function subscribe(onChange: () => void): () => void {
  const mql = query();
  mql?.addEventListener("change", onChange);
  return () => mql?.removeEventListener("change", onChange);
}

/** True in the phone layout. Never true on desktop: its window is at least 1280 px wide. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => query()?.matches ?? false);
}
