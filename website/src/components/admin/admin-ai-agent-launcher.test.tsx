import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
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

  it("preserves chat across panel close/reopen, clears on New Chat, and resets on remount/refresh", async () => {
    mockUseSession.mockReturnValue({
      status: "authenticated",
      data: {
        user: {
          id: "admin_1",
          name: "Admin",
          email: "admin@planzo.test",
          role: "admin",
        },
      },
    });

    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          type: "message",
          content: "Found 2 upcoming workshops.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const user = userEvent.setup();
    const { unmount } = render(<AdminAiAgentLauncher />);

    // Open panel and send a message
    await user.click(screen.getByRole("button", { name: /ai task agent/i }));
    await user.type(
      screen.getByRole("textbox", { name: /message assistant/i }),
      "Find workshops",
    );
    await user.click(screen.getByRole("button", { name: /send message/i }));

    expect(await screen.findByText("Find workshops")).toBeInTheDocument();
    expect(
      screen.getByText("Found 2 upcoming workshops."),
    ).toBeInTheDocument();

    // Draft a follow-up before closing the panel
    await user.type(
      screen.getByRole("textbox", { name: /message assistant/i }),
      "Update capacity to 50",
    );

    // Close the panel -> dialog unmounts from DOM
    await user.click(
      screen.getByRole("button", { name: /close ai task agent panel/i }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Reopen the panel -> conversation and draft input are preserved
    await user.click(screen.getByRole("button", { name: /ai task agent/i }));
    expect(screen.getByText("Find workshops")).toBeInTheDocument();
    expect(
      screen.getByText("Found 2 upcoming workshops."),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /message assistant/i })).toHaveValue(
      "Update capacity to 50",
    );

    // Clicking "New Chat" deletes the conversation and draft
    await user.click(screen.getByRole("button", { name: /new chat/i }));
    expect(screen.queryByText("Find workshops")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Found 2 upcoming workshops."),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /message assistant/i })).toHaveValue(
      "",
    );
    expect(
      screen.getByText(/Welcome to the Planzo Admin Task Agent/i),
    ).toBeInTheDocument();

    // Send another message, then simulate a browser page refresh via unmount + remount
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          type: "message",
          content: "Created draft preview.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    await user.type(
      screen.getByRole("textbox", { name: /message assistant/i }),
      "Check status",
    );
    await user.click(screen.getByRole("button", { name: /send message/i }));
    expect(await screen.findByText("Created draft preview.")).toBeInTheDocument();

    unmount();
    render(<AdminAiAgentLauncher />);

    await user.click(screen.getByRole("button", { name: /ai task agent/i }));
    expect(screen.queryByText("Check status")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Created draft preview."),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Welcome to the Planzo Admin Task Agent/i),
    ).toBeInTheDocument();
  });
});
