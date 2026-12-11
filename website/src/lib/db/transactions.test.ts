import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isUnsupportedTransactionError,
  supportsMongoTransactions,
} from "@/lib/db/transactions";

describe("MongoDB transaction topology helper", () => {
  const originalDb = mongoose.connection.db;

  afterEach(() => {
    Object.defineProperty(mongoose.connection, "db", {
      value: originalDb,
      configurable: true,
    });
  });

  it("returns true when connection.db is unavailable (mocked test environment)", async () => {
    Object.defineProperty(mongoose.connection, "db", {
      value: undefined,
      configurable: true,
    });

    await expect(supportsMongoTransactions()).resolves.toBe(true);
  });

  it("returns false for standalone mongod (no setName and not mongos)", async () => {
    Object.defineProperty(mongoose.connection, "db", {
      value: {
        admin: () => ({
          command: vi.fn().mockResolvedValue({ isWritablePrimary: true }),
        }),
      },
      configurable: true,
    });

    await expect(supportsMongoTransactions()).resolves.toBe(false);
  });

  it("returns true for replica set member or mongos", async () => {
    Object.defineProperty(mongoose.connection, "db", {
      value: {
        admin: () => ({
          command: vi.fn().mockResolvedValue({ setName: "rs0" }),
        }),
      },
      configurable: true,
    });
    await expect(supportsMongoTransactions()).resolves.toBe(true);

    Object.defineProperty(mongoose.connection, "db", {
      value: {
        admin: () => ({
          command: vi.fn().mockResolvedValue({ msg: "isdbgrid" }),
        }),
      },
      configurable: true,
    });
    await expect(supportsMongoTransactions()).resolves.toBe(true);
  });

  it("identifies MongoDB code 20 / retryable write standalone errors", () => {
    expect(
      isUnsupportedTransactionError({
        code: 20,
        message: "Transaction numbers are only allowed on a replica set member or mongos",
      }),
    ).toBe(true);

    expect(
      isUnsupportedTransactionError(
        new Error("This MongoDB deployment does not support retryable writes."),
      ),
    ).toBe(true);

    expect(isUnsupportedTransactionError(new Error("Other error"))).toBe(false);
  });
});
