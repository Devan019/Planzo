import type { NextAuthConfig, Session, User as AuthUser } from "next-auth";
import type { JWT } from "next-auth/jwt";

/**
 * Edge-compatible Auth.js configuration without database or Node-only imports.
 * Used directly by Next.js proxy/middleware and extended with Credentials in Node runtime.
 */
export const edgeAuthConfig = {
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  providers: [],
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
        token.sessionIssuedAtMs = Date.now();
        if (user.email) {
          token.email = user.email;
        }
        if (user.name) {
          token.name = user.name;
        }
        if (typeof user.image === "string" && user.image.length > 0) {
          token.image = user.image;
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
        const image = token.image ?? token.picture;
        if (typeof image === "string" && image.length > 0) {
          session.user.image = image;
        }
      }

      return session;
    },
  },
} satisfies NextAuthConfig;
