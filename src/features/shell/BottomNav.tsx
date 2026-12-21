import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Sheet } from "../../components";
import { cx } from "../../components/cx";
import { COACH_COPY } from "../coach/copy";
import { useAvailableUpdate, useUpdateAvailableEvent } from "../settings/availableUpdate";
import { UPDATES_ANCHOR } from "../settings/UpdateNotice";
import { useOmniStore } from "../omni/omniStore";
import { useGuidedPractice, useMode } from "./modeStore";
import {
  GUIDED_PRIMARY_ITEMS,
  guidedSecondaryItems,
  PRIMARY_ITEMS,
  SECONDARY_ITEMS,
} from "./SideNav";

/** Links in the bar itself; the rest are under "More" (UI_SPEC §4.1). */
export const BAR_COUNT = 4;

/** A4-02: the phone has no status bar, so a newer version shows under "More". */
export const MORE_UPDATE_LABEL = "More, update available";
export const updateRow = (version: string) => `Update available: InvestPro ${version}`;

const tab = "flex h-14 w-full items-center justify-center px-1 text-[12px]";
const look = (active: boolean) =>
  active ? "bg-s3 font-semibold text-text" : "font-medium text-text-2";

/** Phone navigation: the first four side-nav items, then "More" with everything else. */
export function BottomNav() {
  const guided = useMode() === "guided";
  const practice = useGuidedPractice();
  const { pathname, key: page } = useLocation();
  // "More" belongs to the page it was opened on: going anywhere else closes it.
  const [moreOn, setMoreOn] = useState<string | null>(null);
  const more = moreOn === page;
  const setDockOpen = useOmniStore((s) => s.setOpen);
  useUpdateAvailableEvent();
  const offer = useAvailableUpdate().data;
  const update = offer?.available && offer.version ? offer.version : null;
  // The dock covers the page on a phone, so choosing a page closes it.
  const leave = () => {
    setMoreOn(null);
    setDockOpen(false);
  };

  const primary = guided ? GUIDED_PRIMARY_ITEMS : PRIMARY_ITEMS;
  const bar = primary.slice(0, BAR_COUNT);
  const rest = [
    ...primary.slice(BAR_COUNT),
    ...(guided ? guidedSecondaryItems(practice) : SECONDARY_ITEMS),
  ];
  const inRest = rest.some((i) => pathname === i.to || pathname.startsWith(`${i.to}/`));

  return (
    <>
      <nav aria-label="Primary" className="shrink-0 border-t border-line bg-s1">
        <ul className="flex">
          {bar.map((item) => (
            <li key={item.to} className="min-w-0 flex-1">
              <NavLink
                to={item.to}
                onClick={leave}
                className={({ isActive }) => cx(tab, look(isActive))}
              >
                {item.label}
              </NavLink>
            </li>
          ))}
          <li className="min-w-0 flex-1">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={more}
              onClick={() => setMoreOn(page)}
              aria-label={update ? MORE_UPDATE_LABEL : undefined}
              className={cx(tab, look(inRest), "gap-1.5")}
            >
              More
              {update && (
                <span
                  aria-hidden="true"
                  data-testid="update-dot"
                  className="inline-block h-2 w-2 rounded-pill bg-accent"
                />
              )}
            </button>
          </li>
        </ul>
      </nav>

      <Sheet open={more} title="More" onClose={() => setMoreOn(null)}>
        <ul className="flex flex-col">
          {update && (
            <li>
              <NavLink
                to={{ pathname: "/settings", hash: `#${UPDATES_ANCHOR}` }}
                onClick={leave}
                className="flex h-12 items-center rounded-sm px-3 text-[16px] font-semibold text-accent-text"
              >
                {updateRow(update)}
              </NavLink>
            </li>
          )}
          {rest.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                onClick={leave}
                className={({ isActive }) =>
                  cx("flex h-12 items-center rounded-sm px-3 text-[16px]", look(isActive))
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => {
                setMoreOn(null);
                setDockOpen(true);
              }}
              className={cx(
                "flex h-12 w-full items-center rounded-sm px-3 text-[16px]",
                look(false),
              )}
            >
              {guided ? COACH_COPY.title : "Omni AI"}
            </button>
          </li>
        </ul>
      </Sheet>
    </>
  );
}
