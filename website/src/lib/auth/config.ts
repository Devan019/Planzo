import type {
  Account,
  NextAuthConfig,
  Profile,
  User as AuthUser,
} from "next-auth";
import type { JWT } from "next-auth/jwt";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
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

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

function normalizeOptionalImage(rawImage: unknown): string | undefined {
  if (typeof rawImage !== "string") {
    return undefined;
  }
  const trimmed = rawImage.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeGoogleName(rawName: unknown, email: string): string {
  const trimmed = typeof rawName === "string" ? rawName.trim() : "";
  if (trimmed.length >= 2) {
    return trimmed.slice(0, 100);
  }
  const localPart = email.split("@")[0]?.trim() ?? "";
  if (localPart.length >= 2) {
    return localPart.slice(0, 100);
  }
  return "Planzo User";
}

function extractVerifiedGoogleIdentity(
  user: AuthUser,
  account: Account,
  profile?: Profile,
): {
  email: string;
  name: string;
  image?: string;
} | null {
  const providerSubject =
    typeof profile?.sub === "string" && profile.sub.trim().length > 0
      ? profile.sub.trim()
      : typeof account.providerAccountId === "string" &&
          account.providerAccountId.trim().length > 0
        ? account.providerAccountId.trim()
        : "";

  if (!providerSubject) {
    return null;
  }

  // Only trust verified Google email addresses for sign-in and account linking.
  if (profile?.email_verified !== true) {
    return null;
  }

  const rawEmail =
    typeof profile.email === "string"
      ? profile.email
      : typeof user.email === "string"
        ? user.email
        : "";
  const normalizedEmail = rawEmail.trim().toLowerCase();
  if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
    return null;
  }

  const name = normalizeGoogleName(profile.name ?? user.name, normalizedEmail);
  const image = normalizeOptionalImage(profile.picture ?? user.image);

  return {
    email: normalizedEmail,
    name,
    image,
  };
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
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID ?? process.env.AUTH_GOOGLE_ID,
      clientSecret:
        process.env.GOOGLE_CLIENT_SECRET ?? process.env.AUTH_GOOGLE_SECRET,
      checks: ["pkce", "state"],
    }),
  ],
  callbacks: {
    ...edgeAuthConfig.callbacks,
    async signIn({
      user,
      account,
      profile,
    }: {
      user: AuthUser;
      account?: Account | null;
      profile?: Profile;
    }): Promise<boolean> {
      if (account?.provider !== "google") {
        return true;
      }

      const identity = extractVerifiedGoogleIdentity(user, account, profile);
      if (!identity) {
        return false;
      }

      try {
        await connectToDatabase();

        let userRecord = await User.findOne({ email: identity.email });
        if (userRecord) {
          if (userRecord.isActive === false) {
            return false;
          }

          if (identity.image && userRecord.image !== identity.image) {
            userRecord.image = identity.image;
            if (typeof userRecord.save === "function") {
              await userRecord.save();
            } else if (typeof User.findByIdAndUpdate === "function") {
              await User.findByIdAndUpdate(userRecord._id.toString(), {
                $set: { image: identity.image },
              });
            }
          }
        } else {
          try {
            userRecord = await User.create({
              name: identity.name,
              email: identity.email,
              ...(identity.image ? { image: identity.image } : {}),
              role: "user",
            });
          } catch (createError: unknown) {
            if (!isDuplicateKeyError(createError)) {
              throw createError;
            }
            userRecord = await User.findOne({ email: identity.email });
            if (!userRecord || userRecord.isActive === false) {
              return false;
            }
          }
        }

        user.id = userRecord._id.toString();
        user.role = userRecord.role ?? "user";
        user.name = userRecord.name;
        user.email = userRecord.email;
        user.image = userRecord.image ?? identity.image ?? null;

        return true;
      } catch {
        return false;
      }
    },
    async jwt({
      token,
      user,
      account,
      trigger,
      session,
    }: {
      token: JWT;
      user?: AuthUser;
      account?: Account | null;
      profile?: Profile;
      trigger?: "signIn" | "signUp" | "update";
      session?: unknown;
    }): Promise<JWT | null> {
      let resolvedUser = user;

      if (account?.provider === "google" && user?.email) {
        try {
          await connectToDatabase();
          const normalizedEmail = user.email.trim().toLowerCase();
          const dbUser = await User.findOne({ email: normalizedEmail });
          if (!dbUser || dbUser.isActive === false) {
            return null;
          }

          resolvedUser = {
            ...user,
            id: dbUser._id.toString(),
            role: dbUser.role ?? "user",
            name: dbUser.name,
            email: dbUser.email,
            image: dbUser.image ?? user.image ?? null,
          };
          token.sub = dbUser._id.toString();
        } catch {
          return null;
        }
      }

      const nextToken = edgeAuthConfig.callbacks.jwt({
        token,
        user: resolvedUser,
        account,
        trigger,
        session,
      });

      if (!user && nextToken && typeof nextToken.email === "string") {
        try {
          await connectToDatabase();
          const dbUser = await User.findOne({
            email: nextToken.email.trim().toLowerCase(),
          });
          if (dbUser) {
            if (dbUser.isActive === false) {
              return null;
            }
            if (dbUser.passwordChangedAt instanceof Date) {
              const issuedAtMs =
                typeof nextToken.sessionIssuedAtMs === "number"
                  ? nextToken.sessionIssuedAtMs
                  : typeof nextToken.iat === "number"
                    ? nextToken.iat * 1000
                    : null;
              if (
                issuedAtMs !== null &&
                issuedAtMs < dbUser.passwordChangedAt.getTime()
              ) {
                return null;
              }
            }
          }
        } catch {
          // Preserve existing token if database check is unavailable in stateless edge/unit contexts.
        }
      }

      return nextToken;
    },
  },
} satisfies NextAuthConfig;
