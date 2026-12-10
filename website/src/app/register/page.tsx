import Link from "next/link";
import { RegisterForm } from "@/components/auth/register-form";
import { StatusBadge } from "@/components/ui/status-badge";

export default function RegisterPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-background px-4 py-16 text-foreground sm:px-6">
      <section className="w-full max-w-md rounded-2xl border border-border bg-surface p-8 shadow-[0_1px_3px_rgba(41,37,36,0.05)] sm:p-10">
        <StatusBadge label="Planzo Access" variant="info" />
        <h1 className="mt-5 font-serif text-3xl font-medium tracking-tight text-foreground">
          Create an account
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Start organizing your events with calm clarity.
        </p>

        <div className="mt-7">
          <RegisterForm />
        </div>

        <p className="mt-7 border-t border-border pt-5 text-center text-sm text-muted">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:text-primary-hover"
          >
            Login
          </Link>
        </p>
      </section>
    </main>
  );
}
