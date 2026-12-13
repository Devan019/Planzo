import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUseSession, mockSignOut, mockUsePathname } = vi.hoisted(() => ({
  mockUseSession: vi.fn(),
  mockSignOut: vi.fn(),
  mockUsePathname: vi.fn(),
}));

vi.mock("next-auth/react", () => ({
  useSession: mockUseSession,
  signOut: mockSignOut,
}));

vi.mock("next/navigation", () => ({
  usePathname: mockUsePathname,
}));

import { Navbar } from "@/components/layout/navbar";

describe("Navbar", () => {
  beforeEach(() => {
    mockUseSession.mockReset();
    mockSignOut.mockReset();
    mockUsePathname.mockReset();
    mockUsePathname.mockReturnValue("/");
  });

  it("shows loading status while session is resolving", () => {
    mockUseSession.mockReturnValue({
      data: null,
      status: "loading",
    });

    render(<Navbar />);

    expect(screen.getByRole("link", { name: /home/i })).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: /loading session/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /login/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /logout/i }),
    ).not.toBeInTheDocument();
  });

  it("renders Home, Login, and Register links when unauthenticated", () => {
    mockUseSession.mockReturnValue({
      data: null,
      status: "unauthenticated",
    });

    render(<Navbar />);

    expect(screen.getByRole("link", { name: /home/i })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("link", { name: /login/i })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.getByRole("link", { name: /register/i })).toHaveAttribute(
      "href",
      "/register",
    );
    expect(
      screen.queryByRole("link", { name: /dashboard/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /logout/i }),
    ).not.toBeInTheDocument();
  });

  it("renders Home, Events, My Bookings, user name, and Logout button when authenticated", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: "user_1",
          name: "Alex Rivera",
          email: "alex@example.com",
          role: "user",
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      },
      status: "authenticated",
    });

    render(<Navbar />);

    expect(screen.getByRole("link", { name: /home/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /events/i })).toHaveAttribute(
      "href",
      "/events",
    );
    expect(screen.getByRole("link", { name: /my bookings/i })).toHaveAttribute(
      "href",
      "/bookings",
    );
    expect(
      screen.queryByRole("link", { name: /organize/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Alex Rivera")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /logout/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /login/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /register/i }),
    ).not.toBeInTheDocument();
  });

  it("renders Organize link to /organize and Events link to /events for admin users", () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: "admin_1",
          name: "Admin User",
          email: "admin@example.com",
          role: "admin",
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      },
      status: "authenticated",
    });

    render(<Navbar />);

    expect(screen.getByRole("link", { name: /organize/i })).toHaveAttribute(
      "href",
      "/organize",
    );
    expect(screen.getByRole("link", { name: /events/i })).toHaveAttribute(
      "href",
      "/events",
    );
    expect(screen.getByRole("link", { name: /my bookings/i })).toHaveAttribute(
      "href",
      "/bookings",
    );
  });

  it("signs out and redirects to Home when Logout is clicked", async () => {
    const user = userEvent.setup();
    mockSignOut.mockResolvedValue(undefined);
    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: "user_1",
          name: "Alex Rivera",
          email: "alex@example.com",
          role: "user",
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      },
      status: "authenticated",
    });

    render(<Navbar />);

    await user.click(screen.getByRole("button", { name: /logout/i }));

    expect(mockSignOut).toHaveBeenCalledWith({ callbackUrl: "/" });
  });

  it("toggles the responsive mobile menu on small screens", async () => {
    const user = userEvent.setup();
    mockUseSession.mockReturnValue({
      data: null,
      status: "unauthenticated",
    });

    render(<Navbar />);

    const toggleButton = screen.getByRole("button", {
      name: /toggle navigation menu/i,
    });
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("mobile-nav-menu")).not.toBeInTheDocument();

    await user.click(toggleButton);

    expect(toggleButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("mobile-nav-menu")).toBeInTheDocument();

    await user.click(toggleButton);
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("mobile-nav-menu")).not.toBeInTheDocument();
  });

});
