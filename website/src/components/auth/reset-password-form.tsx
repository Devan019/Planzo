"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { validateResetPasswordInput } from "@/lib/auth/validation";

export interface ResetPasswordFormProps {
  token: string;
}

interface ResetPasswordApiResponse {
  message?: string;
  error?: string;
}

export function ResetPasswordForm({ token }: ResetPasswordFormProps) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const trimmedToken = token.trim();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!trimmedToken) {
      setError("Invalid or missing password reset token.");
      return;
    }

    const validation = validateResetPasswordInput({
      token: trimmedToken,
      password,
    });
    if (!validation.success) {
      const firstError =
        Object.values(validation.errors)[0] ??
        "Please check your new password.";
      setError(firstError);
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validation.data),
      });

      if (!response.ok) {
        let message = "Unable to reset password.";
        try {
          const payload = (await response.json()) as ResetPasswordApiResponse;
          if (payload.error) {
            message = payload.error;
          }
        } catch {
          // Ignore malformed error body.
        }
        setError(message);
        return;
      }

      router.push("/login");
    } catch {
      setError("Network error while resetting password. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!trimmedToken) {
    return (
      <div className="flex w-full flex-col gap-4">
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          This password reset link is missing a valid token. Please request a
          new reset link.
        </div>
        <Link
          href="/forgot-password"
          className="inline-flex justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
        >
          Request a new reset link
        </Link>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="flex w-full flex-col gap-5"
    >
      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          {error}
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="reset-password"
            className="text-sm font-medium text-foreground"
          >
            New password
          </label>
          <button
            type="button"
            onClick={() => setShowPasswords((prev) => !prev)}
            aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
            className="text-xs font-medium text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:text-primary-hover"
          >
            {showPasswords ? "Hide" : "Show"}
          </button>
        </div>
        <input
          id="reset-password"
          name="password"
          type={showPasswords ? "text" : "password"}
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="reset-confirm-password"
          className="text-sm font-medium text-foreground"
        >
          Confirm password
        </label>
        <input
          id="reset-confirm-password"
          name="confirmPassword"
          type={showPasswords ? "text" : "password"}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15"
        />
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="mt-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? "Resetting password..." : "Reset password"}
      </button>
    </form>
  );
}
