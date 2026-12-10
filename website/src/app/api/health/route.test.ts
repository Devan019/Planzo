import { describe, expect, it, vi } from "vitest";

const { mockCheckDatabaseHealth } = vi.hoisted(() => ({
  mockCheckDatabaseHealth: vi.fn(),
}));

vi.mock("@/lib/db/mongoose", () => ({
  checkDatabaseHealth: mockCheckDatabaseHealth,
}));

import { GET } from "@/app/api/health/route";
import type { HealthCheckResponse } from "@/types/health";

describe("GET /api/health", () => {
  it("returns 200 and ok payload when database is connected", async () => {
    mockCheckDatabaseHealth.mockResolvedValue({
      status: "connected",
      readyState: 1,
      latencyMs: 4,
    });

    const response = await GET();
    const body = (await response.json()) as HealthCheckResponse;

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(body.status).toBe("ok");
    expect(body.service).toBe("event-management-system");
    expect(body.checks.app).toBe("up");
    expect(body.checks.database).toEqual({
      status: "connected",
      readyState: 1,
      latencyMs: 4,
    });
    expect(typeof body.uptimeSeconds).toBe("number");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it("returns 503 and degraded payload when database is unavailable", async () => {
    mockCheckDatabaseHealth.mockResolvedValue({
      status: "disconnected",
      readyState: 0,
      error: "Database unreachable",
    });

    const response = await GET();
    const body = (await response.json()) as HealthCheckResponse;

    expect(response.status).toBe(503);
    expect(body.status).toBe("degraded");
    expect(body.checks.app).toBe("up");
    expect(body.checks.database).toEqual({
      status: "disconnected",
      readyState: 0,
      error: "Database unreachable",
    });
  });
});
