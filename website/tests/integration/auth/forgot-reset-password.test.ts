// @vitest-environment node
import { generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface StoredUser {
  _id: { toString(): string };
  name: string;
  email: string;
  image?: string;
  passwordHash?: string;
  passwordResetTokenHash?: string | null;
  passwordResetExpiresAt?: Date | null;
  passwordChangedAt?: Date | null;
  role: string;
  isActive: boolean;
  save: () => Promise<StoredUser>;
}

const {
  originalProcessEnv,
  userStore,
  cookieState,
  mockConnectToDatabase,
  mockFindOne,
  mockCreate,
  mockFindByIdAndUpdate,
  mockFindOneAndUpdate,
  mockUpdateOne,
  mockResendSend,
} = vi.hoisted(() => {
  const savedEnv = { ...process.env };
  process.env.AUTH_SECRET = "super-secret-test-auth-secret-32-chars-minimum";
  process.env.AUTH_TRUST_HOST = "true";
  delete process.env.AUTH_URL;
  delete process.env.NEXTAUTH_URL;
  process.env.GOOGLE_CLIENT_ID =
    "test-google-client-id.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
  process.env.AUTH_GOOGLE_ID =
    "test-google-client-id.apps.googleusercontent.com";
  process.env.AUTH_GOOGLE_SECRET = "test-google-client-secret";

  return {
    originalProcessEnv: savedEnv,
    userStore: [] as StoredUser[],
    cookieState: { header: "" },
    mockConnectToDatabase: vi.fn(),
    mockFindOne: vi.fn(),
    mockCreate: vi.fn(),
    mockFindByIdAndUpdate: vi.fn(),
    mockFindOneAndUpdate: vi.fn(),
    mockUpdateOne: vi.fn(),
    mockResendSend: vi.fn(),
  };
});

vi.mock("next/headers", () => ({
  headers: () =>
    new Headers({
      host: "localhost:3000",
      "x-forwarded-proto": "http",
      ...(cookieState.header ? { cookie: cookieState.header } : {}),
    }),
  cookies: () => ({
    getAll: () => [],
    get: () => undefined,
  }),
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/user", () => ({
  User: {
    findOne: mockFindOne,
    create: mockCreate,
    findByIdAndUpdate: mockFindByIdAndUpdate,
    findOneAndUpdate: mockFindOneAndUpdate,
    updateOne: mockUpdateOne,
  },
}));

vi.mock("resend", () => ({
  Resend: class MockResend {
    emails = {
      send: mockResendSend,
    };
  },
}));

import { GET, POST as authPost } from "@/app/api/auth/[...nextauth]/route";
import { POST as forgotPasswordPost } from "@/app/api/auth/forgot-password/route";
import { POST as resetPasswordPost } from "@/app/api/auth/reset-password/route";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { getCurrentUser, requireAuth } from "@/lib/auth/session";

const TEST_ORIGIN = "http://localhost:3000";
const CONFIGURED_APP_URL = "https://app.planzo.test";
const TEST_GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
const TEST_GOOGLE_CLIENT_SECRET = "test-google-client-secret";
const TEST_AUTH_SECRET = "super-secret-test-auth-secret-32-chars-minimum";
const TEST_KEY_ID = "google-test-kid-reset";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});

const PUBLIC_JWK = {
  ...(publicKey.export({ format: "jwk" }) as Record<string, unknown>),
  kid: TEST_KEY_ID,
  alg: "RS256",
  use: "sig",
};

function createSignedIdToken(claims: Record<string, unknown>): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: "RS256", kid: TEST_KEY_ID, typ: "JWT" }),
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iss: "https://accounts.google.com",
      aud: TEST_GOOGLE_CLIENT_ID,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
      ...claims,
    }),
  ).toString("base64url");
  const signingInput = `${header}.${payload}`;
  const signature = cryptoSign(
    "RSA-SHA256",
    Buffer.from(signingInput),
    privateKey,
  ).toString("base64url");
  return `${signingInput}.${signature}`;
}

function createUserDoc(
  data: Omit<StoredUser, "save" | "_id" | "isActive" | "role"> & {
    id?: string;
    role?: string;
    isActive?: boolean;
  },
): StoredUser {
  const id =
    data.id ??
    `6758c001000000000000${String(userStore.length + 1).padStart(4, "0")}`;
  const doc: StoredUser = {
    _id: { toString: () => id },
    name: data.name,
    email: data.email.trim().toLowerCase(),
    image: data.image,
    passwordHash: data.passwordHash,
    passwordResetTokenHash: data.passwordResetTokenHash,
    passwordResetExpiresAt: data.passwordResetExpiresAt,
    passwordChangedAt: data.passwordChangedAt,
    role: data.role ?? "user",
    isActive: data.isActive ?? true,
    save: async () => doc,
  };
  return doc;
}

function matchesFilter(
  doc: StoredUser,
  filter: Record<string, unknown>,
): boolean {
  for (const [key, expected] of Object.entries(filter)) {
    if (key === "_id") {
      if (doc._id.toString() !== String(expected)) {
        return false;
      }
      continue;
    }

    const actual = (doc as unknown as Record<string, unknown>)[key];

    if (
      typeof expected === "object" &&
      expected !== null &&
      !Array.isArray(expected) &&
      !(expected instanceof Date)
    ) {
      const ops = expected as Record<string, unknown>;
      if ("$gt" in ops) {
        const gtVal = ops.$gt;
        if (!(actual instanceof Date)) {
          return false;
        }
        const threshold =
          gtVal instanceof Date ? gtVal.getTime() : Number(gtVal);
        if (!(actual.getTime() > threshold)) {
          return false;
        }
      }
      if ("$ne" in ops && actual === ops.$ne) {
        return false;
      }
      continue;
    }

    if (key === "email" && typeof expected === "string") {
      if (doc.email !== expected.trim().toLowerCase()) {
        return false;
      }
      continue;
    }

    if (actual !== expected) {
      return false;
    }
  }
  return true;
}

function applyMongooseUpdate(
  doc: StoredUser,
  update: Record<string, unknown>,
): void {
  const setFields = update.$set as Record<string, unknown> | undefined;
  const unsetFields = update.$unset as Record<string, unknown> | undefined;

  if (setFields) {
    Object.assign(doc, setFields);
  }
  if (unsetFields) {
    for (const key of Object.keys(unsetFields)) {
      delete (doc as unknown as Record<string, unknown>)[key];
    }
  }
  if (!setFields && !unsetFields) {
    Object.assign(doc, update);
  }
}

class TestCookieJar {
  private readonly cookies = new Map<string, string>();

  absorb(response: Response): void {
    const setCookies =
      typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : [];
    for (const rawCookie of setCookies) {
      const [pair, ...attributes] = rawCookie.split(";");
      const separatorIdx = pair.indexOf("=");
      if (separatorIdx <= 0) continue;
      const name = pair.slice(0, separatorIdx).trim();
      const value = pair.slice(separatorIdx + 1).trim();
      const isCleared =
        value === "" ||
        attributes.some((attr) => attr.trim().toLowerCase() === "max-age=0");
      if (isCleared) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
    cookieState.header = this.toHeader();
  }

  toHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }

  hasCookieContaining(fragment: string): boolean {
    return Array.from(this.cookies.keys()).some((name) =>
      name.includes(fragment),
    );
  }

  clear(): void {
    this.cookies.clear();
    cookieState.header = "";
  }
}

function createJsonRequest(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(`${TEST_ORIGIN}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function extractResetTokenFromLastEmail(): string {
  const lastCall = mockResendSend.mock.calls.at(-1)?.[0] as
    | { html?: string; text?: string }
    | undefined;
  const combined = `${lastCall?.text ?? ""} ${lastCall?.html ?? ""}`;
  const match = combined.match(/reset-password\?token=([A-Za-z0-9._~-]+)/);
  if (!match?.[1]) {
    throw new Error(`Expected reset token URL in email body: ${combined}`);
  }
  return decodeURIComponent(match[1]);
}

async function loginWithCredentials(
  jar: TestCookieJar,
  email: string,
  password: string,
): Promise<boolean> {
  const csrfRes = await GET(
    new NextRequest(`${TEST_ORIGIN}/api/auth/csrf`, {
      method: "GET",
      headers: jar.toHeader() ? { cookie: jar.toHeader() } : undefined,
    }),
  );
  jar.absorb(csrfRes);
  const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };

  const body = new URLSearchParams({
    csrfToken,
    email,
    password,
    callbackUrl: "/dashboard",
  });

  const loginRes = await authPost(
    new NextRequest(`${TEST_ORIGIN}/api/auth/callback/credentials`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        cookie: jar.toHeader(),
      },
      body: body.toString(),
    }),
  );
  jar.absorb(loginRes);
  return jar.hasCookieContaining("session-token");
}

describe("Forgot Password & Reset Password integration", () => {
  let jar: TestCookieJar;
  let ipCounter = 10;

  function nextClientIp(): string {
    ipCounter += 1;
    return `198.51.100.${ipCounter}`;
  }

  beforeEach(() => {
    process.env = {
      ...originalProcessEnv,
      AUTH_SECRET: TEST_AUTH_SECRET,
      AUTH_TRUST_HOST: "true",
      GOOGLE_CLIENT_ID: TEST_GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: TEST_GOOGLE_CLIENT_SECRET,
      AUTH_GOOGLE_ID: TEST_GOOGLE_CLIENT_ID,
      AUTH_GOOGLE_SECRET: TEST_GOOGLE_CLIENT_SECRET,
      RESEND_API_KEY: "re_test_mock_reset_key_secret",
      RESEND_FROM_EMAIL: "Planzo <no-reply@planzo.in>",
      NEXT_PUBLIC_APP_URL: CONFIGURED_APP_URL,
      APP_URL: CONFIGURED_APP_URL,
    };
    delete process.env.AUTH_URL;
    delete process.env.NEXTAUTH_URL;

    userStore.length = 0;
    jar = new TestCookieJar();
    jar.clear();

    mockConnectToDatabase.mockReset().mockResolvedValue({});
    mockResendSend.mockReset().mockResolvedValue({
      data: { id: "resend_msg_reset_1" },
      error: null,
    });

    mockFindOne.mockReset().mockImplementation(
      async (filter: Record<string, unknown> = {}) => {
        return userStore.find((doc) => matchesFilter(doc, filter)) ?? null;
      },
    );

    mockCreate.mockReset().mockImplementation(
      async (payload: Omit<StoredUser, "save" | "_id">) => {
        const doc = createUserDoc(payload);
        userStore.push(doc);
        return doc;
      },
    );

    mockFindByIdAndUpdate.mockReset().mockImplementation(
      async (id: string, update: Record<string, unknown>) => {
        const doc = userStore.find((u) => u._id.toString() === id) ?? null;
        if (!doc) return null;
        applyMongooseUpdate(doc, update);
        return doc;
      },
    );

    mockFindOneAndUpdate.mockReset().mockImplementation(
      async (
        filter: Record<string, unknown>,
        update: Record<string, unknown>,
      ) => {
        const doc = userStore.find((u) => matchesFilter(u, filter)) ?? null;
        if (!doc) return null;
        applyMongooseUpdate(doc, update);
        return doc;
      },
    );

    mockUpdateOne.mockReset().mockImplementation(
      async (
        filter: Record<string, unknown>,
        update: Record<string, unknown>,
      ) => {
        const doc = userStore.find((u) => matchesFilter(u, filter)) ?? null;
        if (!doc) return { matchedCount: 0, modifiedCount: 0 };
        applyMongooseUpdate(doc, update);
        return { matchedCount: 1, modifiedCount: 1 };
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = originalProcessEnv;
    cookieState.header = "";
  });

  afterAll(() => {
    process.env = originalProcessEnv;
  });

  describe("1. Forgot Password & 4. Email Delivery", () => {
    it("generates a hashed single-use expiring token, sends reset email via Resend using configured app URL, and returns generic success", async () => {
      const passwordHash = await hashPassword("OldPassword!2026");
      const user = createUserDoc({
        id: "6758c0010000000000000101",
        name: "Riya Malhotra",
        email: "riya@example.com",
        passwordHash,
        role: "user",
      });
      userStore.push(user);

      const response = await forgotPasswordPost(
        createJsonRequest(
          "/api/auth/forgot-password",
          { email: "  RIYA@Example.COM " },
          {
            "x-forwarded-for": nextClientIp(),
            host: "evil-spoofed-host.attacker.test",
            "x-forwarded-host": "evil-spoofed-host.attacker.test",
          },
        ),
      );
      const body = (await response.json()) as {
        message?: string;
        token?: string;
      };

      expect(response.status).toBe(200);
      expect(body.message).toBeDefined();
      expect(body.token).toBeUndefined();

      expect(mockResendSend).toHaveBeenCalledTimes(1);
      const sentEmail = mockResendSend.mock.calls[0]?.[0] as {
        to?: string;
        html?: string;
        text?: string;
      };
      expect(sentEmail.to).toBe("riya@example.com");

      const emailContent = `${sentEmail.text ?? ""} ${sentEmail.html ?? ""}`;
      expect(emailContent).toContain(`${CONFIGURED_APP_URL}/reset-password?token=`);
      expect(emailContent).not.toContain("evil-spoofed-host.attacker.test");
      expect(emailContent).toMatch(/expire|valid for|minutes|hour/i);

      const rawToken = extractResetTokenFromLastEmail();
      expect(rawToken.length).toBeGreaterThanOrEqual(32);

      // DB must store only a hashed version of the token and an expiration time
      expect(user.passwordResetTokenHash).toBeDefined();
      expect(user.passwordResetTokenHash).not.toBe(rawToken);
      expect(user.passwordResetExpiresAt).toBeInstanceOf(Date);
      expect(user.passwordResetExpiresAt!.getTime()).toBeGreaterThan(Date.now());
    });

    it("checks database for email existence, sends email only when found, and returns 404 when email does not exist", async () => {
      const existingUser = createUserDoc({
        id: "6758c0010000000000000102",
        name: "Known User",
        email: "known@example.com",
        passwordHash: await hashPassword("KnownPass!2026"),
        role: "user",
      });
      userStore.push(existingUser);

      const unknownRes = await forgotPasswordPost(
        createJsonRequest(
          "/api/auth/forgot-password",
          { email: "nonexistent@example.com" },
          { "x-forwarded-for": nextClientIp() },
        ),
      );
      const unknownBody = (await unknownRes.json()) as { error?: string };

      expect(unknownRes.status).toBe(404);
      expect(unknownBody.error).toMatch(/no account|exist/i);
      expect(mockResendSend).not.toHaveBeenCalled();

      const knownRes = await forgotPasswordPost(
        createJsonRequest(
          "/api/auth/forgot-password",
          { email: "known@example.com" },
          { "x-forwarded-for": nextClientIp() },
        ),
      );

      expect(knownRes.status).toBe(200);
      expect(mockResendSend).toHaveBeenCalledTimes(1);
    });

    it("handles Resend delivery failures safely without crashing or leaking API keys", async () => {
      userStore.push(
        createUserDoc({
          id: "6758c0010000000000000103",
          name: "Email Fail User",
          email: "fail-email@example.com",
          passwordHash: await hashPassword("Pass!2026"),
          role: "user",
        }),
      );

      mockResendSend.mockRejectedValueOnce(
        new Error("Resend error with key re_test_mock_reset_key_secret"),
      );

      const response = await forgotPasswordPost(
        createJsonRequest(
          "/api/auth/forgot-password",
          { email: "fail-email@example.com" },
          { "x-forwarded-for": nextClientIp() },
        ),
      );

      const rawText = await response.text();
      expect([200, 500, 503]).toContain(response.status);
      expect(rawText).not.toContain("re_test_mock_reset_key_secret");
    });

    it("rejects malformed JSON and invalid email payloads on POST /api/auth/forgot-password", async () => {
      const invalidEmailRes = await forgotPasswordPost(
        createJsonRequest(
          "/api/auth/forgot-password",
          { email: "not-an-email" },
          { "x-forwarded-for": nextClientIp() },
        ),
      );
      expect(invalidEmailRes.status).toBe(400);

      const malformedRes = await forgotPasswordPost(
        new Request(`${TEST_ORIGIN}/api/auth/forgot-password`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": nextClientIp(),
          },
          body: "{bad-json",
        }),
      );
      expect(malformedRes.status).toBe(400);
      expect(mockResendSend).not.toHaveBeenCalled();
    });
  });

  describe("2. Reset Password & 3. Security Controls", () => {
    it("resets password with a valid token, hashes password with bcrypt, invalidates token, and rejects reuse", async () => {
      const oldHash = await hashPassword("OldSecret!2026");
      const user = createUserDoc({
        id: "6758c0010000000000000201",
        name: "Devika Nair",
        email: "devika@example.com",
        passwordHash: oldHash,
        role: "user",
      });
      userStore.push(user);

      await forgotPasswordPost(
        createJsonRequest(
          "/api/auth/forgot-password",
          { email: "devika@example.com" },
          { "x-forwarded-for": nextClientIp() },
        ),
      );
      const rawToken = extractResetTokenFromLastEmail();

      const resetRes = await resetPasswordPost(
        createJsonRequest("/api/auth/reset-password", {
          token: rawToken,
          password: "BrandNewPassword!2026",
        }),
      );
      const resetBody = (await resetRes.json()) as {
        message?: string;
        password?: string;
        passwordHash?: string;
      };

      expect(resetRes.status).toBe(200);
      expect(resetBody.password).toBeUndefined();
      expect(resetBody.passwordHash).toBeUndefined();

      // Password stored hashed (never plaintext) and token cleared
      expect(user.passwordHash).toBeDefined();
      expect(user.passwordHash).not.toBe("BrandNewPassword!2026");
      expect(user.passwordHash).not.toBe(oldHash);
      await expect(
        verifyPassword("BrandNewPassword!2026", user.passwordHash!),
      ).resolves.toBe(true);
      expect(user.passwordResetTokenHash).toBeFalsy();

      // Reuse of the exact same token must be rejected
      const reuseRes = await resetPasswordPost(
        createJsonRequest("/api/auth/reset-password", {
          token: rawToken,
          password: "AnotherPassword!2026",
        }),
      );
      expect(reuseRes.status).toBe(400);
      await expect(
        verifyPassword("BrandNewPassword!2026", user.passwordHash!),
      ).resolves.toBe(true);
    });

    it("prevents concurrent reset requests from consuming the same token twice", async () => {
      const user = createUserDoc({
        id: "6758c0010000000000000205",
        name: "Race User",
        email: "race@example.com",
        passwordHash: await hashPassword("InitialPass!2026"),
        role: "user",
      });
      userStore.push(user);

      await forgotPasswordPost(
        createJsonRequest(
          "/api/auth/forgot-password",
          { email: "race@example.com" },
          { "x-forwarded-for": nextClientIp() },
        ),
      );
      const rawToken = extractResetTokenFromLastEmail();

      const [firstRes, secondRes] = await Promise.all([
        resetPasswordPost(
          createJsonRequest("/api/auth/reset-password", {
            token: rawToken,
            password: "ConcurrentPassword1!2026",
          }),
        ),
        resetPasswordPost(
          createJsonRequest("/api/auth/reset-password", {
            token: rawToken,
            password: "ConcurrentPassword2!2026",
          }),
        ),
      ]);

      const statuses = [firstRes.status, secondRes.status].sort();
      expect(statuses).toEqual([200, 400]);
    });

    it("rejects invalid and expired reset tokens without modifying passwordHash", async () => {
      const originalHash = await hashPassword("KeepMeSafe!2026");
      const user = createUserDoc({
        id: "6758c0010000000000000202",
        name: "Expired Token User",
        email: "expired@example.com",
        passwordHash: originalHash,
        role: "user",
      });
      userStore.push(user);

      await forgotPasswordPost(
        createJsonRequest(
          "/api/auth/forgot-password",
          { email: "expired@example.com" },
          { "x-forwarded-for": nextClientIp() },
        ),
      );
      const rawToken = extractResetTokenFromLastEmail();

      // Expire the token
      user.passwordResetExpiresAt = new Date(Date.now() - 60_000);

      const expiredRes = await resetPasswordPost(
        createJsonRequest("/api/auth/reset-password", {
          token: rawToken,
          password: "NewPassword!2026",
        }),
      );
      expect(expiredRes.status).toBe(400);
      expect(user.passwordHash).toBe(originalHash);

      // Invalid random token
      const invalidRes = await resetPasswordPost(
        createJsonRequest("/api/auth/reset-password", {
          token: "completely-invalid-guessed-token-12345678",
          password: "NewPassword!2026",
        }),
      );
      expect(invalidRes.status).toBe(400);
      expect(user.passwordHash).toBe(originalHash);
    });

    it("prevents brute-force password reset requests via rate limiting", async () => {
      userStore.push(
        createUserDoc({
          id: "6758c0010000000000000203",
          name: "Rate Limit User",
          email: "ratelimit@example.com",
          passwordHash: await hashPassword("Pass!2026"),
          role: "user",
        }),
      );

      const attackerIp = "203.0.113.250";
      const statuses: number[] = [];
      for (let attempt = 0; attempt < 12; attempt += 1) {
        const res = await forgotPasswordPost(
          createJsonRequest(
            "/api/auth/forgot-password",
            { email: "ratelimit@example.com" },
            { "x-forwarded-for": attackerIp },
          ),
        );
        statuses.push(res.status);
      }

      expect(statuses).toContain(429);
      expect(mockResendSend.mock.calls.length).toBeLessThan(12);
    });

    it("does not modify OAuth-only accounts without an existing password credential", async () => {
      const oauthOnlyUser = createUserDoc({
        id: "6758c0010000000000000204",
        name: "Google Only User",
        email: "googleonly@example.com",
        image: "https://lh3.googleusercontent.com/a/google-only",
        role: "user",
      });
      userStore.push(oauthOnlyUser);

      const forgotRes = await forgotPasswordPost(
        createJsonRequest(
          "/api/auth/forgot-password",
          { email: "googleonly@example.com" },
          { "x-forwarded-for": nextClientIp() },
        ),
      );

      expect(forgotRes.status).toBe(400);
      expect(oauthOnlyUser.passwordResetTokenHash).toBeUndefined();
      expect(oauthOnlyUser.passwordHash).toBeUndefined();
      expect(mockResendSend).not.toHaveBeenCalled();
    });
  });

  describe("5. Session & Authentication Policy Integration", () => {
    it("allows login with new password, rejects old password, does not auto-authenticate on reset, and invalidates pre-reset sessions", async () => {
      const oldPassword = "OldPassword!2026";
      const newPassword = "NewPassword!2026";
      const user = createUserDoc({
        id: "6758c0010000000000000301",
        name: "Session Policy User",
        email: "session.policy@example.com",
        passwordHash: await hashPassword(oldPassword),
        role: "user",
      });
      userStore.push(user);

      // 1. User logs in BEFORE reset (active session)
      const preResetJar = new TestCookieJar();
      const loggedInBefore = await loginWithCredentials(
        preResetJar,
        "session.policy@example.com",
        oldPassword,
      );
      expect(loggedInBefore).toBe(true);
      await expect(getCurrentUser()).resolves.toMatchObject({
        id: "6758c0010000000000000301",
        email: "session.policy@example.com",
      });

      // Ensure timestamp separation (> 1s) so JWT iat is strictly before passwordChangedAt
      await new Promise((resolve) => setTimeout(resolve, 1100));

      // 2. Request and complete password reset (without using existing session jar)
      await forgotPasswordPost(
        createJsonRequest(
          "/api/auth/forgot-password",
          { email: "session.policy@example.com" },
          { "x-forwarded-for": nextClientIp() },
        ),
      );
      const rawToken = extractResetTokenFromLastEmail();

      const resetRes = await resetPasswordPost(
        createJsonRequest("/api/auth/reset-password", {
          token: rawToken,
          password: newPassword,
        }),
      );
      expect(resetRes.status).toBe(200);

      // Reset response itself must NOT grant an authenticated session cookie
      const resetCookies =
        typeof resetRes.headers.getSetCookie === "function"
          ? resetRes.headers.getSetCookie()
          : [];
      expect(
        resetCookies.some((c) => c.includes("session-token")),
      ).toBe(false);

      // 3. Pre-reset JWT session must be invalidated by password-reset session policy
      cookieState.header = preResetJar.toHeader();
      const preResetSessionRes = await GET(
        new NextRequest(`${TEST_ORIGIN}/api/auth/session`, {
          method: "GET",
          headers: { cookie: preResetJar.toHeader() },
        }),
      );
      await expect(preResetSessionRes.json()).resolves.toBeNull();
      await expect(getCurrentUser()).resolves.toBeNull();
      await expect(requireAuth()).rejects.toThrow(/unauthorized/i);

      // 4. Old password no longer works
      jar.clear();
      const oldPassLogin = await loginWithCredentials(
        jar,
        "session.policy@example.com",
        oldPassword,
      );
      expect(oldPassLogin).toBe(false);

      // 5. New password works for subsequent login
      jar.clear();
      const newPassLogin = await loginWithCredentials(
        jar,
        "session.policy@example.com",
        newPassword,
      );
      expect(newPassLogin).toBe(true);
      await expect(getCurrentUser()).resolves.toMatchObject({
        id: "6758c0010000000000000301",
        email: "session.policy@example.com",
      });
    });

    it("keeps existing Google OAuth login functional alongside password reset", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) => {
          const url = typeof input === "string" ? input : input.toString();
          if (
            url ===
            "https://accounts.google.com/.well-known/openid-configuration"
          ) {
            return new Response(
              JSON.stringify({
                issuer: "https://accounts.google.com",
                authorization_endpoint:
                  "https://accounts.google.com/o/oauth2/v2/auth",
                token_endpoint: "https://oauth2.googleapis.com/token",
                userinfo_endpoint:
                  "https://openidconnect.googleapis.com/v1/userinfo",
                jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
                code_challenge_methods_supported: ["plain", "S256"],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            );
          }
          if (url === "https://www.googleapis.com/oauth2/v3/certs") {
            return new Response(JSON.stringify({ keys: [PUBLIC_JWK] }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }
          if (url === "https://oauth2.googleapis.com/token") {
            return new Response(
              JSON.stringify({
                access_token: "mock-google-token",
                token_type: "Bearer",
                expires_in: 3600,
                scope: "openid profile email",
                id_token: createSignedIdToken({
                  sub: "google-sub-reset-test",
                  email: "oauth.still.works@example.com",
                  email_verified: true,
                  name: "OAuth Still Works",
                  picture: "https://lh3.googleusercontent.com/a/oauth-works",
                }),
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            );
          }
          throw new Error(`Unexpected fetch to ${url}`);
        }),
      );

      const csrfRes = await GET(
        new NextRequest(`${TEST_ORIGIN}/api/auth/csrf`, { method: "GET" }),
      );
      jar.absorb(csrfRes);
      const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };

      const signInRes = await authPost(
        new NextRequest(`${TEST_ORIGIN}/api/auth/signin/google`, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            cookie: jar.toHeader(),
          },
          body: new URLSearchParams({
            csrfToken,
            callbackUrl: "/dashboard",
          }).toString(),
        }),
      );
      jar.absorb(signInRes);
      const authUrl = new URL(signInRes.headers.get("location") ?? "", TEST_ORIGIN);
      const state = authUrl.searchParams.get("state") ?? "";

      const callbackRes = await GET(
        new NextRequest(
          `${TEST_ORIGIN}/api/auth/callback/google?code=mock-code&state=${encodeURIComponent(state)}`,
          {
            method: "GET",
            headers: { cookie: jar.toHeader() },
          },
        ),
      );
      jar.absorb(callbackRes);

      expect(callbackRes.status).toBe(302);
      expect(jar.hasCookieContaining("session-token")).toBe(true);
      await expect(getCurrentUser()).resolves.toMatchObject({
        email: "oauth.still.works@example.com",
        name: "OAuth Still Works",
      });
    });
  });
});
