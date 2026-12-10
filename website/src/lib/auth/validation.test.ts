import { describe, expect, it } from "vitest";
import {
  validateLoginInput,
  validateRegisterInput,
} from "@/lib/auth/validation";

describe("auth input validation", () => {
  describe("validateRegisterInput", () => {
    it("accepts valid registration data and normalizes email and name", () => {
      const result = validateRegisterInput({
        name: "  Alex Rivera  ",
        email: "  Alex.Rivera@Example.COM ",
        password: "SecurePassword!123",
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({
          name: "Alex Rivera",
          email: "alex.rivera@example.com",
          password: "SecurePassword!123",
        });
      }
    });

    it("rejects missing required fields", () => {
      const result = validateRegisterInput({});

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors).toHaveProperty("name");
        expect(result.errors).toHaveProperty("email");
        expect(result.errors).toHaveProperty("password");
      }
    });

    it("rejects invalid email formats", () => {
      const invalidEmails = [
        "",
        "plainaddress",
        "@missing-local.com",
        "user@",
        "user@domain",
        "user name@example.com",
      ];

      for (const email of invalidEmails) {
        const result = validateRegisterInput({
          name: "Alex Rivera",
          email,
          password: "SecurePassword!123",
        });

        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.errors.email).toBeDefined();
        }
      }
    });

    it("rejects passwords shorter than 8 characters or whitespace-only", () => {
      const weakPasswords = ["", "   ", "short", "1234567"];

      for (const password of weakPasswords) {
        const result = validateRegisterInput({
          name: "Alex Rivera",
          email: "alex@example.com",
          password,
        });

        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.errors.password).toBeDefined();
        }
      }
    });

    it("rejects excessively long passwords over 128 characters", () => {
      const result = validateRegisterInput({
        name: "Alex Rivera",
        email: "alex@example.com",
        password: "A".repeat(129),
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors.password).toBeDefined();
      }
    });

    it("rejects blank or too-short names", () => {
      for (const name of ["", "   ", "A"]) {
        const result = validateRegisterInput({
          name,
          email: "alex@example.com",
          password: "SecurePassword!123",
        });

        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.errors.name).toBeDefined();
        }
      }
    });

    it("strips unexpected fields such as client-supplied role", () => {
      const result = validateRegisterInput({
        name: "Alex Rivera",
        email: "alex@example.com",
        password: "SecurePassword!123",
        role: "admin",
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect("role" in result.data).toBe(false);
      }
    });
  });

  describe("validateLoginInput", () => {
    it("accepts valid credentials and normalizes email", () => {
      const result = validateLoginInput({
        email: "  USER@Example.COM ",
        password: "MyPassword123!",
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({
          email: "user@example.com",
          password: "MyPassword123!",
        });
      }
    });

    it("rejects malformed email or empty password", () => {
      const missingPassword = validateLoginInput({
        email: "user@example.com",
        password: "",
      });
      expect(missingPassword.success).toBe(false);

      const badEmail = validateLoginInput({
        email: "invalid-email",
        password: "MyPassword123!",
      });
      expect(badEmail.success).toBe(false);
    });

    it("rejects non-object payloads safely", () => {
      expect(validateLoginInput(null).success).toBe(false);
      expect(validateLoginInput("invalid").success).toBe(false);
    });
  });
});
