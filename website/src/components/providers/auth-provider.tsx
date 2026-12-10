"use client";

import type { ReactNode } from "react";
import { SessionProvider } from "next-auth/react";

export interface AuthProviderProps {
  children: ReactNode;
}

/**
 * Provides Auth.js client session context to interactive client components.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  return <SessionProvider>{children}</SessionProvider>;
}
