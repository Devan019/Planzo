import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
}));

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { LoginForm } from "@/components/auth/login-form";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

describe("Forgot Password & Reset Password UI components", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockSignIn.mockReset();
    mockPush.mockReset();
    mockRefresh.mockReset();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe("LoginForm forgot-password link", () => {
    it("renders an accessible link to /forgot-password", () => {
      render(<LoginForm redirectTo="/dashboard" />);

      const forgotLink = screen.getByRole("link", {
        name: /forgot.*password/i,
      });
      expect(forgotLink).toHaveAttribute("href", "/forgot-password");
    });
  });

  describe("ForgotPasswordForm", () => {
    it("validates email client-side before sending a forgot-password request", async () => {
      const user = userEvent.setup();
      const mockFetch = vi.fn();
      globalThis.fetch = mockFetch as unknown as typeof fetch;

      render(<ForgotPasswordForm />);

      await user.click(screen.getByRole("button", { name: /send|reset/i }));
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(mockFetch).not.toHaveBeenCalled();

      await user.type(screen.getByLabelText(/email/i), "bad-email");
      await user.click(screen.getByRole("button", { name: /send|reset/i }));
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("submits normalized email to POST /api/auth/forgot-password and displays a generic confirmation message", async () => {
      const user = userEvent.setup();
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            message:
              "If an account with that email exists, a password reset link has been sent.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      globalThis.fetch = mockFetch as unknown as typeof fetch;

      render(<ForgotPasswordForm />);

      await user.type(screen.getByLabelText(/email/i), "  Alex@Example.COM ");
      await user.click(screen.getByRole("button", { name: /send|reset/i }));

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          "/api/auth/forgot-password",
          expect.objectContaining({
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "alex@example.com" }),
          }),
        );
      });

      expect(
        await screen.findByText(/if an account.*exists|reset link/i),
      ).toBeInTheDocument();
    });
  });

  describe("ResetPasswordForm", () => {
    it("validates password client-side and rejects short passwords before calling API", async () => {
      const user = userEvent.setup();
      const mockFetch = vi.fn();
      globalThis.fetch = mockFetch as unknown as typeof fetch;

      render(<ResetPasswordForm token="valid-reset-token" />);

      await user.type(screen.getByLabelText(/new password|password/i), "123");
      await user.click(screen.getByRole("button", { name: /reset.*password/i }));

      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("submits token and new password to POST /api/auth/reset-password and redirects to /login on success", async () => {
      const user = userEvent.setup();
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ message: "Password has been reset successfully." }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      globalThis.fetch = mockFetch as unknown as typeof fetch;

      render(<ResetPasswordForm token="valid-reset-token" />);

      await user.type(
        screen.getByLabelText(/new password|password/i),
        "NewStrongPass!2026",
      );
      await user.click(screen.getByRole("button", { name: /reset.*password/i }));

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          "/api/auth/reset-password",
          expect.objectContaining({
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              token: "valid-reset-token",
              password: "NewStrongPass!2026",
            }),
          }),
        );
        expect(mockPush).toHaveBeenCalledWith("/login");
      });
    });

    it("displays an error alert when the reset token is invalid or expired", async () => {
      const user = userEvent.setup();
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ error: "Invalid or expired password reset token." }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      );
      globalThis.fetch = mockFetch as unknown as typeof fetch;

      render(<ResetPasswordForm token="expired-token" />);

      await user.type(
        screen.getByLabelText(/new password|password/i),
        "NewStrongPass!2026",
      );
      await user.click(screen.getByRole("button", { name: /reset.*password/i }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(/invalid|expired/i);
      expect(mockPush).not.toHaveBeenCalled();
    });
  });
});
