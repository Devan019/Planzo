import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockSignIn,
  mockPush,
  mockRefresh,
  mockRedirect,
  mockGetCurrentUser,
} = vi.hoisted(() => ({
  mockSignIn: vi.fn(),
  mockPush: vi.fn(),
  mockRefresh: vi.fn(),
  mockRedirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  mockGetCurrentUser: vi.fn(),
}));

vi.mock("next-auth/react", () => ({
  signIn: mockSignIn,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
  redirect: mockRedirect,
}));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: mockGetCurrentUser,
}));

import { DashboardContent } from "@/components/dashboard/dashboard-content";
import LoginPage from "@/app/login/page";
import RegisterPage from "@/app/register/page";

describe("Authentication UI pages (E2E)", () => {
  beforeEach(() => {
    mockSignIn.mockReset();
    mockPush.mockReset();
    mockRefresh.mockReset();
    mockRedirect.mockClear();
    mockGetCurrentUser.mockReset();
  });

  it("renders LoginPage and navigates to /dashboard after successful login", async () => {
    const user = userEvent.setup();
    mockSignIn.mockResolvedValue({ ok: true, error: null });

    render(<LoginPage />);

    expect(
      screen.getByRole("heading", { name: /sign in/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /register/i })).toHaveAttribute(
      "href",
      "/register",
    );

    await user.type(screen.getByLabelText(/email/i), "alex@example.com");
    await user.type(screen.getByLabelText(/password/i), "StrongPass!123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/dashboard");
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });
  });

  it("renders RegisterPage with link to /login", () => {
    render(<RegisterPage />);

    expect(
      screen.getByRole("heading", { name: /create an account/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /login/i })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("renders DashboardContent for an authenticated user", async () => {
    mockGetCurrentUser.mockResolvedValue({
      id: "user_1",
      name: "Alex Rivera",
      email: "alex@example.com",
      role: "user",
    });

    render(await DashboardContent());

    expect(
      screen.getByRole("heading", { name: /welcome, alex rivera/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("alex@example.com")).toBeInTheDocument();
  });

  it("redirects unauthenticated users from DashboardContent to /login", async () => {
    mockGetCurrentUser.mockResolvedValue(null);

    await expect(DashboardContent()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mockRedirect).toHaveBeenCalledWith("/login");
  });
});
