import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";

describe("password hashing utilities", () => {
  it("hashes a plaintext password into a non-plaintext salted digest", async () => {
    const plain = "StrongPass!2026";
    const hash = await hashPassword(plain);

    expect(typeof hash).toBe("string");
    expect(hash.length).toBeGreaterThan(32);
    expect(hash).not.toBe(plain);
    expect(hash).not.toContain(plain);
  });

  it("produces unique salts/hashes for identical passwords", async () => {
    const plain = "StrongPass!2026";
    const firstHash = await hashPassword(plain);
    const secondHash = await hashPassword(plain);

    expect(firstHash).not.toBe(secondHash);
  });

  it("verifies a matching password against its stored hash", async () => {
    const plain = "EventManager#99";
    const hash = await hashPassword(plain);

    await expect(verifyPassword(plain, hash)).resolves.toBe(true);
  });

  it("rejects an incorrect password", async () => {
    const hash = await hashPassword("EventManager#99");

    await expect(verifyPassword("WrongPassword#99", hash)).resolves.toBe(false);
  });

  it("rejects empty or malformed password hashes safely", async () => {
    await expect(verifyPassword("AnyPass123!", "")).resolves.toBe(false);
    await expect(verifyPassword("AnyPass123!", "not-a-valid-hash")).resolves.toBe(
      false,
    );
  });

  it("rejects empty plaintext passwords when hashing", async () => {
    await expect(hashPassword("")).rejects.toThrow();
    await expect(hashPassword("   ")).rejects.toThrow();
  });

  it("supports unicode and long passwords consistently", async () => {
    const unicodePass = "P@ssw0rd-🔐-日本語-2026-LongEnoughToStressBuffer";
    const hash = await hashPassword(unicodePass);

    await expect(verifyPassword(unicodePass, hash)).resolves.toBe(true);
    await expect(verifyPassword(`${unicodePass}x`, hash)).resolves.toBe(false);
  });
});
