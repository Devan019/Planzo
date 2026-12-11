"use client";

import { useState, type FormEvent } from "react";
import { validateForgotPasswordInput } from "@/lib/auth/validation";

interface ForgotPasswordApiResponse {
  message?: string;
  error?: string;
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const validation = validateForgotPasswordInput({ email });
    if (!validation.success) {
      setError(
        validation.errors.email ??
          validation.errors.form ??
          "Please enter a valid email address.",
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validation.data),
      });

      let payload: ForgotPasswordApiResponse = {};
      try {
        payload = (await response.json()) as ForgotPasswordApiResponse;
      } catch {
        // Ignore malformed response body.
      }

      if (!response.ok) {
        setError(
          payload.error ??
            "Unable to process password reset request. Please try again.",
        );
        return;
      }

      setSuccessMessage(
        payload.message ??
          "A password reset link has been sent to your email.",
      );
      setEmail("");
    } catch {
      setError(
        "Network error while sending reset instructions. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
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

      {successMessage ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {successMessage}
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="forgot-email"
          className="text-sm font-medium text-foreground"
        >
          Email
        </label>
        <input
          id="forgot-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15"
        />
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="mt-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? "Sending reset link..." : "Send reset link"}
      </button>
    </form>
  );
}
