import Link from "next/link";
import { LoginForm } from "@/components/auth/login-form";
import { StatusBadge } from "@/components/ui/status-badge";

export default function LoginPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-background px-4 py-16 text-foreground sm:px-6">
      <section className="w-full max-w-md rounded-2xl border border-border bg-surface p-8 shadow-[0_1px_3px_rgba(41,37,36,0.05)] sm:p-10">
        <StatusBadge label="Planzo Access" variant="info" />
        <h1 className="mt-5 font-serif text-3xl font-medium tracking-tight text-foreground">
          Sign in
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Welcome back. Access your Planzo workspace.
        </p>

        <div className="mt-7">
          <LoginForm redirectTo="/dashboard" />
        </div>

        <p className="mt-7 border-t border-border pt-5 text-center text-sm text-muted">
          Don&apos;t have an account?{" "}
          <Link
            href="/register"
            className="font-medium text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:text-primary-hover"
          >
            Register
          </Link>
        </p>
      </section>
    </main>
  );
}
