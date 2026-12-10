import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "@/components/ui/status-badge";

describe("StatusBadge", () => {
  it("renders the provided label with status role", () => {
    render(<StatusBadge label="Foundation Ready" />);

    const badge = screen.getByRole("status");
    expect(badge).toHaveTextContent("Foundation Ready");
    expect(badge).toHaveClass("bg-zinc-100");
  });

  it("applies variant styling for success, warning, and error states", () => {
    const { rerender } = render(
      <StatusBadge label="Connected" variant="success" />,
    );
    expect(screen.getByRole("status")).toHaveClass("bg-emerald-50");

    rerender(<StatusBadge label="Connecting" variant="warning" />);
    expect(screen.getByRole("status")).toHaveClass("bg-amber-50");

    rerender(<StatusBadge label="Disconnected" variant="error" />);
    expect(screen.getByRole("status")).toHaveClass("bg-rose-50");
  });

  it("renders a custom icon when supplied", () => {
    render(
      <StatusBadge
        label="Custom"
        icon={<svg data-testid="custom-icon" aria-hidden="true" />}
      />,
    );

    expect(screen.getByTestId("custom-icon")).toBeInTheDocument();
  });
});
