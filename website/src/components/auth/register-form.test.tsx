import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockPush } = vi.hoisted(() => ({
  mockPush: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

import { RegisterForm } from "@/components/auth/register-form";

describe("RegisterForm", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockPush.mockReset();
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("renders name, email, password inputs and submit button", () => {
    render(<RegisterForm />);

    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toHaveAttribute(
      "type",
      "password",
    );
    expect(
      screen.getByRole("button", { name: /create account|register|sign up/i }),
    ).toBeInTheDocument();
  });

  it("validates fields client-side before sending registration request", async () => {
    const user = userEvent.setup();
    render(<RegisterForm />);

    await user.click(
      screen.getByRole("button", { name: /create account|register|sign up/i }),
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/name/i), "Alex Rivera");
    await user.type(screen.getByLabelText(/email/i), "alex@example.com");
    await user.type(screen.getByLabelText(/password/i), "short");
    await user.click(
      screen.getByRole("button", { name: /create account|register|sign up/i }),
    );

    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("submits normalized registration payload and redirects to login on 201", async () => {
    const user = userEvent.setup();
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          user: {
            id: "user_1",
            name: "Alex Rivera",
            email: "alex@example.com",
            role: "user",
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<RegisterForm />);

    await user.type(screen.getByLabelText(/name/i), "  Alex Rivera  ");
    await user.type(screen.getByLabelText(/email/i), "  ALEX@Example.com ");
    await user.type(screen.getByLabelText(/password/i), "StrongPass!2026");
    await user.click(
      screen.getByRole("button", { name: /create account|register|sign up/i }),
    );

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/auth/register",
        expect.objectContaining({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Alex Rivera",
            email: "alex@example.com",
            password: "StrongPass!2026",
          }),
        }),
      );
    });

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/login");
    });
  });

  it("displays server error message when registration returns 409 conflict", async () => {
    const user = userEvent.setup();
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({ error: "An account with this email already exists." }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<RegisterForm />);

    await user.type(screen.getByLabelText(/name/i), "Alex Rivera");
    await user.type(screen.getByLabelText(/email/i), "alex@example.com");
    await user.type(screen.getByLabelText(/password/i), "StrongPass!2026");
    await user.click(
      screen.getByRole("button", { name: /create account|register|sign up/i }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/already exists/i);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("handles network failures gracefully", async () => {
    const user = userEvent.setup();
    vi.mocked(globalThis.fetch).mockRejectedValue(new Error("Failed to fetch"));

    render(<RegisterForm />);

    await user.type(screen.getByLabelText(/name/i), "Alex Rivera");
    await user.type(screen.getByLabelText(/email/i), "alex@example.com");
    await user.type(screen.getByLabelText(/password/i), "StrongPass!2026");
    await user.click(
      screen.getByRole("button", { name: /create account|register|sign up/i }),
    );

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
