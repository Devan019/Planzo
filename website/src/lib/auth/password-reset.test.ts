import { describe, expect, it } from "vitest";
import {
  generatePasswordResetToken,
  hashPasswordResetToken,
} from "@/lib/auth/password-reset";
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
});
