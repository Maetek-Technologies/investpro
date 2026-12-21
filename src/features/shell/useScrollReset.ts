// The content area (`<main>`) is the scroll box, and it stays mounted across pages, so
// without this a new page opened at the old page's scroll position (a lesson opened from
// the bottom of the list started past its title). A new page starts at the top; Back and
// Forward (POP) return to where that page was left. Only a change of path counts: a
// search-param or hash change on the same page keeps its place (Settings' anchors scroll
// themselves, after this runs).
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

export function useScrollReset(ref: RefObject<HTMLElement | null>) {
  const { pathname, key } = useLocation();
  const navigationType = useNavigationType();
  /** Scroll position per history entry (`location.key`), kept as the user scrolls. */
  const saved = useRef(new Map<string, number>());
  /** The entry on screen: the scroll listener files positions under its key. */
  const current = useRef({ key, pathname });

  useEffect(() => {
    const main = ref.current;
    if (!main) return;
    const onScroll = () => saved.current.set(current.current.key, main.scrollTop);
    main.addEventListener("scroll", onScroll, { passive: true });
    return () => main.removeEventListener("scroll", onScroll);
  }, [ref]);

  useLayoutEffect(() => {
    const prev = current.current;
    current.current = { key, pathname };
    const main = ref.current;
    if (!main || prev.pathname === pathname) return;
    main.scrollTop = navigationType === "POP" ? (saved.current.get(key) ?? 0) : 0;
  }, [key, pathname, navigationType, ref]);
}
