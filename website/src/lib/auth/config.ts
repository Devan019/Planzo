import type { NextAuthConfig, Session, User as AuthUser } from "next-auth";
import type { JWT } from "next-auth/jwt";
import Credentials from "next-auth/providers/credentials";
import { verifyPassword } from "@/lib/auth/password";
import { validateLoginInput } from "@/lib/auth/validation";
import { connectToDatabase } from "@/lib/db/mongoose";
import { User } from "@/models/user";

export interface AuthenticatedUserPayload {
  id: string;
  name: string;
  email: string;
  role: string;
}

/**
 * Verifies email/password credentials against MongoDB for Auth.js Credentials provider.
 */
export async function authorizeCredentials(
  credentials: unknown,
): Promise<AuthenticatedUserPayload | null> {
  const validation = validateLoginInput(credentials);
  if (!validation.success) {
    return null;
  }

  try {
    await connectToDatabase();

    const userRecord = await User.findOne({ email: validation.data.email });
    if (!userRecord || !userRecord.passwordHash) {
      return null;
    }

    if (userRecord.isActive === false) {
      return null;
    }

    const isPasswordValid = await verifyPassword(
      validation.data.password,
      userRecord.passwordHash,
    );

    if (!isPasswordValid) {
      return null;
    }

    return {
      id: userRecord._id.toString(),
      name: userRecord.name,
      email: userRecord.email,
      role: userRecord.role ?? "user",
    };
  } catch {
    return null;
  }
}

export const authConfig = {
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/login",
  },
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: authorizeCredentials,
    }),
  ],
  callbacks: {
    jwt({
      token,
      user,
      trigger,
      session,
    }: {
      token: JWT;
      user?: AuthUser;
      account?: unknown;
      trigger?: "signIn" | "signUp" | "update";
      session?: unknown;
    }): JWT {
      if (user) {
        token.id = user.id ?? token.sub;
        token.role = user.role ?? "user";
        if (user.email) {
          token.email = user.email;
        }
        if (user.name) {
          token.name = user.name;
        }
      }

      if (
        trigger === "update" &&
        typeof session === "object" &&
        session !== null &&
        "name" in session &&
        typeof session.name === "string" &&
        session.name.trim().length > 0
      ) {
        token.name = session.name.trim();
      }

      return token;
    },
    session({
      session,
      token,
    }: {
      session: Session;
      token: JWT;
    }): Session {
      if (session.user) {
        session.user.id = token.id ?? token.sub ?? "";
        session.user.role = token.role ?? "user";
        if (token.email) {
          session.user.email = token.email;
        }
        if (token.name) {
          session.user.name = token.name;
        }
      }

      return session;
    },
  },
} satisfies NextAuthConfig;
