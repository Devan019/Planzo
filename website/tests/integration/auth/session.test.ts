import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
  handlers: {
    GET: vi.fn(),
    POST: vi.fn(),
  },
}));

import { GET, POST } from "@/app/api/auth/[...nextauth]/route";
import {
  ForbiddenError,
  getCurrentUser,
  requireAdmin,
  requireAuth,
  UnauthorizedError,
} from "@/lib/auth/session";

describe("Auth.js route handlers and JWT session helpers", () => {
  beforeEach(() => {
    mockAuth.mockReset();
  });

  it("exports GET and POST Auth.js route handlers", () => {
    expect(GET).toBeTypeOf("function");
    expect(POST).toBeTypeOf("function");
  });

  describe("getCurrentUser", () => {
    it("returns null when no JWT session exists", async () => {
      mockAuth.mockResolvedValue(null);

      await expect(getCurrentUser()).resolves.toBeNull();
    });

    it("returns null when session lacks a valid user id or email", async () => {
      mockAuth.mockResolvedValue({
        user: { name: "Incomplete User" },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      });

      await expect(getCurrentUser()).resolves.toBeNull();
    });

    it("returns the authenticated user from a valid JWT session", async () => {
      mockAuth.mockResolvedValue({
        user: {
          id: "user_42",
          name: "Taylor Chen",
          email: "taylor@example.com",
          role: "user",
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      });

      await expect(getCurrentUser()).resolves.toEqual({
        id: "user_42",
        name: "Taylor Chen",
        email: "taylor@example.com",
        role: "user",
      });
    });

    it("returns null when session token is expired", async () => {
      mockAuth.mockResolvedValue({
        user: {
          id: "user_42",
          name: "Taylor Chen",
          email: "taylor@example.com",
          role: "user",
        },
        expires: new Date(Date.now() - 60_000).toISOString(),
      });

      await expect(getCurrentUser()).resolves.toBeNull();
    });
  });

  describe("requireAuth", () => {
    it("throws an unauthorized error when unauthenticated", async () => {
      mockAuth.mockResolvedValue(null);

      await expect(requireAuth()).rejects.toThrow(/unauthorized/i);
    });

    it("returns authenticated user when JWT session is valid", async () => {
      mockAuth.mockResolvedValue({
        user: {
          id: "user_42",
          name: "Taylor Chen",
          email: "taylor@example.com",
          role: "organizer",
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      });

      await expect(requireAuth()).resolves.toEqual({
        id: "user_42",
        name: "Taylor Chen",
        email: "taylor@example.com",
        role: "organizer",
      });
    });
  });

  describe("requireAdmin", () => {
    it("throws UnauthorizedError when unauthenticated", async () => {
      mockAuth.mockResolvedValue(null);

      await expect(requireAdmin()).rejects.toThrow(UnauthorizedError);
    });

    it("throws ForbiddenError when user is not an admin", async () => {
      mockAuth.mockResolvedValue({
        user: {
          id: "user_42",
          name: "Taylor Chen",
          email: "taylor@example.com",
          role: "organizer",
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      });

      await expect(requireAdmin()).rejects.toThrow(ForbiddenError);
    });

    it("returns the authenticated admin user", async () => {
      mockAuth.mockResolvedValue({
        user: {
          id: "admin_1",
          name: "Admin Chen",
          email: "admin@example.com",
          role: "admin",
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      });

      await expect(requireAdmin()).resolves.toEqual({
        id: "admin_1",
        name: "Admin Chen",
        email: "admin@example.com",
        role: "admin",
      });
    });
  });
});
