"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  AdminAiAssistant,
  type AdminAiChatSessionState,
  INITIAL_ADMIN_AI_CHAT_STATE,
} from "@/components/admin/admin-ai-assistant";

const HIDDEN_AGENT_ROUTES = new Set([
  "/",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
]);

/**
 * Floating bottom-right AI Task Agent launcher rendered across authenticated admin pages.
 */
export function AdminAiAgentLauncher() {
  const { data: session, status } = useSession();
  const pathname = usePathname() || "/";
  const [isOpen, setIsOpen] = useState(false);
  const [chatSession, setChatSession] = useState<AdminAiChatSessionState>(
    INITIAL_ADMIN_AI_CHAT_STATE,
  );

  const isAdmin =
    status === "authenticated" &&
    typeof session?.user?.role === "string" &&
    session.user.role.trim().toLowerCase() === "admin";

  if (!isAdmin || HIDDEN_AGENT_ROUTES.has(pathname)) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-40 flex flex-col items-end sm:bottom-6 sm:right-6">
      {isOpen ? (
        <aside
          id="admin-ai-agent-panel"
          role="dialog"
          aria-label="Planzo Admin Task Agent"
          className="pointer-events-auto mb-3 flex max-h-[min(80vh,42rem)] w-[min(calc(100vw-2.5rem),32rem)] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-border bg-surface-muted/80 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-primary"
              />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-foreground">
                Planzo Task Agent
              </span>
            </div>

            <button
              type="button"
              aria-label="Close AI Task Agent panel"
              onClick={() => setIsOpen(false)}
              className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
            >
              Close
            </button>
          </div>

          <div className="overflow-y-auto p-5">
            <AdminAiAssistant
              variant="panel"
              sessionState={chatSession}
              onSessionStateChange={setChatSession}
            />
          </div>
        </aside>
      ) : null}

      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls="admin-ai-agent-panel"
        onClick={() => setIsOpen((prev) => !prev)}
        className="pointer-events-auto inline-flex items-center gap-2.5 rounded-full bg-primary px-5 py-3 text-sm font-medium text-white shadow-lg transition-all hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-white/90" />
        <span>{isOpen ? "Close AI Agent" : "AI Task Agent"}</span>
      </button>
    </div>
  );
}
