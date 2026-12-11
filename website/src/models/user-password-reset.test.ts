import { Schema, model, models } from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { User } from "@/models/user";

describe("User Mongoose model for Password Reset & Session Policy", () => {
  it("defines optional passwordResetTokenHash (String) and passwordResetExpiresAt (Date) fields", () => {
    const tokenHashPath = User.schema.path("passwordResetTokenHash");
    const expiresAtPath = User.schema.path("passwordResetExpiresAt");

    expect(tokenHashPath).toBeDefined();
    expect(tokenHashPath?.instance).toBe("String");

    expect(expiresAtPath).toBeDefined();
    expect(expiresAtPath?.instance).toBe("Date");
  });

  it("defines optional passwordChangedAt (Date) field for post-reset session invalidation", () => {
    const passwordChangedAtPath = User.schema.path("passwordChangedAt");

    expect(passwordChangedAtPath).toBeDefined();
    expect(passwordChangedAtPath?.instance).toBe("Date");
  });

  it("persists reset token hash, expiration, and passwordChangedAt on User instances without exposing secrets on validation", async () => {
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const changedAt = new Date();

    const user = new User({
      name: "Kavya Iyer",
      email: "kavya@example.com",
      passwordHash: "$2b$10$existinghashvalue",
      passwordResetTokenHash: "a".repeat(64),
      passwordResetExpiresAt: expiresAt,
      passwordChangedAt: changedAt,
    });

    const record = user as unknown as {
      passwordResetTokenHash?: string;
      passwordResetExpiresAt?: Date;
      passwordChangedAt?: Date;
    };

    expect(record.passwordResetTokenHash).toBe("a".repeat(64));
    expect(record.passwordResetExpiresAt).toEqual(expiresAt);
    expect(record.passwordChangedAt).toEqual(changedAt);
    await expect(user.validate()).resolves.toBeUndefined();
  });

  it("refreshes a stale cached User model lacking password-reset schema paths (Next.js HMR)", async () => {
    delete models.User;
    model("User", new Schema({ name: String, email: String }));
    expect(models.User?.schema.path("passwordResetTokenHash")).toBeUndefined();

    vi.resetModules();
    const { User: RefreshedUser } = await import("@/models/user");

    expect(RefreshedUser.schema.path("passwordResetTokenHash")).toBeDefined();
    expect(RefreshedUser.schema.path("passwordResetExpiresAt")).toBeDefined();
    expect(RefreshedUser.schema.path("passwordChangedAt")).toBeDefined();
    expect(RefreshedUser.schema.path("image")).toBeDefined();
  });
});
