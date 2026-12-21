// Connect (UI_SPEC §5.1): where the key is kept is worded per platform (A2-01).
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONNECT_BODY, CONNECT_BODY_ANDROID, ConnectPage } from "./ConnectPage";

vi.mock("../../lib/ipc", () => ({
  connectAccount: vi.fn(),
  setKeyFilePassphrase: vi.fn(),
}));

function renderConnect() {
  render(
    <MemoryRouter initialEntries={["/connect"]}>
      <ConnectPage />
    </MemoryRouter>,
  );
}

describe("ConnectPage copy", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says system keychain on the desktop", () => {
    renderConnect();
    expect(screen.getByText(CONNECT_BODY)).toBeInTheDocument();
    expect(screen.getByLabelText("API key")).toBeInTheDocument();
  });

  it("says this phone on Android, never keychain", () => {
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Linux; Android 17; Pixel) wv" });
    renderConnect();
    expect(screen.getByText(CONNECT_BODY_ANDROID)).toBeInTheDocument();
    expect(screen.queryByText(/keychain/)).not.toBeInTheDocument();
  });
});
