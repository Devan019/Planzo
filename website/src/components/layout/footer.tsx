
"use client";

import Link from "next/link";
import { motion } from "framer-motion";

const footerLinks = [
  { label: "Home", href: "/" },
  { label: "Explore Events", href: "/events" },
  { label: "My Bookings", href: "/bookings" },
  { label: "Sign In", href: "/login" },
];

export function Footer() {
  return (
    <footer className="relative isolate w-full max-w-full overflow-hidden border-t border-[#292524]/10 bg-[#f4eee8] text-[#292524]">
      {/* Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-32 -top-32 -z-10 size-80 rounded-full bg-[#c45a43]/15 blur-[100px] sm:size-[450px]"
      />

      <div className="mx-auto w-full max-w-7xl px-5 pb-7 pt-16 sm:px-8 sm:pt-20 lg:px-12 lg:pt-24">
        {/* Main Statement */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="w-full min-w-0"
        >
          <p className="mb-5 text-[10px] font-semibold tracking-[0.3em] text-[#c45a43] sm:text-xs">
            MAKE EVERY MOMENT COUNT
          </p>

          <h2 className="w-full max-w-full font-serif text-[clamp(3rem,10.5vw,9rem)] font-medium leading-[0.88] tracking-[-0.065em]">
            <span className="block whitespace-nowrap">
              PLAN YOUR
            </span>

            <span className="ml-[6%] block whitespace-nowrap italic text-[#c45a43]">
              EVENT.
            </span>
          </h2>
        </motion.div>

        {/* Brand + Navigation */}
        <div className="mt-16 grid min-w-0 grid-cols-1 gap-10 border-t border-[#292524]/15 pt-9 sm:mt-20 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {/* Brand */}
          <div className="min-w-0">
            <Link
              href="/"
              className="font-serif text-3xl font-bold tracking-[0.16em]"
            >
              PLANZO<span className="text-[#c45a43]">.</span>
            </Link>

            <p className="mt-4 max-w-xs text-sm leading-7 text-[#78716c]">
              From planning to unforgettable experiences. Everything your
              event needs, all in one place.
            </p>
          </div>

          {/* Navigation */}
          <div className="min-w-0">
            <p className="mb-5 text-[10px] font-semibold tracking-[0.25em] text-[#a8a29e]">
              EXPLORE
            </p>

            <nav className="flex flex-col items-start gap-3">
              {footerLinks.map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  className="text-sm text-[#57534e] transition-all duration-300 hover:translate-x-1 hover:text-[#c45a43]"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Brand Promise */}
          <div className="min-w-0">
            <p className="mb-5 text-[10px] font-semibold tracking-[0.25em] text-[#a8a29e]">
              THE PLANZO PROMISE
            </p>

            <p className="max-w-xs text-sm leading-7 text-[#78716c]">
              Discover events. Manage with AI. Book instantly. Spend less
              time planning and more time experiencing.
            </p>

            <p className="mt-5 font-serif text-xl italic text-[#c45a43]">
              Life happens. Planzo it.
            </p>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-12 flex min-w-0 flex-col gap-4 border-t border-[#292524]/15 pt-6 text-[10px] tracking-wide text-[#a8a29e] sm:mt-14 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 PLANZO. ALL RIGHTS RESERVED.</p>

          <p className="tracking-[0.15em]">
            MADE FOR MOMENTS THAT MATTER.
          </p>

          <button
            type="button"
            onClick={() =>
              window.scrollTo({ top: 0, behavior: "smooth" })
            }
            className="w-fit transition-colors hover:text-[#c45a43]"
          >
            BACK TO TOP ↑
          </button>
        </div>
      </div>
    </footer>
  );
}
