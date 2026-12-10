import { auth } from "@/auth";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

/**
 * Returns the authenticated user from the active JWT session, or null if unauthenticated or expired.
 */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const session = await auth();

  if (!session?.user) {
    return null;
  }

  if (session.expires) {
    const expiresAt = Date.parse(session.expires);
    if (!Number.isNaN(expiresAt) && expiresAt <= Date.now()) {
      return null;
    }
  }

  const { id, email, name, role } = session.user;
  if (!id || !email) {
    return null;
  }

  return {
    id,
    name: name ?? "",
    email,
    role: role ?? "user",
  };
}

/**
 * Ensures a valid authenticated JWT session exists, throwing an error otherwise.
 */
export async function requireAuth(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Unauthorized: Authentication is required.");
  }

  return user;
}
