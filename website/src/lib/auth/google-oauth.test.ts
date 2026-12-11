import type {
  Account,
  NextAuthConfig,
  Profile,
  Session,
  User as AuthUser,
} from "next-auth";
import type { JWT } from "next-auth/jwt";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface StoredUserDoc {
  _id: { toString(): string };
  name: string;
  email: string;
  image?: string;
  passwordHash?: string;
  role: string;
  isActive: boolean;
  save: () => Promise<StoredUserDoc>;
}

const {
  mockConnectToDatabase,
  mockFindOne,
  mockCreate,
  mockFindByIdAndUpdate,
  mockUpdateOne,
  mockVerifyPassword,
} = vi.hoisted(() => ({
  mockConnectToDatabase: vi.fn(),
  mockFindOne: vi.fn(),
  mockCreate: vi.fn(),
  mockFindByIdAndUpdate: vi.fn(),
  mockUpdateOne: vi.fn(),
  mockVerifyPassword: vi.fn(),
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/user", () => ({
  User: {
    findOne: mockFindOne,
    create: mockCreate,
    findByIdAndUpdate: mockFindByIdAndUpdate,
    updateOne: mockUpdateOne,
  },
}));

vi.mock("@/lib/auth/password", () => ({
  verifyPassword: mockVerifyPassword,
}));

import { authConfig, authorizeCredentials } from "@/lib/auth/config";

const typedAuthConfig: NextAuthConfig = authConfig;

interface NormalizedProviderShape {
  id?: string;
  name?: string;
  type?: string;
  checks?: string[];
  options?: {
    id?: string;
    checks?: string[];
    allowDangerousEmailAccountLinking?: boolean;
  };
  allowDangerousEmailAccountLinking?: boolean;
}

function getResolvedProviders(): NormalizedProviderShape[] {
  return authConfig.providers.map((provider) => {
    if (typeof provider === "function") {
      return (provider as () => NormalizedProviderShape)();
    }
    return provider as NormalizedProviderShape;
  });
}

function createStoredUser(
  overrides: Partial<StoredUserDoc> = {},
): StoredUserDoc {
  const doc: StoredUserDoc = {
    _id: { toString: () => "6758c0010000000000000501" },
    name: "Priya Nair",
    email: "priya@example.com",
    role: "user",
    isActive: true,
    save: vi.fn(async () => doc),
    ...overrides,
  };
  return doc;
}

function createGoogleAccount(overrides: Partial<Account> = {}): Account {
  return {
    provider: "google",
    type: "oidc",
    providerAccountId: "google-sub-123456",
    access_token: "mock-access-token",
    id_token: "mock-id-token",
    token_type: "bearer",
    ...overrides,
  };
}

function createGoogleProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    sub: "google-sub-123456",
    name: "Priya Nair",
    email: "priya@example.com",
    email_verified: true,
    picture: "https://lh3.googleusercontent.com/a/priya-avatar",
    ...overrides,
  };
}

describe("Auth.js Google OAuth configuration and callbacks", () => {
  beforeEach(() => {
    mockConnectToDatabase.mockReset();
    mockFindOne.mockReset();
    mockCreate.mockReset();
    mockFindByIdAndUpdate.mockReset();
    mockUpdateOne.mockReset();
    mockVerifyPassword.mockReset();

    mockConnectToDatabase.mockResolvedValue({});
  });

  describe("provider & security configuration", () => {
    it("registers the Google OAuth provider alongside Credentials", () => {
      const providers = getResolvedProviders();
      const googleProvider = providers.find((p) => (p.options?.id ?? p.id) === "google");
      const credentialsProvider = providers.find(
        (p) => (p.options?.id ?? p.id) === "credentials" || p.type === "credentials",
      );

      expect(googleProvider).toBeDefined();
      expect(credentialsProvider).toBeDefined();
    });

    it("enforces both PKCE and OAuth state checks on the Google provider", () => {
      const providers = getResolvedProviders();
      const googleProvider = providers.find((p) => (p.options?.id ?? p.id) === "google");

      expect(googleProvider).toBeDefined();
      const configuredChecks =
        googleProvider?.options?.checks ?? googleProvider?.checks ?? [];

      expect(configuredChecks).toContain("pkce");
      expect(configuredChecks).toContain("state");
    });

    it("does not enable blind allowDangerousEmailAccountLinking without verification", () => {
      const providers = getResolvedProviders();
      const googleProvider = providers.find((p) => (p.options?.id ?? p.id) === "google");

      expect(googleProvider).toBeDefined();
      const dangerousLinking =
        googleProvider?.options?.allowDangerousEmailAccountLinking ??
        googleProvider?.allowDangerousEmailAccountLinking;

      expect(dangerousLinking).not.toBe(true);
    });
  });

  describe("signIn callback — Google user registration, linking, and validation", () => {
    it("defines a signIn callback on authConfig", () => {
      expect(typedAuthConfig.callbacks?.signIn).toBeTypeOf("function");
    });

    it("registers a new user on first Google sign-in with mapped profile fields and no passwordHash", async () => {
      const signInCallback = typedAuthConfig.callbacks?.signIn;
      expect(signInCallback).toBeTypeOf("function");

      mockFindOne.mockResolvedValue(null);
      const createdDoc = createStoredUser({
        _id: { toString: () => "6758c0010000000000000901" },
        name: "Aarav Verma",
        email: "aarav.verma@example.com",
        image: "https://lh3.googleusercontent.com/a/aarav",
        role: "user",
      });
      mockCreate.mockResolvedValue(createdDoc);

      const authUser: AuthUser = {
        id: "ephemeral-oauth-uuid",
        name: "  Aarav Verma  ",
        email: "  AARAV.VERMA@Example.COM ",
        image: "https://lh3.googleusercontent.com/a/aarav",
      };

      const allowed = await signInCallback!({
        user: authUser,
        account: createGoogleAccount({ providerAccountId: "google-sub-901" }),
        profile: createGoogleProfile({
          sub: "google-sub-901",
          name: "  Aarav Verma  ",
          email: "  AARAV.VERMA@Example.COM ",
          email_verified: true,
          picture: "https://lh3.googleusercontent.com/a/aarav",
        }),
      });

      expect(allowed).toBe(true);
      expect(mockConnectToDatabase).toHaveBeenCalledTimes(1);
      expect(mockFindOne).toHaveBeenCalledWith({
        email: "aarav.verma@example.com",
      });
      expect(mockCreate).toHaveBeenCalledTimes(1);

      const createPayload = mockCreate.mock.calls[0]?.[0] as Record<
        string,
        unknown
      >;
      expect(createPayload).toMatchObject({
        name: "Aarav Verma",
        email: "aarav.verma@example.com",
        image: "https://lh3.googleusercontent.com/a/aarav",
        role: "user",
      });
      expect(createPayload.passwordHash).toBeUndefined();
    });

    it("signs in an existing user with the same verified email without creating a duplicate account", async () => {
      const signInCallback = typedAuthConfig.callbacks?.signIn;
      expect(signInCallback).toBeTypeOf("function");

      const existingUser = createStoredUser({
        _id: { toString: () => "6758c0010000000000000777" },
        name: "Existing Credentials User",
        email: "existing@example.com",
        passwordHash: "$2b$10$existingbcrypt",
        role: "admin",
        isActive: true,
      });
      mockFindOne.mockResolvedValue(existingUser);

      const allowed = await signInCallback!({
        user: {
          id: "ephemeral-oauth-uuid",
          name: "Existing Credentials User",
          email: "existing@example.com",
          image: "https://lh3.googleusercontent.com/a/existing",
        },
        account: createGoogleAccount(),
        profile: createGoogleProfile({
          email: "EXISTING@example.com",
          email_verified: true,
          picture: "https://lh3.googleusercontent.com/a/existing",
        }),
      });

      expect(allowed).toBe(true);
      expect(mockFindOne).toHaveBeenCalledWith({ email: "existing@example.com" });
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it("rejects unverified Google email addresses and does not link or create accounts", async () => {
      const signInCallback = typedAuthConfig.callbacks?.signIn;
      expect(signInCallback).toBeTypeOf("function");

      const existingUser = createStoredUser({
        email: "victim@example.com",
        passwordHash: "$2b$10$existingbcrypt",
      });
      mockFindOne.mockResolvedValue(existingUser);

      const unverifiedFalse = await signInCallback!({
        user: {
          id: "ephemeral-uuid",
          name: "Attacker",
          email: "victim@example.com",
        },
        account: createGoogleAccount(),
        profile: createGoogleProfile({
          email: "victim@example.com",
          email_verified: false,
        }),
      });

      const unverifiedMissing = await signInCallback!({
        user: {
          id: "ephemeral-uuid-2",
          name: "Attacker",
          email: "victim@example.com",
        },
        account: createGoogleAccount(),
        profile: createGoogleProfile({
          email: "victim@example.com",
          email_verified: undefined,
        }),
      });

      expect(unverifiedFalse).toBe(false);
      expect(unverifiedMissing).toBe(false);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it("rejects missing or invalid Google profile email and subject safely without database writes", async () => {
      const signInCallback = typedAuthConfig.callbacks?.signIn;
      expect(signInCallback).toBeTypeOf("function");

      const missingEmailResult = await signInCallback!({
        user: { id: "u1", name: "No Email", email: undefined },
        account: createGoogleAccount(),
        profile: createGoogleProfile({ email: undefined, email_verified: true }),
      });

      const invalidEmailResult = await signInCallback!({
        user: { id: "u2", name: "Bad Email", email: "not-an-email" },
        account: createGoogleAccount(),
        profile: createGoogleProfile({
          email: "not-an-email",
          email_verified: true,
        }),
      });

      const missingSubResult = await signInCallback!({
        user: { id: "u3", name: "No Sub", email: "nosub@example.com" },
        account: createGoogleAccount({ providerAccountId: "" }),
        profile: createGoogleProfile({
          sub: undefined,
          email: "nosub@example.com",
          email_verified: true,
        }),
      });

      expect(missingEmailResult).toBe(false);
      expect(invalidEmailResult).toBe(false);
      expect(missingSubResult).toBe(false);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it("handles missing optional profile picture safely on first Google sign-in", async () => {
      const signInCallback = typedAuthConfig.callbacks?.signIn;
      expect(signInCallback).toBeTypeOf("function");

      mockFindOne.mockResolvedValue(null);
      mockCreate.mockResolvedValue(
        createStoredUser({
          _id: { toString: () => "6758c0010000000000000902" },
          name: "Neha Kapoor",
          email: "neha@example.com",
        }),
      );

      const allowed = await signInCallback!({
        user: {
          id: "ephemeral-uuid",
          name: "Neha Kapoor",
          email: "neha@example.com",
        },
        account: createGoogleAccount(),
        profile: createGoogleProfile({
          name: "Neha Kapoor",
          email: "neha@example.com",
          email_verified: true,
          picture: undefined,
        }),
      });

      expect(allowed).toBe(true);
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });

    it("rejects deactivated user accounts on Google sign-in", async () => {
      const signInCallback = typedAuthConfig.callbacks?.signIn;
      expect(signInCallback).toBeTypeOf("function");

      mockFindOne.mockResolvedValue(
        createStoredUser({
          email: "disabled@example.com",
          isActive: false,
        }),
      );

      const allowed = await signInCallback!({
        user: {
          id: "ephemeral-uuid",
          name: "Disabled User",
          email: "disabled@example.com",
        },
        account: createGoogleAccount(),
        profile: createGoogleProfile({
          email: "disabled@example.com",
          email_verified: true,
        }),
      });

      expect(allowed).toBe(false);
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it("returns false safely when database connection or lookup fails during Google sign-in", async () => {
      const signInCallback = typedAuthConfig.callbacks?.signIn;
      expect(signInCallback).toBeTypeOf("function");

      mockConnectToDatabase.mockRejectedValue(new Error("MongoDB unavailable"));

      const allowed = await signInCallback!({
        user: {
          id: "ephemeral-uuid",
          name: "Priya Nair",
          email: "priya@example.com",
        },
        account: createGoogleAccount(),
        profile: createGoogleProfile(),
      });

      expect(allowed).toBe(false);
    });
  });

  describe("JWT and session callbacks for Google profile mapping", () => {
    it("maps user id, role, email, name, and image into JWT and Session without leaking passwordHash", async () => {
      const jwtCallback = typedAuthConfig.callbacks?.jwt;
      const sessionCallback = typedAuthConfig.callbacks?.session;
      expect(jwtCallback).toBeTypeOf("function");
      expect(sessionCallback).toBeTypeOf("function");

      const persistedUser = createStoredUser({
        _id: { toString: () => "6758c0010000000000000888" },
        name: "Rohan Sharma",
        email: "rohan@example.com",
        image: "https://lh3.googleusercontent.com/a/rohan",
        role: "user",
      });
      mockFindOne.mockResolvedValue(persistedUser);

      const token = await jwtCallback!({
        token: { sub: "ephemeral-oauth-uuid", email: "rohan@example.com" },
        user: {
          id: "ephemeral-oauth-uuid",
          name: "Rohan Sharma",
          email: "rohan@example.com",
          image: "https://lh3.googleusercontent.com/a/rohan",
        },
        account: createGoogleAccount(),
        profile: createGoogleProfile({
          name: "Rohan Sharma",
          email: "rohan@example.com",
          picture: "https://lh3.googleusercontent.com/a/rohan",
        }),
        trigger: "signIn",
      });

      expect(token).toMatchObject({
        id: "6758c0010000000000000888",
        role: "user",
        email: "rohan@example.com",
        name: "Rohan Sharma",
        image: "https://lh3.googleusercontent.com/a/rohan",
      });

      expect(token).not.toBeNull();

      const sessionArgs = {
        session: {
          user: {
            id: "",
            name: "Rohan Sharma",
            email: "rohan@example.com",
            image: null,
          },
          expires: new Date(Date.now() + 3600_000).toISOString(),
        } satisfies Session,
        token: token as JWT,
      } as Parameters<
        NonNullable<NonNullable<NextAuthConfig["callbacks"]>["session"]>
      >[0];

      const session = await sessionCallback!(sessionArgs);

      expect(session.user).toMatchObject({
        id: "6758c0010000000000000888",
        role: "user",
        email: "rohan@example.com",
        name: "Rohan Sharma",
        image: "https://lh3.googleusercontent.com/a/rohan",
      });
      expect(session.user).not.toHaveProperty("passwordHash");
    });

    it("keeps existing credentials authorization working alongside Google OAuth", async () => {
      mockFindOne.mockResolvedValue(
        createStoredUser({
          _id: { toString: () => "6758c0010000000000000123" },
          name: "Credentials User",
          email: "creds@example.com",
          passwordHash: "$2b$10$validhash",
          role: "user",
        }),
      );
      mockVerifyPassword.mockResolvedValue(true);

      const result = await authorizeCredentials({
        email: "creds@example.com",
        password: "StrongPassword!1",
      });

      expect(result).toEqual({
        id: "6758c0010000000000000123",
        name: "Credentials User",
        email: "creds@example.com",
        role: "user",
      });
    });
  });
});
