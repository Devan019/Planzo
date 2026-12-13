
"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { motion } from "framer-motion";

function getNavLinkClasses(isActive: boolean): string {
  return isActive
    ? "rounded-xl bg-surface-muted px-3.5 py-2 text-sm font-medium text-foreground transition-colors"
    : "rounded-xl px-3.5 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-muted/70 hover:text-foreground";
}

interface NavLinksProps {
  pathname: string;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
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
  isAdmin,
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
          className={`rounded-xl border border-border bg-surface-muted ${
            isMobile ? "h-9 w-full" : "h-8 w-32"
          }`}
        />
      ) : isAuthenticated ? (
        <>
          {isAdmin && (
            <Link
              href="/organize"
              onClick={onNavigate}
              className={getNavLinkClasses(pathname.startsWith("/organize"))}
            >
              Organize
            </Link>
          )}

          <Link
            href="/events"
            onClick={onNavigate}
            className={getNavLinkClasses(pathname.startsWith("/events"))}
          >
            Events
          </Link>

          <Link
            href="/bookings"
            onClick={onNavigate}
            className={getNavLinkClasses(pathname.startsWith("/bookings"))}
          >
            My Bookings
          </Link>

          <span
            className={`inline-flex items-center rounded-xl border border-border bg-surface text-sm font-medium text-foreground ${
              isMobile ? "px-3.5 py-2" : "px-3 py-1.5"
            }`}
          >
            {displayName}
          </span>

          <button
            type="button"
            disabled={isLoggingOut}
            onClick={onLogout}
            className={`rounded-xl border border-border bg-surface px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60 ${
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
            className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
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

  const isAdmin =
    isAuthenticated &&
    typeof session?.user?.role === "string" &&
    session.user.role.trim().toLowerCase() === "admin";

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
    <header className="planzo-navbar sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-xs">
      <nav
        aria-label="Primary"
        className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3.5 sm:px-8"
      >
        {/* Animated Planzo Logo */}
        <Link
          href="/"
          onClick={closeMenu}
          className="inline-flex items-center gap-2.5 text-xl font-medium tracking-tight text-foreground"
        >
          <motion.div
            aria-hidden="true"
            animate={{ y: [0, -3, 0] }}
            transition={{
              duration: 3,
              repeat: Infinity,
              ease: "easeInOut",
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-white"
          >
            P
          </motion.div>

          <span className="font-serif">Planzo</span>
        </Link>

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          aria-label="Toggle navigation menu"
          aria-expanded={isMenuOpen}
          onClick={() => setIsMenuOpen((prev) => !prev)}
          className="inline-flex items-center justify-center rounded-xl border border-border bg-surface p-2 text-foreground transition-colors hover:bg-surface-muted md:hidden"
        >
          <svg
            aria-hidden="true"
            className="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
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

        {/* Desktop Navigation */}
        <div className="hidden items-center gap-2 md:flex">
          <NavLinks
            pathname={pathname}
            isLoading={isLoading}
            isAuthenticated={isAuthenticated}
            isAdmin={isAdmin}
            displayName={displayName}
            isLoggingOut={isLoggingOut}
            onLogout={handleLogout}
            layout="desktop"
          />
        </div>
      </nav>

      {/* Mobile Navigation */}
      {isMenuOpen ? (
        <div
          data-testid="mobile-nav-menu"
          className="border-t border-border bg-background px-4 py-4 md:hidden"
        >
          <div className="flex flex-col gap-2">
            <NavLinks
              pathname={pathname}
              isLoading={isLoading}
              isAuthenticated={isAuthenticated}
              isAdmin={isAdmin}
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
