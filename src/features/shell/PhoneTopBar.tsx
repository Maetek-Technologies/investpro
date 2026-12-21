import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Sheet } from "../../components";
import { instrumentPath } from "../market/instrument";
import { SearchBox } from "../market/SearchBox";
import { CancelAllButton } from "../orders/CancelAllButton";
import { AccountPicker } from "./AccountPicker";
import { LiveToggle } from "./LiveToggle";
import { MarketStatus } from "./MarketStatus";
import { ModeChip, PracticeChip, RealMoneyChip } from "./ModeChips";
import { useGuidedPractice } from "./modeStore";
import { PollerStatuses, useConnectionStatus } from "./StatusBar";

const iconButton =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-sm border border-line bg-s2 text-text-2";

type Panel = "status" | "search";

/**
 * Phone top bar (UI_SPEC §4.1). The live-trading switch and Cancel all are always visible;
 * account, mode, market and connection are behind the status button, whose dot is the
 * connection's.
 */
export function PhoneTopBar() {
  const practice = useGuidedPractice();
  const status = useConnectionStatus();
  const navigate = useNavigate();
  // A panel belongs to the page it was opened on: going anywhere else closes it.
  const page = useLocation().key;
  const [opened, setOpened] = useState<{ panel: Panel; page: string } | null>(null);
  const panel = opened?.page === page ? opened.panel : null;
  const open = (next: Panel) => setOpened({ panel: next, page });
  const close = () => setOpened(null);

  return (
    <header className="flex h-16 shrink-0 items-center gap-1.5 border-b border-line bg-s1 px-2">
      <button
        type="button"
        aria-label={`Account and status. ${status.label}`}
        aria-haspopup="dialog"
        aria-expanded={panel === "status"}
        onClick={() => open("status")}
        className={iconButton}
      >
        <span aria-hidden="true" className={`h-3 w-3 rounded-pill ${status.dotClass}`} />
      </button>
      <button
        type="button"
        aria-label="Search symbols"
        aria-haspopup="dialog"
        aria-expanded={panel === "search"}
        onClick={() => open("search")}
        className={iconButton}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className="h-5 w-5 fill-none stroke-current stroke-2"
        >
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="M13 13l4.5 4.5" strokeLinecap="round" />
        </svg>
      </button>

      <div className="ml-auto flex min-w-0 items-center gap-1.5">
        <PracticeChip />
        {!practice && <LiveToggle />}
        <CancelAllButton />
      </div>

      <Sheet open={panel === "status"} title="Account and status" onClose={close}>
        <div className="flex flex-col items-start gap-4">
          <AccountPicker />
          <div className="flex flex-wrap items-center gap-2">
            <ModeChip />
            <RealMoneyChip />
            <MarketStatus />
          </div>
          <div className="flex flex-col gap-2 text-[13px] text-muted">
            <PollerStatuses status={status} />
          </div>
        </div>
      </Sheet>

      <Sheet open={panel === "search"} title="Search" onClose={close} full>
        <SearchBox
          className="w-full"
          globalShortcut={false}
          placeholder="Symbol or name"
          onSelect={(inst) => {
            close();
            navigate(instrumentPath(inst.id));
          }}
        />
      </Sheet>
    </header>
  );
}
