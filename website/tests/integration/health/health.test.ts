import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockConnect, mockPing, mockConnection } = vi.hoisted(() => {
  const ping = vi.fn<() => Promise<{ ok: number }>>();
  const connection = {
    readyState: 0,
    db: {
      admin: () => ({
        ping,
      }),
    },
  };

  return {
    mockConnect: vi.fn(),
    mockPing: ping,
    mockConnection: connection,
  };
});

vi.mock("mongoose", () => ({
  default: {
    connect: mockConnect,
    disconnect: vi.fn(),
    connection: mockConnection,
  },
}));

import { GET } from "@/app/api/health/route";
import type { HealthCheckResponse } from "@/types/health";

describe("Health module integration (route -> db -> env)", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      MONGODB_URI: "mongodb://localhost:27017/planzo",
      MONGODB_DB_NAME: "planzo",
    };
    delete (globalThis as { __mongooseCache?: unknown }).__mongooseCache;
    mockConnection.readyState = 0;
    mockConnect.mockReset();
    mockPing.mockReset();
  });

  afterEach(() => {
    process.env = originalEnv;
    delete (globalThis as { __mongooseCache?: unknown }).__mongooseCache;
  });

  it("connects via mongoose, pings MongoDB, and returns 200 ok", async () => {
    mockConnect.mockImplementation(async () => {
      mockConnection.readyState = 1;
      return { connection: mockConnection };
    });
    mockPing.mockResolvedValue({ ok: 1 });

    const response = await GET();
    const payload = (await response.json()) as HealthCheckResponse;

    expect(response.status).toBe(200);
    expect(mockConnect).toHaveBeenCalledWith("mongodb://localhost:27017/planzo", {
      bufferCommands: false,
      dbName: "planzo",
    });
    expect(mockPing).toHaveBeenCalledTimes(1);
    expect(payload.status).toBe("ok");
    expect(payload.checks.database.status).toBe("connected");
    expect(payload.checks.database.readyState).toBe(1);
  });

  it("returns 503 degraded when MONGODB_URI is missing", async () => {
    delete process.env.MONGODB_URI;

    const response = await GET();
    const payload = (await response.json()) as HealthCheckResponse;

    expect(response.status).toBe(503);
    expect(payload.status).toBe("degraded");
    expect(payload.checks.database.status).toBe("disconnected");
    expect(payload.checks.database.error).toMatch(/MONGODB_URI/);
  });
});
