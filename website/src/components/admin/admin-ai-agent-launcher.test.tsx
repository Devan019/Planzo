import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUseSession, mockUsePathname } = vi.hoisted(() => ({
  mockUseSession: vi.fn(),
  mockUsePathname: vi.fn(),
}));

vi.mock("next-auth/react", () => ({
  useSession: mockUseSession,
}));

vi.mock("next/navigation", () => ({
  usePathname: mockUsePathname,
}));

import { AdminAiAgentLauncher } from "@/components/admin/admin-ai-agent-launcher";

describe("AdminAiAgentLauncher (floating admin task agent widget)", () => {
  beforeEach(() => {
    mockUseSession.mockReset();
    mockUsePathname.mockReset();
    mockUsePathname.mockReturnValue("/events/organize");
  });

  it("does not render for unauthenticated users, non-admin users, or auth pages", () => {
    mockUseSession.mockReturnValue({ data: null, status: "unauthenticated" });
    const { rerender } = render(<AdminAiAgentLauncher />);
    expect(
      screen.queryByRole("button", { name: /ai task agent/i }),
    ).not.toBeInTheDocument();

    mockUseSession.mockReturnValue({
      status: "authenticated",
      data: {
        user: { id: "user_1", name: "User", email: "user@planzo.test", role: "user" },
      },
    });
    rerender(<AdminAiAgentLauncher />);
    expect(
      screen.queryByRole("button", { name: /ai task agent/i }),
    ).not.toBeInTheDocument();

    mockUseSession.mockReturnValue({
      status: "authenticated",
      data: {
        user: { id: "admin_1", name: "Admin", email: "admin@planzo.test", role: "admin" },
      },
    });
    mockUsePathname.mockReturnValue("/login");
    rerender(<AdminAiAgentLauncher />);
    expect(
      screen.queryByRole("button", { name: /ai task agent/i }),
    ).not.toBeInTheDocument();
  });

  it("renders a floating button across admin pages and toggles the Task Agent panel on click", async () => {
    mockUseSession.mockReturnValue({
      status: "authenticated",
      data: {
        user: { id: "admin_1", name: "Admin", email: "admin@planzo.test", role: "admin" },
      },
    });

    for (const adminPath of [
      "/events/organize",
      "/dashboard",
      "/events",
      "/events/6758c0010000000000000001",
    ]) {
      mockUsePathname.mockReturnValue(adminPath);
      const { unmount } = render(<AdminAiAgentLauncher />);
      expect(
        screen.getByRole("button", { name: /ai task agent/i }),
      ).toBeInTheDocument();
      unmount();
    }

    mockUsePathname.mockReturnValue("/events/organize");
    const user = userEvent.setup();
    render(<AdminAiAgentLauncher />);

    const launcherButton = screen.getByRole("button", {
      name: /ai task agent/i,
    });
    expect(launcherButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(launcherButton);

    expect(launcherButton).toHaveAttribute("aria-expanded", "true");
    const dialog = screen.getByRole("dialog", {
      name: /planzo admin task agent/i,
    });
    expect(dialog).toBeInTheDocument();
    expect(
      screen.getByText(/Welcome to the Planzo Admin Task Agent/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create a new event" }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /close ai task agent panel/i }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
