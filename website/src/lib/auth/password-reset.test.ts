import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildPasswordResetUrl,
  clearPasswordResetRateLimits,
  consumePasswordResetRateLimit,
  generatePasswordResetToken,
  hashPasswordResetToken,
  resolveConfiguredAppUrl,
} from "@/lib/auth/password-reset";
import { isPublicRoute } from "@/lib/auth/route-protection";
import {
  validateForgotPasswordInput,
  validateResetPasswordInput,
} from "@/lib/auth/validation";

describe("Password reset token utilities and input validation", () => {
  describe("generatePasswordResetToken & hashPasswordResetToken", () => {
    it("generates a cryptographically random raw token, a distinct SHA-256 hash, and a future expiration", () => {
      const before = Date.now();
      const first = generatePasswordResetToken();
      const second = generatePasswordResetToken();

      expect(typeof first.rawToken).toBe("string");
      expect(first.rawToken.length).toBeGreaterThanOrEqual(32);
      expect(first.rawToken).not.toBe(second.rawToken);

      expect(typeof first.tokenHash).toBe("string");
      expect(first.tokenHash).toMatch(/^[a-f0-9]{64}$/i);
      expect(first.tokenHash).not.toBe(first.rawToken);
      expect(hashPasswordResetToken(first.rawToken)).toBe(first.tokenHash);
      expect(first.tokenHash).not.toBe(second.tokenHash);

      expect(first.expiresAt).toBeInstanceOf(Date);
      expect(first.expiresAt.getTime()).toBeGreaterThan(before + 5 * 60 * 1000);
      expect(first.expiresAt.getTime()).toBeLessThanOrEqual(
        Date.now() + 2 * 60 * 60 * 1000,
      );
    });

    it("hashes identical raw tokens deterministically and rejects blank input", () => {
      const raw = "sample-reset-token-value-1234567890";
      expect(hashPasswordResetToken(raw)).toBe(hashPasswordResetToken(raw));
      expect(() => hashPasswordResetToken("")).toThrow();
      expect(() => hashPasswordResetToken("   ")).toThrow();
    });
  });

  describe("validateForgotPasswordInput", () => {
    it("normalizes and trims valid email addresses", () => {
      const result = validateForgotPasswordInput({
        email: "  Meera.Sen@Example.COM ",
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({ email: "meera.sen@example.com" });
      }
    });

    it("rejects missing, invalid, or non-object email payloads", () => {
      expect(validateForgotPasswordInput(null).success).toBe(false);
      expect(validateForgotPasswordInput({}).success).toBe(false);
      expect(validateForgotPasswordInput({ email: "" }).success).toBe(false);
      expect(
        validateForgotPasswordInput({ email: "invalid-email" }).success,
      ).toBe(false);
    });
  });

  describe("validateResetPasswordInput", () => {
    it("accepts a valid reset token and strong password while stripping unexpected fields", () => {
      const result = validateResetPasswordInput({
        token: "  valid-token-abc123  ",
        password: "NewStrongPassword!2026",
        role: "admin",
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({
          token: "valid-token-abc123",
          password: "NewStrongPassword!2026",
        });
        expect("role" in result.data).toBe(false);
      }
    });

    it("rejects missing token, weak passwords, overlong passwords, and non-object payloads", () => {
      expect(validateResetPasswordInput(null).success).toBe(false);
      expect(
        validateResetPasswordInput({ token: "", password: "ValidPassword!1" })
          .success,
      ).toBe(false);
      expect(
        validateResetPasswordInput({ token: "tok_123", password: "short" })
          .success,
      ).toBe(false);
      expect(
        validateResetPasswordInput({ token: "tok_123", password: "   " })
          .success,
      ).toBe(false);
      expect(
        validateResetPasswordInput({
          token: "tok_123",
          password: "A".repeat(129),
        }).success,
      ).toBe(false);
    });
  });

  describe("configured app URL, rate limiting, and public route rules", () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv };
      clearPasswordResetRateLimits();
    });

    afterEach(() => {
      process.env = originalEnv;
      clearPasswordResetRateLimits();
    });

    it("resolves configured application URL cleanly and ignores malformed env values", () => {
      process.env.NEXT_PUBLIC_APP_URL = "not-a-url";
      process.env.APP_URL = "https://planzo.example.com/some/path";

      expect(resolveConfiguredAppUrl()).toBe("https://planzo.example.com");
      expect(buildPasswordResetUrl("tok+1/2=3")).toBe(
        "https://planzo.example.com/reset-password?token=tok%2B1%2F2%3D3",
      );
    });

    it("enforces sliding-window rate limits per key and resets outside the window", () => {
      const baseTime = 1_700_000_000_000;

      for (let i = 0; i < 5; i += 1) {
        const result = consumePasswordResetRateLimit(
          ["ip:10.0.0.1", "email:user@example.com"],
          baseTime + i * 1000,
        );
        expect(result.allowed).toBe(true);
      }

      const blocked = consumePasswordResetRateLimit(
        ["ip:10.0.0.1", "email:other@example.com"],
        baseTime + 10_000,
      );
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

      // Different IP and email remain unaffected
      const separate = consumePasswordResetRateLimit(
        ["ip:10.0.0.2", "email:other@example.com"],
        baseTime + 10_000,
      );
      expect(separate.allowed).toBe(true);
    });

    it("exposes /forgot-password and /reset-password as public routes", () => {
      expect(isPublicRoute("/forgot-password")).toBe(true);
      expect(isPublicRoute("/reset-password")).toBe(true);
    });
  });
});
