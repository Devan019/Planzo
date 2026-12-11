import { createHash, randomBytes } from "node:crypto";

export const DEFAULT_PASSWORD_RESET_EXPIRY_MINUTES = 30;
const MIN_EXPIRY_MINUTES = 5;
const MAX_EXPIRY_MINUTES = 1440;
const TOKEN_BYTE_LENGTH = 32;

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 5;

export interface PasswordResetTokenBundle {
  rawToken: string;
  tokenHash: string;
  expiresAt: Date;
  expiresInMinutes: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

const globalForResetRateLimit = globalThis as typeof globalThis & {
  __planzoPasswordResetRateLimit?: Map<string, number[]>;
};

function getRateLimitStore(): Map<string, number[]> {
  if (!globalForResetRateLimit.__planzoPasswordResetRateLimit) {
    globalForResetRateLimit.__planzoPasswordResetRateLimit = new Map<
      string,
      number[]
    >();
  }
  return globalForResetRateLimit.__planzoPasswordResetRateLimit;
}

/**
 * Clears in-memory password reset rate-limit counters (intended for test isolation).
 */
export function clearPasswordResetRateLimits(): void {
  getRateLimitStore().clear();
}

/**
 * Resolves the configured password reset expiration window in minutes.
 */
export function getPasswordResetExpiryMinutes(override?: number): number {
  if (
    typeof override === "number" &&
    Number.isFinite(override) &&
    override >= MIN_EXPIRY_MINUTES &&
    override <= MAX_EXPIRY_MINUTES
  ) {
    return Math.floor(override);
  }

  const rawEnv = process.env.PASSWORD_RESET_EXPIRY_MINUTES?.trim();
  if (rawEnv) {
    const parsed = Number.parseInt(rawEnv, 10);
    if (
      Number.isFinite(parsed) &&
      parsed >= MIN_EXPIRY_MINUTES &&
      parsed <= MAX_EXPIRY_MINUTES
    ) {
      return parsed;
    }
  }

  return DEFAULT_PASSWORD_RESET_EXPIRY_MINUTES;
}

/**
 * Produces a deterministic SHA-256 hex digest for storing or looking up reset tokens.
 */
export function hashPasswordResetToken(rawToken: string): string {
  if (typeof rawToken !== "string" || rawToken.trim().length === 0) {
    throw new Error("Reset token must be a non-empty string.");
  }

  return createHash("sha256").update(rawToken.trim(), "utf8").digest("hex");
}

/**
 * Generates a cryptographically random, single-use reset token and its hashed representation.
 */
export function generatePasswordResetToken(
  expiryMinutes?: number,
): PasswordResetTokenBundle {
  const expiresInMinutes = getPasswordResetExpiryMinutes(expiryMinutes);
  const rawToken = randomBytes(TOKEN_BYTE_LENGTH).toString("base64url");
  const tokenHash = hashPasswordResetToken(rawToken);
  const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);

  return {
    rawToken,
    tokenHash,
    expiresAt,
    expiresInMinutes,
  };
}

/**
 * Resolves the trusted application base URL from environment configuration, ignoring request Host headers.
 */
export function resolveConfiguredAppUrl(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.APP_URL,
    process.env.AUTH_URL,
    process.env.NEXTAUTH_URL,
  ];

  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (!trimmed) continue;

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed env candidate and try next fallback.
    }
  }

  return "http://localhost:3000";
}

/**
 * Builds the password reset link anchored strictly to the configured application origin.
 */
export function buildPasswordResetUrl(rawToken: string): string {
  const baseUrl = resolveConfiguredAppUrl();
  return `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
}

/**
 * Enforces an in-memory sliding-window rate limit for password reset requests.
 */
export function consumePasswordResetRateLimit(
  keys: string[],
  nowMs: number = Date.now(),
): RateLimitResult {
  const store = getRateLimitStore();
  const windowStart = nowMs - RATE_LIMIT_WINDOW_MS;

  // Prune stale buckets opportunistically to keep memory bounded in serverless instances.
  if (store.size > 500) {
    for (const [entryKey, timestamps] of store.entries()) {
      const recent = timestamps.filter((ts) => ts > windowStart);
      if (recent.length === 0) {
        store.delete(entryKey);
      } else {
        store.set(entryKey, recent);
      }
    }
  }

  const normalizedKeys = keys
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length > 0);

  let maxRetryAfterSeconds = 0;

  for (const key of normalizedKeys) {
    const existing = store.get(key) ?? [];
    const recent = existing.filter((ts) => ts > windowStart);
    store.set(key, recent);

    if (recent.length >= RATE_LIMIT_MAX_ATTEMPTS) {
      const oldestInWindow = recent[0] ?? nowMs;
      const retryMs = Math.max(1000, oldestInWindow + RATE_LIMIT_WINDOW_MS - nowMs);
      maxRetryAfterSeconds = Math.max(
        maxRetryAfterSeconds,
        Math.ceil(retryMs / 1000),
      );
    }
  }

  if (maxRetryAfterSeconds > 0) {
    return {
      allowed: false,
      retryAfterSeconds: maxRetryAfterSeconds,
    };
  }

  for (const key of normalizedKeys) {
    const recent = store.get(key) ?? [];
    recent.push(nowMs);
    store.set(key, recent);
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
  };
}
