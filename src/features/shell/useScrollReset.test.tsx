import { act, fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { useScrollReset } from "./useScrollReset";

const nav: { go: ReturnType<typeof useNavigate> | null } = { go: null };

function go(to: string | number) {
  if (!nav.go) throw new Error("not rendered");
  return typeof to === "number" ? nav.go(to) : nav.go(to);
}

function Frame() {
  const ref = useRef<HTMLElement>(null);
  useScrollReset(ref);
  const navigate = useNavigate();
  useEffect(() => {
    nav.go = navigate;
  }, [navigate]);
  return (
    <main ref={ref} data-testid="main">
      <Routes>
        <Route path="/learn" element={<p>list</p>} />
        <Route path="/learn/:id" element={<p>lesson</p>} />
      </Routes>
    </main>
  );
}

/** Scrolls `main` as the user would: the position, then the scroll event. */
function scrollTo(top: number) {
  const main = screen.getByTestId("main");
  main.scrollTop = top;
  fireEvent.scroll(main);
}

describe("useScrollReset (the content area across pages)", () => {
  it("a new page starts at the top; Back returns to where the page was left", async () => {
    render(
      <MemoryRouter initialEntries={["/learn"]}>
        <Frame />
      </MemoryRouter>,
    );
    const main = screen.getByTestId("main");
    scrollTo(400);

    await act(() => go("/learn/wash-sale"));
    expect(screen.getByText("lesson")).toBeInTheDocument();
    expect(main.scrollTop).toBe(0);

    scrollTo(120);
    await act(() => go(-1));
    expect(screen.getByText("list")).toBeInTheDocument();
    expect(main.scrollTop).toBe(400);

    await act(() => go(1));
    expect(main.scrollTop).toBe(120);
  });

  it("a search-param or hash change on the same page keeps the place", async () => {
    render(
      <MemoryRouter initialEntries={["/learn"]}>
        <Frame />
      </MemoryRouter>,
    );
    const main = screen.getByTestId("main");
    scrollTo(300);
    await act(() => go("/learn?topic=risk"));
    expect(main.scrollTop).toBe(300);
    await act(() => go("/learn#basics"));
    expect(main.scrollTop).toBe(300);
  });

  it("a page never visited before, reached by POP, starts at the top", async () => {
    render(
      <MemoryRouter initialEntries={["/learn/a", "/learn"]} initialIndex={1}>
        <Frame />
      </MemoryRouter>,
    );
    const main = screen.getByTestId("main");
    scrollTo(250);
    await act(() => go(-1));
    expect(screen.getByText("lesson")).toBeInTheDocument();
    expect(main.scrollTop).toBe(0);
  });
});
