// First run (UI_SPEC §10.2): in Guided mode, after the first `connected` session with no
// saved profile (`profile_get` → null), open `/welcome` once per app run. The safety tour
// (§6.4) waits until that check is done and the user has left `/welcome`.
//
// Android does the same since A5-01 (user decision 2026-12-21; D-A5 ended).
//
// "Skip for now" saves nothing: Today shows "Finish your plan" while `plan_get` has no
// accepted plan (`needsPlan` in ../plan/queries.ts).
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { create } from "zustand";
import { profileGet } from "../../lib/ipc";
import { useModeStore } from "../shell/modeStore";
import { useSessionStore } from "../shell/sessionStore";

type FirstRunStore = {
  /** The profile check has run (or failed) in this app run. */
  checked: boolean;
  /** The welcome flow is on screen. */
  inWelcome: boolean;
  setChecked: () => void;
  setInWelcome: (on: boolean) => void;
  reset: () => void;
};

export const useFirstRunStore = create<FirstRunStore>((set) => ({
  checked: false,
  inWelcome: false,
  setChecked: () => set({ checked: true }),
  setInWelcome: (inWelcome) => set({ inWelcome }),
  reset: () => set({ checked: false, inWelcome: false }),
}));

/** True while the safety tour should wait for the first-run flow (Guided only). */
export function useFirstRunHoldsTour(): boolean {
  const guided = useModeStore((s) => s.state?.mode === "guided");
  const checked = useFirstRunStore((s) => s.checked);
  const inWelcome = useFirstRunStore((s) => s.inWelcome);
  return guided && (!checked || inWelcome);
}

/** Mount once inside the shell: sends a new user to `/welcome`. */
export function useFirstRunRedirect(): void {
  const navigate = useNavigate();
  const guided = useModeStore((s) => s.state?.mode === "guided");
  const connected = useSessionStore((s) => s.session?.state === "connected");
  const checked = useFirstRunStore((s) => s.checked);
  const setChecked = useFirstRunStore((s) => s.setChecked);
  const setInWelcome = useFirstRunStore((s) => s.setInWelcome);

  useEffect(() => {
    if (!guided || !connected || checked) return;
    let active = true;
    void Promise.resolve()
      .then(() => profileGet())
      .then((profile) => {
        if (!active) return;
        // Held before the move: in the render where `checked` turns true, `/welcome` hasn't
        // mounted yet, and the tour would open over it.
        if (profile === null) setInWelcome(true);
        setChecked();
        if (profile === null) navigate("/welcome", { replace: true });
      })
      .catch(() => {
        // Can't tell: don't force the flow; the user can still reach `/plan`.
        if (active) setChecked();
      });
    return () => {
      active = false;
    };
  }, [guided, connected, checked, setChecked, setInWelcome, navigate]);
}
