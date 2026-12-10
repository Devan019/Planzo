import type { NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { edgeAuthConfig } from "@/lib/auth/edge-config";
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
  ...edgeAuthConfig,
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
} satisfies NextAuthConfig;
