import Link from "next/link";

export interface DashboardSidebarProps {
  userName: string;
  userRole: string;
}

const SIDEBAR_ITEMS = [
  { label: "Overview", href: "/dashboard", active: true, external: false },
  { label: "Home", href: "/", active: false, external: false },
  { label: "System Health", href: "/api/health", active: false, external: true },
] as const;

/**
 * Refined workspace sidebar for authenticated Planzo pages.
 */
export function DashboardSidebar({
  userName,
  userRole,
}: DashboardSidebarProps) {
  return (
    <aside
      aria-label="Workspace navigation"
      className="w-full shrink-0 rounded-2xl border border-border bg-surface-muted/70 p-4 lg:w-60"
    >
      <div className="border-b border-border pb-4">
        <p className="text-xs font-medium uppercase tracking-wider text-muted">
          Workspace
        </p>
        <p className="mt-1 truncate font-serif text-base font-medium text-foreground">
          {userName}
        </p>
        <span className="mt-2 inline-flex items-center rounded-full border border-primary/25 bg-primary-soft px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wide text-primary">
          {userRole}
        </span>
      </div>

      <nav className="mt-4 flex flex-wrap gap-1.5 lg:flex-col">
        {SIDEBAR_ITEMS.map((item) => {
          const itemClassName = item.active
            ? "inline-flex items-center gap-2.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-sm font-medium text-foreground shadow-[0_1px_2px_rgba(41,37,36,0.04)]"
            : "inline-flex items-center gap-2.5 rounded-xl px-3.5 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface/70 hover:text-foreground";

          const content = (
            <>
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  item.active ? "bg-primary" : "bg-border"
                }`}
              />
              <span>{item.label}</span>
            </>
          );

          if (item.external) {
            return (
              <a key={item.label} href={item.href} className={itemClassName}>
                {content}
              </a>
            );
          }

          return (
            <Link key={item.label} href={item.href} className={itemClassName}>
              {content}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
