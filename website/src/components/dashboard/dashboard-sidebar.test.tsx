import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DashboardSidebar } from "@/components/dashboard/dashboard-sidebar";

describe("DashboardSidebar", () => {
  it("renders workspace user info, role, and navigation links", () => {
    render(<DashboardSidebar userName="Alex Rivera" userRole="organizer" />);

    expect(
      screen.getByRole("complementary", { name: /workspace navigation/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Alex Rivera")).toBeInTheDocument();
    expect(screen.getByText("organizer")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /overview/i })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    expect(screen.getByRole("link", { name: /home/i })).toHaveAttribute(
      "href",
      "/",
    );
    expect(
      screen.getByRole("link", { name: /system health/i }),
    ).toHaveAttribute("href", "/api/health");
  });
});
