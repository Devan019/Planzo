import { auth } from "@/auth";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  image?: string;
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

  const { id, email, name, role, image } = session.user;
  if (!id || !email) {
    return null;
  }

  return {
    id,
    name: name ?? "",
    email,
    role: role ?? "user",
    ...(typeof image === "string" && image.length > 0 ? { image } : {}),
  };
}

export class UnauthorizedError extends Error {
  constructor(message = "Unauthorized: Authentication is required.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Forbidden: Admin access is required.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/**
 * Ensures a valid authenticated JWT session exists, throwing an error otherwise.
 */
export async function requireAuth(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new UnauthorizedError();
  }

  return user;
}

/**
 * Ensures the authenticated user holds the admin role, throwing UnauthorizedError or ForbiddenError otherwise.
 */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireAuth();
  if (user.role.trim().toLowerCase() !== "admin") {
    throw new ForbiddenError();
  }

  return user;
}
