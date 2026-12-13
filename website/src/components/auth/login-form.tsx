"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { validateLoginInput } from "@/lib/auth/validation";

export interface LoginFormProps {
  redirectTo?: string;
}

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  AccessDenied: "Google sign-in was cancelled or denied.",
  OAuthAccountNotLinked:
    "An account with this email could not be linked automatically. Please sign in with your existing method.",
  OAuthSignin: "Unable to start Google sign-in. Please try again.",
  OAuthCallbackError: "Unable to complete Google sign-in. Please try again.",
  OAuthCreateAccount:
    "Unable to create your account with Google. Please try again.",
  Callback: "Unable to complete authentication. Please try again.",
  Configuration: "Authentication service is temporarily unavailable.",
};

function getInitialOAuthError(): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  const errorCode = new URLSearchParams(window.location.search).get("error");
  if (!errorCode) {
    return null;
  }

  return (
    OAUTH_ERROR_MESSAGES[errorCode] ??
    "Unable to complete authentication. Please try again."
  );
}

const DEMO_CREDENTIALS = [
  { label: "Admin", email: "admin@planzo.in", password: "Admin@1234" },
  { label: "User", email: "aarav.sharma@planzo.in", password: "User@1234" },
] as const;

export function LoginForm({ redirectTo = "/" }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(getInitialOAuthError);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  const isBusy = isSubmitting || isGoogleSubmitting;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const validation = validateLoginInput({ email, password });
    if (!validation.success) {
      const firstError =
        Object.values(validation.errors)[0] ?? "Please check your credentials.";
      setError(firstError);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await signIn("credentials", {
        email: validation.data.email,
        password: validation.data.password,
        redirect: false,
      });

      if (!result || result.error || !result.ok) {
        setError("Invalid email or password.");
        return;
      }

      router.push(redirectTo);
      router.refresh();
    } catch {
      setError("Unable to sign in right now. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setIsGoogleSubmitting(true);
    try {
      const result = (await signIn("google", {
        callbackUrl: redirectTo,
      })) as { error?: string | null; ok?: boolean } | undefined;

      if (result?.error) {
        setError("Unable to sign in with Google. Please try again.");
      }
    } catch {
      setError("Unable to sign in with Google right now. Please try again.");
    } finally {
      setIsGoogleSubmitting(false);
    }
  }

  return (
    <div className="flex w-full flex-col gap-5">
      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          {error}
        </div>
      ) : null}

      <button
        type="button"
        disabled={isBusy}
        onClick={handleGoogleSignIn}
        className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
      >
        <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        <span>
          {isGoogleSubmitting ? "Redirecting to Google..." : "Continue with Google"}
        </span>
      </button>

      <div className="relative flex items-center py-0.5">
        <div className="grow border-t border-border" />
        <span className="mx-3 text-xs font-medium uppercase tracking-wider text-muted">
          or
        </span>
        <div className="grow border-t border-border" />
      </div>

      <form
        noValidate
        onSubmit={handleSubmit}
        className="flex w-full flex-col gap-5"
      >
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="login-email"
            className="text-sm font-medium text-foreground"
          >
            Email
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="login-password"
              className="text-sm font-medium text-foreground"
            >
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:text-primary-hover"
            >
              Forgot password?
            </Link>
          </div>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15"
          />
        </div>

        <button
          type="submit"
          disabled={isBusy}
          className="mt-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? "Signing in..." : "Sign in"}
        </button>
      </form>

      <div className="rounded-xl border border-border bg-surface-muted px-4 py-3">
        <p className="mb-2 text-xs font-medium text-muted">Demo credentials</p>
        <div className="flex flex-col gap-1.5">
          {DEMO_CREDENTIALS.map((cred) => (
            <button
              key={cred.email}
              type="button"
              disabled={isBusy}
              onClick={() => {
                setEmail(cred.email);
                setPassword(cred.password);
                setError(null);
              }}
              className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2 text-left transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="text-xs font-medium text-foreground">{cred.label}</span>
              <span className="text-xs text-muted">{cred.email}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
