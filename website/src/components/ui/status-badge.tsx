import type { ReactNode } from "react";

export type StatusVariant = "neutral" | "info" | "success" | "warning" | "error";

export interface StatusBadgeProps {
  label: string;
  variant?: StatusVariant;
  icon?: ReactNode;
}

const VARIANT_STYLES: Record<StatusVariant, string> = {
  neutral: "border-border bg-zinc-100 text-foreground",
  info: "border-primary/25 bg-primary-soft text-primary",
  success: "border-emerald-200/80 bg-emerald-50 text-emerald-900",
  warning: "border-amber-200/80 bg-amber-50 text-amber-900",
  error: "border-rose-200/80 bg-rose-50 text-danger",
};

const DOT_STYLES: Record<StatusVariant, string> = {
  neutral: "bg-muted",
  info: "bg-primary",
  success: "bg-emerald-600",
  warning: "bg-amber-600",
  error: "bg-danger",
};

/**
 * Displays a calm, semantic status pill for system readiness and module states.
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
          className={`h-1.5 w-1.5 rounded-full ${DOT_STYLES[variant]}`}
        />
      )}
      <span>{label}</span>
    </span>
  );
}
