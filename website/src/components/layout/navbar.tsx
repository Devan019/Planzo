"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";

function getNavLinkClasses(isActive: boolean): string {
  return isActive
    ? "rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
    : "rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";
}

interface NavLinksProps {
  pathname: string;
  isLoading: boolean;
  isAuthenticated: boolean;
  displayName: string;
  isLoggingOut: boolean;
  onNavigate?: () => void;
  onLogout: () => void;
  layout: "desktop" | "mobile";
}

function NavLinks({
  pathname,
  isLoading,
  isAuthenticated,
  displayName,
  isLoggingOut,
  onNavigate,
  onLogout,
  layout,
}: NavLinksProps) {
  const isMobile = layout === "mobile";

  return (
    <>
      <Link
        href="/"
        onClick={onNavigate}
        className={getNavLinkClasses(pathname === "/")}
      >
        Home
      </Link>

      {isLoading ? (
        <div
          role="status"
          aria-label="Loading session"
          className={`animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800 ${
            isMobile ? "h-9 w-full" : "h-8 w-36"
          }`}
        />
      ) : isAuthenticated ? (
        <>
          <Link
            href="/dashboard"
            onClick={onNavigate}
            className={getNavLinkClasses(pathname === "/dashboard")}
          >
            Dashboard
          </Link>
          <span
            className={`text-sm font-medium text-zinc-700 dark:text-zinc-300 ${
              isMobile ? "px-3 py-1.5" : "px-2"
            }`}
          >
            {displayName}
          </span>
          <button
            type="button"
            disabled={isLoggingOut}
            onClick={onLogout}
            className={`rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 ${
              isMobile ? "text-left" : ""
            }`}
          >
            {isLoggingOut ? "Logging out..." : "Logout"}
          </button>
        </>
      ) : (
        <>
          <Link
            href="/login"
            onClick={onNavigate}
            className={getNavLinkClasses(pathname === "/login")}
          >
            Login
          </Link>
          <Link
            href="/register"
            onClick={onNavigate}
            className={getNavLinkClasses(pathname === "/register")}
          >
            Register
          </Link>
        </>
      )}
    </>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const isLoading = status === "loading";
  const isAuthenticated = status === "authenticated" && Boolean(session?.user);
  const displayName =
    session?.user?.name?.trim() || session?.user?.email || "Account";

  async function handleLogout() {
    setIsLoggingOut(true);
    setIsMenuOpen(false);
    try {
      await signOut({ callbackUrl: "/" });
    } finally {
      setIsLoggingOut(false);
    }
  }

  function closeMenu() {
    setIsMenuOpen(false);
  }

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
      <nav
        aria-label="Primary"
        className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-3 sm:px-6"
      >
        <Link
          href="/"
          onClick={closeMenu}
          className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"
        >
          Planzo
        </Link>

        <button
          type="button"
          aria-label="Toggle navigation menu"
          aria-expanded={isMenuOpen}
          onClick={() => setIsMenuOpen((prev) => !prev)}
          className="inline-flex items-center justify-center rounded-lg border border-zinc-200 p-2 text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 md:hidden"
        >
          <svg
            aria-hidden="true"
            className="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {isMenuOpen ? (
              <path d="M18 6 6 18M6 6l12 12" />
            ) : (
              <path d="M4 6h16M4 12h16M4 18h16" />
            )}
          </svg>
        </button>

        <div className="hidden items-center gap-2 md:flex">
          <NavLinks
            pathname={pathname}
            isLoading={isLoading}
            isAuthenticated={isAuthenticated}
            displayName={displayName}
            isLoggingOut={isLoggingOut}
            onLogout={handleLogout}
            layout="desktop"
          />
        </div>
      </nav>

      {isMenuOpen ? (
        <div
          data-testid="mobile-nav-menu"
          className="border-t border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950 md:hidden"
        >
          <div className="flex flex-col gap-2">
            <NavLinks
              pathname={pathname}
              isLoading={isLoading}
              isAuthenticated={isAuthenticated}
              displayName={displayName}
              isLoggingOut={isLoggingOut}
              onNavigate={closeMenu}
              onLogout={handleLogout}
              layout="mobile"
            />
          </div>
        </div>
      ) : null}
    </header>
  );
}
