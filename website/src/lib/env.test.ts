import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getMongoConfig } from "@/lib/env";

describe("getMongoConfig", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("returns trimmed URI when MONGODB_URI is provided", () => {
    process.env.MONGODB_URI = "  mongodb://localhost:27017/planzo  ";
    delete process.env.MONGODB_DB_NAME;

    expect(getMongoConfig()).toEqual({
      uri: "mongodb://localhost:27017/planzo",
    });
  });

  it("includes dbName when MONGODB_DB_NAME is provided", () => {
    process.env.MONGODB_URI = "mongodb://localhost:27017/planzo";
    process.env.MONGODB_DB_NAME = "  planzo_prod  ";

    expect(getMongoConfig()).toEqual({
      uri: "mongodb://localhost:27017/planzo",
      dbName: "planzo_prod",
    });
  });

  it("throws when MONGODB_URI is missing or blank", () => {
    delete process.env.MONGODB_URI;
    expect(() => getMongoConfig()).toThrow(/MONGODB_URI/);

    process.env.MONGODB_URI = "   ";
    expect(() => getMongoConfig()).toThrow(/MONGODB_URI/);
  });
});
