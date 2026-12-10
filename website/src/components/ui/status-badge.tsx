import type { ReactNode } from "react";

export type StatusVariant = "neutral" | "success" | "warning" | "error";

export interface StatusBadgeProps {
  label: string;
  variant?: StatusVariant;
  icon?: ReactNode;
}

const VARIANT_STYLES: Record<StatusVariant, string> = {
  neutral:
    "border-zinc-200 bg-zinc-100 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200",
  success:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300",
  warning:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-300",
  error:
    "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300",
};

const DOT_STYLES: Record<StatusVariant, string> = {
  neutral: "bg-zinc-500",
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  error: "bg-rose-500",
};

/**
 * Displays a semantic status pill for system readiness and module states.
 */
export function StatusBadge({
  label,
  variant = "neutral",
  icon,
}: StatusBadgeProps) {
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium tracking-wide ${VARIANT_STYLES[variant]}`}
    >
      {icon ?? (
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${DOT_STYLES[variant]}`}
        />
      )}
      <span>{label}</span>
    </span>
  );
}
