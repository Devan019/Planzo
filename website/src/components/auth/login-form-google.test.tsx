import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSignIn, mockPush, mockRefresh } = vi.hoisted(() => ({
  mockSignIn: vi.fn(),
  mockPush: vi.fn(),
  mockRefresh: vi.fn(),
}));

vi.mock("next-auth/react", () => ({
  signIn: mockSignIn,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
  useSearchParams: () => new URLSearchParams(),
}));

import { LoginForm } from "@/components/auth/login-form";

describe("LoginForm Google OAuth sign-in", () => {
  beforeEach(() => {
    mockSignIn.mockReset();
    mockPush.mockReset();
    mockRefresh.mockReset();
  });

  it("renders a Google sign-in button alongside the email/password credentials form", () => {
    render(<LoginForm redirectTo="/dashboard" />);

    expect(
      screen.getByRole("button", { name: /google/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^sign in$/i }),
    ).toBeInTheDocument();
  });

  it("initiates Google OAuth sign-in with the configured redirect target when clicked", async () => {
    const user = userEvent.setup();
    mockSignIn.mockResolvedValue({ ok: true, error: null });

    render(<LoginForm redirectTo="/dashboard" />);

    await user.click(screen.getByRole("button", { name: /google/i }));

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledTimes(1);
    });

    const [providerId, options] = mockSignIn.mock.calls[0] as [
      string,
      Record<string, unknown> | undefined,
    ];

    expect(providerId).toBe("google");
    expect(options?.callbackUrl ?? options?.redirectTo).toBe("/dashboard");
  });

  it("handles Google sign-in errors safely by showing an alert", async () => {
    const user = userEvent.setup();
    mockSignIn.mockRejectedValue(new Error("OAuth provider unavailable"));

    render(<LoginForm redirectTo="/dashboard" />);

    await user.click(screen.getByRole("button", { name: /google/i }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("displays an accessible alert when redirected back with an OAuth error query parameter", () => {
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: new URL("http://localhost:3000/login?error=AccessDenied"),
    });

    try {
      render(<LoginForm redirectTo="/dashboard" />);

      expect(screen.getByRole("alert")).toHaveTextContent(
        /cancelled|denied/i,
      );
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it("keeps existing email/password credentials sign-in working", async () => {
    const user = userEvent.setup();
    mockSignIn.mockResolvedValue({ ok: true, error: null });

    render(<LoginForm redirectTo="/dashboard" />);

    await user.type(screen.getByLabelText(/email/i), "alex@example.com");
    await user.type(screen.getByLabelText(/password/i), "StrongPass!123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith("credentials", {
        email: "alex@example.com",
        password: "StrongPass!123",
        redirect: false,
      });
      expect(mockPush).toHaveBeenCalledWith("/dashboard");
    });
  });
});
