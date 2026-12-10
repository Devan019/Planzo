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
}));

import { LoginForm } from "@/components/auth/login-form";

describe("LoginForm", () => {
  beforeEach(() => {
    mockSignIn.mockReset();
    mockPush.mockReset();
    mockRefresh.mockReset();
  });

  it("renders accessible email, password fields and submit button", () => {
    render(<LoginForm />);

    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toHaveAttribute(
      "type",
      "password",
    );
    expect(
      screen.getByRole("button", { name: /sign in/i }),
    ).toBeInTheDocument();
  });

  it("shows validation errors and does not call signIn when submitted empty or invalid", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(mockSignIn).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/email/i), "bad-email");
    await user.type(screen.getByLabelText(/password/i), "Password123!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it("submits credentials via Auth.js signIn and redirects on success", async () => {
    const user = userEvent.setup();
    mockSignIn.mockResolvedValue({ ok: true, error: null });

    render(<LoginForm />);

    await user.type(screen.getByLabelText(/email/i), "  Alex@Example.COM ");
    await user.type(screen.getByLabelText(/password/i), "StrongPass!123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith("credentials", {
        email: "alex@example.com",
        password: "StrongPass!123",
        redirect: false,
      });
    });

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/");
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });
  });

  it("disables submit button while authentication request is pending", async () => {
    const user = userEvent.setup();
    let resolveSignIn: ((value: { ok: boolean; error: string | null }) => void) | undefined;

    mockSignIn.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSignIn = resolve;
        }),
    );

    render(<LoginForm />);

    await user.type(screen.getByLabelText(/email/i), "alex@example.com");
    await user.type(screen.getByLabelText(/password/i), "StrongPass!123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    const submitButton = screen.getByRole("button", { name: /signing in|sign in/i });
    expect(submitButton).toBeDisabled();

    resolveSignIn?.({ ok: true, error: null });

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/");
    });
  });

  it("displays an error alert when credentials are invalid", async () => {
    const user = userEvent.setup();
    mockSignIn.mockResolvedValue({
      ok: false,
      error: "CredentialsSignin",
    });

    render(<LoginForm />);

    await user.type(screen.getByLabelText(/email/i), "alex@example.com");
    await user.type(screen.getByLabelText(/password/i), "WrongPassword!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/invalid.*email|password|credentials/i);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("displays an error alert when signIn rejects unexpectedly", async () => {
    const user = userEvent.setup();
    mockSignIn.mockRejectedValue(new Error("Network error"));

    render(<LoginForm />);

    await user.type(screen.getByLabelText(/email/i), "alex@example.com");
    await user.type(screen.getByLabelText(/password/i), "StrongPass!123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
