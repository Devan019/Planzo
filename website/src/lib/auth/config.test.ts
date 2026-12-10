import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockConnectToDatabase,
  mockFindOne,
  mockVerifyPassword,
} = vi.hoisted(() => ({
  mockConnectToDatabase: vi.fn(),
  mockFindOne: vi.fn(),
  mockVerifyPassword: vi.fn(),
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/user", () => ({
  User: {
    findOne: mockFindOne,
  },
}));

vi.mock("@/lib/auth/password", () => ({
  verifyPassword: mockVerifyPassword,
}));

import { authConfig, authorizeCredentials } from "@/lib/auth/config";

interface StoredUserRecord {
  _id: { toString(): string };
  name: string;
  email: string;
  passwordHash?: string;
  role: string;
  isActive?: boolean;
}

describe("Auth.js JWT session strategy and callbacks", () => {
  beforeEach(() => {
    mockConnectToDatabase.mockReset();
    mockFindOne.mockReset();
    mockVerifyPassword.mockReset();
    mockConnectToDatabase.mockResolvedValue({});
  });

  it("configures Auth.js to use JWT session strategy", () => {
    expect(authConfig.session?.strategy).toBe("jwt");
    expect(authConfig.pages?.signIn).toBe("/login");
    expect(Array.isArray(authConfig.providers)).toBe(true);
    expect(authConfig.providers.length).toBeGreaterThan(0);
  });

  describe("credentials authorization", () => {
    it("authenticates valid credentials with normalized email and returns safe user fields", async () => {
      const storedUser: StoredUserRecord = {
        _id: { toString: () => "user_123" },
        name: "Jane Doe",
        email: "jane@example.com",
        passwordHash: "$2b$12$hashedpassword",
        role: "user",
        isActive: true,
      };

      mockFindOne.mockResolvedValue(storedUser);
      mockVerifyPassword.mockResolvedValue(true);

      const user = await authorizeCredentials({
        email: "  JANE@Example.COM ",
        password: "CorrectPassword!1",
      });

      expect(mockConnectToDatabase).toHaveBeenCalledTimes(1);
      expect(mockFindOne).toHaveBeenCalledWith({ email: "jane@example.com" });
      expect(mockVerifyPassword).toHaveBeenCalledWith(
        "CorrectPassword!1",
        "$2b$12$hashedpassword",
      );
      expect(user).toEqual({
        id: "user_123",
        name: "Jane Doe",
        email: "jane@example.com",
        role: "user",
      });
      expect(user).not.toHaveProperty("passwordHash");
    });

    it("returns null when email or password is missing or invalid", async () => {
      await expect(authorizeCredentials({})).resolves.toBeNull();
      await expect(
        authorizeCredentials({ email: "not-an-email", password: "Password123!" }),
      ).resolves.toBeNull();
      await expect(
        authorizeCredentials({ email: "jane@example.com", password: "" }),
      ).resolves.toBeNull();

      expect(mockConnectToDatabase).not.toHaveBeenCalled();
      expect(mockFindOne).not.toHaveBeenCalled();
    });

    it("returns null when no user matches the provided email", async () => {
      mockFindOne.mockResolvedValue(null);

      const user = await authorizeCredentials({
        email: "missing@example.com",
        password: "Password123!",
      });

      expect(user).toBeNull();
      expect(mockVerifyPassword).not.toHaveBeenCalled();
    });

    it("returns null when password verification fails", async () => {
      mockFindOne.mockResolvedValue({
        _id: { toString: () => "user_123" },
        name: "Jane Doe",
        email: "jane@example.com",
        passwordHash: "$2b$12$hashedpassword",
        role: "user",
        isActive: true,
      });
      mockVerifyPassword.mockResolvedValue(false);

      const user = await authorizeCredentials({
        email: "jane@example.com",
        password: "WrongPassword!1",
      });

      expect(user).toBeNull();
    });

    it("returns null for users without a password hash (e.g., OAuth-only account)", async () => {
      mockFindOne.mockResolvedValue({
        _id: { toString: () => "user_oauth" },
        name: "OAuth User",
        email: "oauth@example.com",
        role: "user",
        isActive: true,
      });

      const user = await authorizeCredentials({
        email: "oauth@example.com",
        password: "Password123!",
      });

      expect(user).toBeNull();
      expect(mockVerifyPassword).not.toHaveBeenCalled();
    });

    it("returns null for deactivated accounts", async () => {
      mockFindOne.mockResolvedValue({
        _id: { toString: () => "user_disabled" },
        name: "Disabled User",
        email: "disabled@example.com",
        passwordHash: "$2b$12$hashedpassword",
        role: "user",
        isActive: false,
      });

      const user = await authorizeCredentials({
        email: "disabled@example.com",
        password: "CorrectPassword!1",
      });

      expect(user).toBeNull();
      expect(mockVerifyPassword).not.toHaveBeenCalled();
    });

    it("returns null safely when database lookup fails", async () => {
      mockConnectToDatabase.mockRejectedValue(new Error("MongoDB unavailable"));

      const user = await authorizeCredentials({
        email: "jane@example.com",
        password: "CorrectPassword!1",
      });

      expect(user).toBeNull();
    });
  });

  describe("JWT and session callbacks", () => {
    it("persists user id and role into JWT token on initial sign-in", async () => {
      const jwtCallback = authConfig.callbacks?.jwt;
      expect(jwtCallback).toBeTypeOf("function");

      const token = await jwtCallback!({
        token: { sub: "user_123", email: "jane@example.com" },
        user: {
          id: "user_123",
          name: "Jane Doe",
          email: "jane@example.com",
          role: "organizer",
        },
        account: null,
        trigger: "signIn",
      });

      expect(token).toMatchObject({
        id: "user_123",
        role: "organizer",
        email: "jane@example.com",
        name: "Jane Doe",
      });
    });

    it("preserves existing JWT claims on subsequent session checks", async () => {
      const jwtCallback = authConfig.callbacks?.jwt;
      const existingToken = {
        sub: "user_123",
        id: "user_123",
        role: "user",
        email: "jane@example.com",
        name: "Jane Doe",
      };

      const token = await jwtCallback!({
        token: existingToken,
        account: null,
      });

      expect(token).toMatchObject(existingToken);
    });

    it("maps JWT claims onto session.user without leaking sensitive fields", async () => {
      const sessionCallback = authConfig.callbacks?.session;
      expect(sessionCallback).toBeTypeOf("function");

      const session = await sessionCallback!({
        session: {
          user: {
            id: "",
            name: "Jane Doe",
            email: "jane@example.com",
            image: null,
          },
          expires: new Date(Date.now() + 3600_000).toISOString(),
        },
        token: {
          sub: "user_123",
          id: "user_123",
          role: "admin",
          email: "jane@example.com",
          name: "Jane Doe",
        },
      });

      expect(session.user).toMatchObject({
        id: "user_123",
        role: "admin",
        email: "jane@example.com",
        name: "Jane Doe",
      });
      expect(session.user).not.toHaveProperty("passwordHash");
    });
  });
});
