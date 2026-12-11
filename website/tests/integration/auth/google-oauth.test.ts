// @vitest-environment node
import { generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import { encode as encodeAuthJwt } from "next-auth/jwt";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface StoredUser {
  _id: { toString(): string };
  name: string;
  email: string;
  image?: string;
  passwordHash?: string;
  role: string;
  isActive: boolean;
  save: () => Promise<StoredUser>;
}

const TEST_ORIGIN = "http://localhost:3000";
const TEST_GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
const TEST_GOOGLE_CLIENT_SECRET = "test-google-client-secret";
const TEST_AUTH_SECRET = "super-secret-test-auth-secret-32-chars-minimum";
const TEST_KEY_ID = "google-test-kid-1";

const {
  originalProcessEnv,
  userStore,
  cookieState,
  mockConnectToDatabase,
  mockFindOne,
  mockCreate,
  mockFindByIdAndUpdate,
  mockUpdateOne,
  mockBookingFind,
  mockTicketFind,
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
    mockUpdateOne: vi.fn(),
    mockBookingFind: vi.fn(),
    mockTicketFind: vi.fn(),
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
    updateOne: mockUpdateOne,
  },
}));

vi.mock("@/models/booking", () => ({
  BOOKING_STATUSES: ["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"],
  Booking: {
    find: mockBookingFind,
  },
}));

vi.mock("@/models/ticket", () => ({
  TICKET_STATUSES: ["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"],
  Ticket: {
    find: mockTicketFind,
  },
}));

vi.mock("@/models/event", () => ({
  Event: {},
}));

import { GET, POST } from "@/app/api/auth/[...nextauth]/route";
import { GET as getMyBookings } from "@/app/api/bookings/me/route";
import { hashPassword } from "@/lib/auth/password";
import { getCurrentUser, requireAuth } from "@/lib/auth/session";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});

const PUBLIC_JWK = {
  ...(publicKey.export({ format: "jwk" }) as Record<string, unknown>),
  kid: TEST_KEY_ID,
  alg: "RS256",
  use: "sig",
};

interface GoogleTokenClaims {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  nonce?: string;
  aud?: string;
  iss?: string;
  exp?: number;
}

function createSignedIdToken(claims: GoogleTokenClaims): string {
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
  data: Omit<StoredUser, "save" | "_id"> & { id?: string },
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
    role: data.role ?? "user",
    isActive: data.isActive ?? true,
    save: async () => doc,
  };
  return doc;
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
      if (separatorIdx <= 0) {
        continue;
      }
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

  get(name: string): string | undefined {
    return this.cookies.get(name);
  }

  hasCookieContaining(fragment: string): boolean {
    return Array.from(this.cookies.keys()).some((name) =>
      name.includes(fragment),
    );
  }

  setRaw(name: string, value: string): void {
    this.cookies.set(name, value);
    cookieState.header = this.toHeader();
  }

  clear(): void {
    this.cookies.clear();
    cookieState.header = "";
  }
}

interface MockGoogleOAuthState {
  tokenRequests: URLSearchParams[];
  nextIdTokenClaims: GoogleTokenClaims;
  tokenErrorResponse?: { status: number; body: Record<string, unknown> };
  discoverySupportsPkce?: boolean;
}

function installGoogleFetchMock(state: MockGoogleOAuthState): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();

      if (url === "https://accounts.google.com/.well-known/openid-configuration") {
        return new Response(
          JSON.stringify({
            issuer: "https://accounts.google.com",
            authorization_endpoint:
              "https://accounts.google.com/o/oauth2/v2/auth",
            token_endpoint: "https://oauth2.googleapis.com/token",
            userinfo_endpoint:
              "https://openidconnect.googleapis.com/v1/userinfo",
            jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
            code_challenge_methods_supported:
              state.discoverySupportsPkce === false ? [] : ["plain", "S256"],
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      if (url === "https://www.googleapis.com/oauth2/v3/certs") {
        return new Response(JSON.stringify({ keys: [PUBLIC_JWK] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url === "https://oauth2.googleapis.com/token") {
        const rawBody =
          typeof init?.body === "string"
            ? init.body
            : init?.body instanceof URLSearchParams
              ? init.body.toString()
              : "";
        state.tokenRequests.push(new URLSearchParams(rawBody));

        if (state.tokenErrorResponse) {
          return new Response(
            JSON.stringify(state.tokenErrorResponse.body),
            {
              status: state.tokenErrorResponse.status,
              headers: { "Content-Type": "application/json" },
            },
          );
        }

        const idToken = createSignedIdToken(state.nextIdTokenClaims);
        return new Response(
          JSON.stringify({
            access_token: "mock-google-access-token",
            token_type: "Bearer",
            expires_in: 3600,
            scope: "openid profile email",
            id_token: idToken,
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      if (url === "https://openidconnect.googleapis.com/v1/userinfo") {
        return new Response(JSON.stringify(state.nextIdTokenClaims), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      throw new Error(`Unexpected real network fetch to ${url}`);
    }),
  );
}

function createNextRequest(
  url: string,
  init?: ConstructorParameters<typeof NextRequest>[1],
): NextRequest {
  return new NextRequest(url, init);
}

async function fetchCsrfToken(jar: TestCookieJar): Promise<string> {
  const response = await GET(
    createNextRequest(`${TEST_ORIGIN}/api/auth/csrf`, {
      method: "GET",
      headers: jar.toHeader() ? { cookie: jar.toHeader() } : undefined,
    }),
  );
  jar.absorb(response);
  const body = (await response.json()) as { csrfToken: string };
  return body.csrfToken;
}

async function initiateGoogleOAuth(
  jar: TestCookieJar,
  callbackUrl = "/dashboard",
): Promise<{ response: Response; authorizationUrl: URL }> {
  const csrfToken = await fetchCsrfToken(jar);
  const body = new URLSearchParams({
    csrfToken,
    callbackUrl,
  });

  const response = await POST(
    createNextRequest(`${TEST_ORIGIN}/api/auth/signin/google`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        cookie: jar.toHeader(),
      },
      body: body.toString(),
    }),
  );
  jar.absorb(response);

  const location = response.headers.get("location") ?? "";
  return {
    response,
    authorizationUrl: new URL(location, TEST_ORIGIN),
  };
}

describe("Google OAuth Auth.js integration", () => {
  let jar: TestCookieJar;
  let oauthState: MockGoogleOAuthState;

  beforeEach(() => {
    process.env = {
      ...originalProcessEnv,
      AUTH_SECRET: TEST_AUTH_SECRET,
      AUTH_TRUST_HOST: "true",
      GOOGLE_CLIENT_ID: TEST_GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: TEST_GOOGLE_CLIENT_SECRET,
      AUTH_GOOGLE_ID: TEST_GOOGLE_CLIENT_ID,
      AUTH_GOOGLE_SECRET: TEST_GOOGLE_CLIENT_SECRET,
    };
    delete process.env.AUTH_URL;
    delete process.env.NEXTAUTH_URL;

    userStore.length = 0;
    jar = new TestCookieJar();
    jar.clear();

    oauthState = {
      tokenRequests: [],
      nextIdTokenClaims: {
        sub: "google-uid-1001",
        email: "new.google.user@example.com",
        email_verified: true,
        name: "New Google User",
        picture: "https://lh3.googleusercontent.com/a/new-user",
      },
    };
    installGoogleFetchMock(oauthState);

    mockConnectToDatabase.mockReset().mockResolvedValue({});
    mockFindOne.mockReset().mockImplementation(
      async (filter: { email?: string }) => {
        const email = filter?.email?.trim().toLowerCase();
        if (!email) {
          return null;
        }
        return userStore.find((u) => u.email === email) ?? null;
      },
    );
    mockCreate.mockReset().mockImplementation(
      async (payload: {
        name: string;
        email: string;
        image?: string;
        passwordHash?: string;
        role?: string;
        isActive?: boolean;
      }) => {
        const normalizedEmail = payload.email.trim().toLowerCase();
        if (userStore.some((u) => u.email === normalizedEmail)) {
          throw Object.assign(new Error("E11000 duplicate key error"), {
            code: 11000,
          });
        }
        const doc = createUserDoc({
          name: payload.name,
          email: normalizedEmail,
          image: payload.image,
          passwordHash: payload.passwordHash,
          role: payload.role ?? "user",
          isActive: payload.isActive ?? true,
        });
        userStore.push(doc);
        return doc;
      },
    );
    mockFindByIdAndUpdate.mockReset().mockImplementation(
      async (id: string, update: Record<string, unknown>) => {
        const doc = userStore.find((u) => u._id.toString() === id) ?? null;
        if (!doc) {
          return null;
        }
        const setPayload =
          (update.$set as Record<string, unknown> | undefined) ?? update;
        Object.assign(doc, setPayload);
        return doc;
      },
    );
    mockUpdateOne.mockReset().mockResolvedValue({ acknowledged: true });

    mockBookingFind.mockReset().mockImplementation(() => ({
      populate: () => ({
        sort: () => ({
          lean: async () => [],
        }),
      }),
    }));
    mockTicketFind.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = originalProcessEnv;
    cookieState.header = "";
  });

  afterAll(() => {
    process.env = originalProcessEnv;
  });

  describe("1. Google OAuth Login", () => {
    it("exposes Google as an active Auth.js provider on GET /api/auth/providers", async () => {
      const response = await GET(
        createNextRequest(`${TEST_ORIGIN}/api/auth/providers`, { method: "GET" }),
      );
      const providers = (await response.json()) as Record<
        string,
        { id: string; name: string; type: string }
      >;

      expect(response.status).toBe(200);
      expect(providers.google).toMatchObject({
        id: "google",
        name: "Google",
      });
    });

    it("initiates Google OAuth sign-in with state and S256 PKCE parameters", async () => {
      const { response, authorizationUrl } = await initiateGoogleOAuth(jar);

      expect(response.status).toBe(302);
      expect(authorizationUrl.origin).toBe("https://accounts.google.com");
      expect(authorizationUrl.pathname).toBe("/o/oauth2/v2/auth");
      expect(authorizationUrl.searchParams.get("client_id")).toBe(
        TEST_GOOGLE_CLIENT_ID,
      );
      expect(authorizationUrl.searchParams.get("response_type")).toBe("code");
      expect(authorizationUrl.searchParams.get("redirect_uri")).toBe(
        `${TEST_ORIGIN}/api/auth/callback/google`,
      );
      expect(authorizationUrl.searchParams.get("scope")).toContain("email");
      expect(authorizationUrl.searchParams.get("state")).toBeTruthy();
      expect(authorizationUrl.searchParams.get("code_challenge")).toBeTruthy();
      expect(authorizationUrl.searchParams.get("code_challenge_method")).toBe(
        "S256",
      );
      expect(jar.hasCookieContaining("state")).toBe(true);
      expect(jar.hasCookieContaining("pkce")).toBe(true);
    });

    it("registers a new user on first Google sign-in and creates a valid session", async () => {
      const { authorizationUrl } = await initiateGoogleOAuth(jar, "/dashboard");
      const state = authorizationUrl.searchParams.get("state") ?? "";
      const nonce = authorizationUrl.searchParams.get("nonce") ?? undefined;

      oauthState.nextIdTokenClaims = {
        sub: "google-uid-first-time",
        email: "  First.User@Example.COM ",
        email_verified: true,
        name: "First Time Google",
        picture: "https://lh3.googleusercontent.com/a/first-user",
        nonce,
      };

      const callbackResponse = await GET(
        createNextRequest(
          `${TEST_ORIGIN}/api/auth/callback/google?code=mock-auth-code&state=${encodeURIComponent(state)}`,
          {
            method: "GET",
            headers: { cookie: jar.toHeader() },
          },
        ),
      );
      jar.absorb(callbackResponse);

      expect(callbackResponse.status).toBe(302);
      expect(callbackResponse.headers.get("location")).toBe(
        `${TEST_ORIGIN}/dashboard`,
      );
      expect(jar.hasCookieContaining("session-token")).toBe(true);
      expect(oauthState.tokenRequests).toHaveLength(1);
      expect(oauthState.tokenRequests[0]?.get("code_verifier")).toBeTruthy();

      expect(userStore).toHaveLength(1);
      const createdUser = userStore[0];
      expect(createdUser).toMatchObject({
        name: "First Time Google",
        email: "first.user@example.com",
        image: "https://lh3.googleusercontent.com/a/first-user",
        role: "user",
      });
      expect(createdUser?.passwordHash).toBeUndefined();

      const sessionResponse = await GET(
        createNextRequest(`${TEST_ORIGIN}/api/auth/session`, {
          method: "GET",
          headers: { cookie: jar.toHeader() },
        }),
      );
      const sessionPayload = (await sessionResponse.json()) as {
        user?: {
          id?: string;
          name?: string;
          email?: string;
          role?: string;
          image?: string;
          passwordHash?: string;
        };
        expires?: string;
      } | null;

      expect(sessionResponse.status).toBe(200);
      expect(sessionPayload?.user).toMatchObject({
        id: createdUser?._id.toString(),
        name: "First Time Google",
        email: "first.user@example.com",
        role: "user",
        image: "https://lh3.googleusercontent.com/a/first-user",
      });
      expect(sessionPayload?.user?.passwordHash).toBeUndefined();
    });

    it("signs in an existing user with Google without creating a duplicate account", async () => {
      const existingDoc = createUserDoc({
        id: "6758c0010000000000000444",
        name: "Existing User",
        email: "existing.google@example.com",
        image: "https://lh3.googleusercontent.com/a/existing-user",
        role: "organizer",
        isActive: true,
      });
      userStore.push(existingDoc);

      const { authorizationUrl } = await initiateGoogleOAuth(jar, "/dashboard");
      const state = authorizationUrl.searchParams.get("state") ?? "";
      const nonce = authorizationUrl.searchParams.get("nonce") ?? undefined;

      oauthState.nextIdTokenClaims = {
        sub: "google-uid-existing",
        email: "existing.google@example.com",
        email_verified: true,
        name: "Existing User",
        picture: "https://lh3.googleusercontent.com/a/existing-user",
        nonce,
      };

      const callbackResponse = await GET(
        createNextRequest(
          `${TEST_ORIGIN}/api/auth/callback/google?code=mock-auth-code&state=${encodeURIComponent(state)}`,
          {
            method: "GET",
            headers: { cookie: jar.toHeader() },
          },
        ),
      );
      jar.absorb(callbackResponse);

      expect(callbackResponse.status).toBe(302);
      expect(userStore).toHaveLength(1);
      expect(mockCreate).not.toHaveBeenCalled();

      const sessionResponse = await GET(
        createNextRequest(`${TEST_ORIGIN}/api/auth/session`, {
          method: "GET",
          headers: { cookie: jar.toHeader() },
        }),
      );
      const sessionPayload = (await sessionResponse.json()) as {
        user?: { id?: string; role?: string; email?: string };
      };

      expect(sessionPayload?.user).toMatchObject({
        id: "6758c0010000000000000444",
        role: "organizer",
        email: "existing.google@example.com",
      });
    });
  });

  describe("2. User Account Handling & Account Linking", () => {
    it("links an existing verified-email credentials account on Google sign-in without duplicating or wiping passwordHash", async () => {
      const passwordHash = await hashPassword("ExistingPass!2026");
      const existingCredentialsUser = createUserDoc({
        id: "6758c0010000000000000555",
        name: "Maya Rao",
        email: "maya.rao@example.com",
        passwordHash,
        role: "user",
        isActive: true,
      });
      userStore.push(existingCredentialsUser);

      const { authorizationUrl } = await initiateGoogleOAuth(jar);
      const state = authorizationUrl.searchParams.get("state") ?? "";
      const nonce = authorizationUrl.searchParams.get("nonce") ?? undefined;

      oauthState.nextIdTokenClaims = {
        sub: "google-uid-maya",
        email: "maya.rao@example.com",
        email_verified: true,
        name: "Maya Rao",
        picture: "https://lh3.googleusercontent.com/a/maya",
        nonce,
      };

      const callbackResponse = await GET(
        createNextRequest(
          `${TEST_ORIGIN}/api/auth/callback/google?code=mock-auth-code&state=${encodeURIComponent(state)}`,
          {
            method: "GET",
            headers: { cookie: jar.toHeader() },
          },
        ),
      );
      jar.absorb(callbackResponse);

      expect(callbackResponse.status).toBe(302);
      expect(userStore).toHaveLength(1);
      expect(userStore[0]?.passwordHash).toBe(passwordHash);

      const sessionUser = await getCurrentUser();
      expect(sessionUser).toMatchObject({
        id: "6758c0010000000000000555",
        email: "maya.rao@example.com",
        role: "user",
      });
    });

    it("does not trust unverified Google emails for account linking or user creation", async () => {
      const existingUser = createUserDoc({
        id: "6758c0010000000000000556",
        name: "Target User",
        email: "target@example.com",
        passwordHash: "$2b$10$hash",
        role: "admin",
        isActive: true,
      });
      userStore.push(existingUser);

      const { authorizationUrl } = await initiateGoogleOAuth(jar);
      const state = authorizationUrl.searchParams.get("state") ?? "";
      const nonce = authorizationUrl.searchParams.get("nonce") ?? undefined;

      oauthState.nextIdTokenClaims = {
        sub: "google-uid-unverified",
        email: "target@example.com",
        email_verified: false,
        name: "Spoofed User",
        nonce,
      };

      const callbackResponse = await GET(
        createNextRequest(
          `${TEST_ORIGIN}/api/auth/callback/google?code=mock-auth-code&state=${encodeURIComponent(state)}`,
          {
            method: "GET",
            headers: { cookie: jar.toHeader() },
          },
        ),
      );
      jar.absorb(callbackResponse);

      expect(callbackResponse.status).toBe(302);
      expect(callbackResponse.headers.get("location")).toMatch(/error=/i);
      expect(jar.hasCookieContaining("session-token")).toBe(false);
      expect(userStore).toHaveLength(1);
      await expect(getCurrentUser()).resolves.toBeNull();
    });
  });

  describe("3. Session Management & Protected API Enforcement", () => {
    it("allows a Google-authenticated user to access protected APIs and rejects unauthenticated or invalid sessions", async () => {
      // Unauthenticated request to protected API must be rejected with 401
      const unauthApiRes = await getMyBookings();
      expect(unauthApiRes.status).toBe(401);
      await expect(requireAuth()).rejects.toThrow(/unauthorized/i);

      // Tampered/invalid session cookie must be rejected
      jar.setRaw("authjs.session-token", "tampered.invalid.jwt.token");
      const tamperedApiRes = await getMyBookings();
      expect(tamperedApiRes.status).toBe(401);
      await expect(getCurrentUser()).resolves.toBeNull();

      // Expired JWT session cookie must be rejected
      const expiredToken = await encodeAuthJwt({
        secret: TEST_AUTH_SECRET,
        salt: "authjs.session-token",
        maxAge: -60,
        token: {
          sub: "6758c0010000000000000999",
          id: "6758c0010000000000000999",
          email: "expired.google@example.com",
          name: "Expired Google User",
          role: "user",
        },
      });
      jar.setRaw("authjs.session-token", expiredToken);
      const expiredApiRes = await getMyBookings();
      expect(expiredApiRes.status).toBe(401);
      await expect(getCurrentUser()).resolves.toBeNull();
      const expiredSessionRes = await GET(
        createNextRequest(`${TEST_ORIGIN}/api/auth/session`, {
          method: "GET",
          headers: { cookie: jar.toHeader() },
        }),
      );
      await expect(expiredSessionRes.json()).resolves.toBeNull();

      // Valid Google OAuth login issues a real JWT session recognized by protected APIs
      jar.clear();
      const { authorizationUrl } = await initiateGoogleOAuth(jar);
      const state = authorizationUrl.searchParams.get("state") ?? "";
      const nonce = authorizationUrl.searchParams.get("nonce") ?? undefined;

      oauthState.nextIdTokenClaims = {
        sub: "google-uid-api-user",
        email: "api.user@example.com",
        email_verified: true,
        name: "API User",
        picture: "https://lh3.googleusercontent.com/a/api-user",
        nonce,
      };

      const callbackResponse = await GET(
        createNextRequest(
          `${TEST_ORIGIN}/api/auth/callback/google?code=mock-auth-code&state=${encodeURIComponent(state)}`,
          {
            method: "GET",
            headers: { cookie: jar.toHeader() },
          },
        ),
      );
      jar.absorb(callbackResponse);

      const authenticatedUser = await requireAuth();
      expect(authenticatedUser.email).toBe("api.user@example.com");

      const authApiRes = await getMyBookings();
      expect(authApiRes.status).toBe(200);
      expect(mockBookingFind).toHaveBeenCalledWith({
        userId: authenticatedUser.id,
      });
    });
  });

  describe("4. OAuth Failure Handling & 5. Security", () => {
    it("handles Google authentication cancellation without creating a user or session", async () => {
      const { authorizationUrl } = await initiateGoogleOAuth(jar);
      const state = authorizationUrl.searchParams.get("state") ?? "";

      const callbackResponse = await GET(
        createNextRequest(
          `${TEST_ORIGIN}/api/auth/callback/google?error=access_denied&error_description=User+cancelled&state=${encodeURIComponent(state)}`,
          {
            method: "GET",
            headers: { cookie: jar.toHeader() },
          },
        ),
      );
      jar.absorb(callbackResponse);

      expect(callbackResponse.status).toBe(302);
      expect(callbackResponse.headers.get("location")).toMatch(/error=/i);
      expect(oauthState.tokenRequests).toHaveLength(0);
      expect(userStore).toHaveLength(0);
      expect(jar.hasCookieContaining("session-token")).toBe(false);
    });

    it("rejects invalid or tampered OAuth state before exchanging authorization code", async () => {
      await initiateGoogleOAuth(jar);

      const callbackResponse = await GET(
        createNextRequest(
          `${TEST_ORIGIN}/api/auth/callback/google?code=mock-auth-code&state=tampered-invalid-state`,
          {
            method: "GET",
            headers: { cookie: jar.toHeader() },
          },
        ),
      );
      jar.absorb(callbackResponse);

      expect(callbackResponse.status).toBe(302);
      expect(callbackResponse.headers.get("location")).toMatch(/error=/i);
      expect(oauthState.tokenRequests).toHaveLength(0);
      expect(userStore).toHaveLength(0);
      expect(jar.hasCookieContaining("session-token")).toBe(false);
    });

    it("rejects invalid callback parameters (missing code or missing state cookie)", async () => {
      const { authorizationUrl } = await initiateGoogleOAuth(jar);
      const state = authorizationUrl.searchParams.get("state") ?? "";

      // Missing code parameter
      const missingCodeRes = await GET(
        createNextRequest(
          `${TEST_ORIGIN}/api/auth/callback/google?state=${encodeURIComponent(state)}`,
          {
            method: "GET",
            headers: { cookie: jar.toHeader() },
          },
        ),
      );
      expect(missingCodeRes.status).toBe(302);
      expect(missingCodeRes.headers.get("location")).toMatch(/error=/i);

      // Missing cookies altogether
      const freshJar = new TestCookieJar();
      const missingCookiesRes = await GET(
        createNextRequest(
          `${TEST_ORIGIN}/api/auth/callback/google?code=mock-code&state=${encodeURIComponent(state)}`,
          {
            method: "GET",
          },
        ),
      );
      freshJar.absorb(missingCookiesRes);

      expect(missingCookiesRes.status).toBe(302);
      expect(missingCookiesRes.headers.get("location")).toMatch(/error=/i);
      expect(userStore).toHaveLength(0);
      expect(freshJar.hasCookieContaining("session-token")).toBe(false);
    });

    it("does not create user accounts or sessions when Google token exchange fails", async () => {
      const { authorizationUrl } = await initiateGoogleOAuth(jar);
      const state = authorizationUrl.searchParams.get("state") ?? "";

      oauthState.tokenErrorResponse = {
        status: 400,
        body: { error: "invalid_grant", error_description: "Malformed auth code" },
      };

      const callbackResponse = await GET(
        createNextRequest(
          `${TEST_ORIGIN}/api/auth/callback/google?code=bad-code&state=${encodeURIComponent(state)}`,
          {
            method: "GET",
            headers: { cookie: jar.toHeader() },
          },
        ),
      );
      jar.absorb(callbackResponse);

      expect(callbackResponse.status).toBe(302);
      expect(callbackResponse.headers.get("location")).toMatch(/error=/i);
      expect(userStore).toHaveLength(0);
      expect(jar.hasCookieContaining("session-token")).toBe(false);
    });

    it("continues supporting existing email/password credentials sign-in", async () => {
      const passwordHash = await hashPassword("StrongPass!2026");
      const credsUser = createUserDoc({
        id: "6758c0010000000000000777",
        name: "Local Creds User",
        email: "local@example.com",
        passwordHash,
        role: "user",
        isActive: true,
      });
      userStore.push(credsUser);

      const csrfToken = await fetchCsrfToken(jar);
      const body = new URLSearchParams({
        csrfToken,
        email: "local@example.com",
        password: "StrongPass!2026",
        callbackUrl: "/dashboard",
      });

      const response = await POST(
        createNextRequest(`${TEST_ORIGIN}/api/auth/callback/credentials`, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            cookie: jar.toHeader(),
          },
          body: body.toString(),
        }),
      );
      jar.absorb(response);

      expect(response.status).toBe(302);
      expect(jar.hasCookieContaining("session-token")).toBe(true);

      const sessionUser = await getCurrentUser();
      expect(sessionUser).toMatchObject({
        id: "6758c0010000000000000777",
        email: "local@example.com",
        name: "Local Creds User",
        role: "user",
      });
    });
  });
});
