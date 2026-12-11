import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockCompleteExpiredPublishedEvents } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockCompleteExpiredPublishedEvents: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

vi.mock("@/lib/events/completion-job", () => ({
  completeExpiredPublishedEvents: mockCompleteExpiredPublishedEvents,
}));

import { GET, POST } from "@/app/api/cron/complete-events/route";

describe("GET & POST /api/cron/complete-events", () => {
  const originalCronSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.CRON_SECRET;
    mockCompleteExpiredPublishedEvents.mockResolvedValue({
      checkedAt: "2026-12-11T09:00:00.000Z",
      matchedCount: 2,
      completedCount: 2,
    });
  });

  afterEach(() => {
    if (originalCronSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalCronSecret;
    }
  });

  it("allows execution with valid CRON_SECRET bearer token and rejects missing/invalid bearer token with 401", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token";

    const unauthRes = await GET(
      new Request("http://localhost:3000/api/cron/complete-events"),
    );
    expect(unauthRes.status).toBe(401);
    expect(mockCompleteExpiredPublishedEvents).not.toHaveBeenCalled();

    const badRes = await POST(
      new Request("http://localhost:3000/api/cron/complete-events", {
        method: "POST",
        headers: { Authorization: "Bearer wrong-token" },
      }),
    );
    expect(badRes.status).toBe(401);
    expect(mockCompleteExpiredPublishedEvents).not.toHaveBeenCalled();

    const okRes = await GET(
      new Request("http://localhost:3000/api/cron/complete-events", {
        headers: { Authorization: "Bearer super-secret-cron-token" },
      }),
    );
    const payload = (await okRes.json()) as {
      matchedCount: number;
      completedCount: number;
    };

    expect(okRes.status).toBe(200);
    expect(payload.completedCount).toBe(2);
    expect(mockCompleteExpiredPublishedEvents).toHaveBeenCalledTimes(1);
  });

  it("falls back to Admin session authorization when CRON_SECRET is not set", async () => {
    mockAuth.mockResolvedValueOnce(null);
    const unauthRes = await POST(
      new Request("http://localhost:3000/api/cron/complete-events", {
        method: "POST",
      }),
    );
    expect(unauthRes.status).toBe(401);

    mockAuth.mockResolvedValueOnce({
      user: { id: "u1", name: "User", email: "u@planzo.in", role: "user" },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    const forbiddenRes = await POST(
      new Request("http://localhost:3000/api/cron/complete-events", {
        method: "POST",
      }),
    );
    expect(forbiddenRes.status).toBe(403);

    mockAuth.mockResolvedValueOnce({
      user: {
        id: "admin_1",
        name: "Admin",
        email: "admin@planzo.in",
        role: "admin",
      },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    const okRes = await POST(
      new Request("http://localhost:3000/api/cron/complete-events", {
        method: "POST",
      }),
    );
    expect(okRes.status).toBe(200);
    expect(mockCompleteExpiredPublishedEvents).toHaveBeenCalledTimes(1);
  });
});
