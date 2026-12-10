import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HomePage from "@/app/page";

describe("HomePage", () => {
  it("renders the foundation heading, status badge, and health endpoint link", () => {
    render(<HomePage />);

    expect(
      screen.getByRole("heading", { name: /event management system/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Foundation Ready");

    const healthLink = screen.getByRole("link", { name: /check \/api\/health/i });
    expect(healthLink).toHaveAttribute("href", "/api/health");
  });
});
