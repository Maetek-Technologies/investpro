import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./Button";
import { Card } from "./Card";

describe("Card", () => {
  it("with title and actions: labelled region with header", () => {
    render(
      <Card title="Positions" actions={<Button size="sm">Refresh</Button>}>
        body
      </Card>,
    );
    const region = screen.getByRole("region", { name: "Positions" });
    expect(region).toHaveTextContent("body");
    expect(screen.getByRole("heading", { name: "Positions", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
  });

  it("without title or actions: no header", () => {
    const { container } = render(<Card>just body</Card>);
    expect(container.querySelector("header")).toBeNull();
    expect(screen.getByText("just body")).toBeInTheDocument();
  });

  it("flush removes body padding", () => {
    render(
      <Card title="T" flush>
        <span>edge</span>
      </Card>,
    );
    expect(screen.getByText("edge").parentElement?.className).not.toContain("p-4");
  });
});

describe("Card (collapsible)", () => {
  it("the title is a disclosure button; collapsed hides the body and shows the summary", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    const { useState } = await import("react");
    function Harness() {
      const [collapsed, setCollapsed] = useState(false);
      return (
        <Card
          title="Filters"
          collapsed={collapsed}
          onToggleCollapsed={() => setCollapsed((c) => !c)}
          collapsedSummary="2 filters"
        >
          <span>filter rows</span>
        </Card>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);
    const toggle = screen.getByRole("button", { name: "Filters" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("filter rows")).toBeVisible();
    expect(screen.queryByText("2 filters")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Filters", level: 2 })).toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("filter rows")).not.toBeVisible();
    expect(screen.getByText("2 filters")).toBeInTheDocument();

    await user.click(toggle);
    expect(screen.getByText("filter rows")).toBeVisible();
  });
});
