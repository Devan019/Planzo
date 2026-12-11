import { Suspense } from "react";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { StatusBadge } from "@/components/ui/status-badge";

interface ResetPasswordPageProps {
  searchParams: Promise<{ token?: string | string[] }>;
}

async function ResetPasswordContent({ searchParams }: ResetPasswordPageProps) {
  const resolved = await searchParams;
  const rawToken = Array.isArray(resolved.token)
    ? resolved.token[0]
    : resolved.token;

  return <ResetPasswordForm token={rawToken ?? ""} />;
}

export default function ResetPasswordPage({
  searchParams,
}: ResetPasswordPageProps) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-background px-4 py-16 text-foreground sm:px-6">
      <section className="w-full max-w-md rounded-2xl border border-border bg-surface p-8 shadow-[0_1px_3px_rgba(41,37,36,0.05)] sm:p-10">
        <StatusBadge label="Planzo Recovery" variant="info" />
        <h1 className="mt-5 font-serif text-3xl font-medium tracking-tight text-foreground">
          Reset password
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Choose a strong new password for your Planzo account.
        </p>

        <div className="mt-7">
          <Suspense
            fallback={
              <div
                role="status"
                aria-label="Loading password reset form"
                className="h-44 w-full rounded-xl border border-border bg-surface-muted"
              />
            }
          >
            <ResetPasswordContent searchParams={searchParams} />
          </Suspense>
        </div>

        <p className="mt-7 border-t border-border pt-5 text-center text-sm text-muted">
          Back to{" "}
          <Link
            href="/login"
            className="font-medium text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:text-primary-hover"
          >
            Sign in
          </Link>
        </p>
      </section>
    </main>
  );
}
