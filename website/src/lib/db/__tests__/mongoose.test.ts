import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockConnect, mockDisconnect, mockPing, mockConnection } = vi.hoisted(
  () => {
    const ping = vi.fn<() => Promise<{ ok: number }>>();
    const connection = {
      readyState: 0,
      db: {
        admin: () => ({
          ping,
        }),
      } as { admin: () => { ping: () => Promise<{ ok: number }> } } | undefined,
    };

    return {
      mockConnect: vi.fn(),
      mockDisconnect: vi.fn(),
      mockPing: ping,
      mockConnection: connection,
    };
  },
);

vi.mock("mongoose", () => ({
  default: {
    connect: mockConnect,
    disconnect: mockDisconnect,
    connection: mockConnection,
  },
}));

import {
  checkDatabaseHealth,
  connectToDatabase,
  disconnectFromDatabase,
  getReadyStateLabel,
} from "@/lib/db/mongoose";

describe("mongoose database utilities", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      MONGODB_URI: "mongodb://localhost:27017/planzo",
      MONGODB_DB_NAME: "planzo",
    };

    delete (globalThis as { __mongooseCache?: unknown }).__mongooseCache;
    mockConnection.readyState = 0;
    mockConnection.db = {
      admin: () => ({
        ping: mockPing,
      }),
    };

    mockConnect.mockReset();
    mockDisconnect.mockReset();
    mockPing.mockReset();
  });

  afterEach(() => {
    process.env = originalEnv;
    delete (globalThis as { __mongooseCache?: unknown }).__mongooseCache;
  });

  it("maps numeric readyState values to readable labels", () => {
    expect(getReadyStateLabel(0)).toBe("disconnected");
    expect(getReadyStateLabel(1)).toBe("connected");
    expect(getReadyStateLabel(2)).toBe("connecting");
    expect(getReadyStateLabel(3)).toBe("disconnecting");
    expect(getReadyStateLabel(99)).toBe("disconnected");
  });

  it("connects once and reuses the cached connection", async () => {
    const fakeInstance = { connection: mockConnection };
    mockConnect.mockImplementation(async () => {
      mockConnection.readyState = 1;
      return fakeInstance;
    });

    const first = await connectToDatabase();
    const second = await connectToDatabase();

    expect(first).toBe(fakeInstance);
    expect(second).toBe(fakeInstance);
    expect(mockConnect).toHaveBeenCalledTimes(1);
    expect(mockConnect).toHaveBeenCalledWith(
      "mongodb://localhost:27017/planzo",
      {
        bufferCommands: false,
        dbName: "planzo",
      },
    );
  });

  it("reuses an in-flight connection promise for concurrent callers", async () => {
    const fakeInstance = { connection: mockConnection };
    let resolveConnect: ((value: unknown) => void) | undefined;

    mockConnect.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveConnect = resolve;
        }),
    );

    const firstPromise = connectToDatabase();
    const secondPromise = connectToDatabase();

    expect(mockConnect).toHaveBeenCalledTimes(1);

    mockConnection.readyState = 1;
    resolveConnect?.(fakeInstance);

    const [first, second] = await Promise.all([firstPromise, secondPromise]);
    expect(first).toBe(fakeInstance);
    expect(second).toBe(fakeInstance);
  });

  it("clears the cached promise when connection fails so callers can retry", async () => {
    const fakeInstance = { connection: mockConnection };
    mockConnect.mockRejectedValueOnce(new Error("Connection refused"));
    mockConnect.mockImplementationOnce(async () => {
      mockConnection.readyState = 1;
      return fakeInstance;
    });

    await expect(connectToDatabase()).rejects.toThrow("Connection refused");

    const retried = await connectToDatabase();
    expect(retried).toBe(fakeInstance);
    expect(mockConnect).toHaveBeenCalledTimes(2);
  });

  it("disconnects active connections and clears the cache", async () => {
    const fakeInstance = { connection: mockConnection };
    mockConnect.mockImplementation(async () => {
      mockConnection.readyState = 1;
      return fakeInstance;
    });
    mockDisconnect.mockImplementation(async () => {
      mockConnection.readyState = 0;
    });

    await connectToDatabase();
    await disconnectFromDatabase();

    expect(mockDisconnect).toHaveBeenCalledTimes(1);

    await connectToDatabase();
    expect(mockConnect).toHaveBeenCalledTimes(2);
  });

  it("reports healthy database status when ping succeeds", async () => {
    const fakeInstance = { connection: mockConnection };
    mockConnect.mockImplementation(async () => {
      mockConnection.readyState = 1;
      return fakeInstance;
    });
    mockPing.mockResolvedValue({ ok: 1 });

    const health = await checkDatabaseHealth();

    expect(health.status).toBe("connected");
    expect(health.readyState).toBe(1);
    expect(typeof health.latencyMs).toBe("number");
    expect(health.error).toBeUndefined();
    expect(mockPing).toHaveBeenCalledTimes(1);
  });

  it("reports degraded database status when connection or ping fails", async () => {
    mockConnect.mockRejectedValue(new Error("MongoServerSelectionError"));

    const health = await checkDatabaseHealth();

    expect(health).toEqual({
      status: "disconnected",
      readyState: 0,
      error: "MongoServerSelectionError",
    });
  });

  it("reports disconnected status when database handle is unavailable", async () => {
    const fakeInstance = { connection: mockConnection };
    mockConnect.mockImplementation(async () => {
      mockConnection.readyState = 1;
      mockConnection.db = undefined;
      return fakeInstance;
    });

    const health = await checkDatabaseHealth();

    expect(health).toEqual({
      status: "disconnected",
      readyState: 1,
      error: "Database handle is unavailable.",
    });
  });
});
