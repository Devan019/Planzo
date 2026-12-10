import mongoose, { type ConnectOptions, type Mongoose } from "mongoose";
import { getMongoConfig } from "@/lib/env";
import type { DatabaseConnectionState, DatabaseHealth } from "@/types/health";

interface MongooseCache {
  conn: Mongoose | null;
  promise: Promise<Mongoose> | null;
}

type GlobalWithMongooseCache = typeof globalThis & {
  __mongooseCache?: MongooseCache;
};

const READY_STATE_LABELS: Record<number, DatabaseConnectionState> = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

function getCache(): MongooseCache {
  const globalWithCache = globalThis as GlobalWithMongooseCache;
  if (!globalWithCache.__mongooseCache) {
    globalWithCache.__mongooseCache = { conn: null, promise: null };
  }
  return globalWithCache.__mongooseCache;
}

/**
 * Maps a Mongoose connection readyState numeric code to a readable state label.
 */
export function getReadyStateLabel(readyState: number): DatabaseConnectionState {
  return READY_STATE_LABELS[readyState] ?? "disconnected";
}

/**
 * Establishes and caches a reusable Mongoose connection across hot reloads and requests.
 */
export async function connectToDatabase(): Promise<Mongoose> {
  const cache = getCache();

  if (cache.conn && mongoose.connection.readyState === 1) {
    return cache.conn;
  }

  if (!cache.promise) {
    const { uri, dbName } = getMongoConfig();
    const options: ConnectOptions = {
      bufferCommands: false,
      ...(dbName ? { dbName } : {}),
    };

    cache.promise = mongoose.connect(uri, options).catch((error: unknown) => {
      cache.promise = null;
      cache.conn = null;
      throw error;
    });
  }

  cache.conn = await cache.promise;
  return cache.conn;
}

/**
 * Closes the active Mongoose connection and clears the cached connection state.
 */
export async function disconnectFromDatabase(): Promise<void> {
  const cache = getCache();
  cache.conn = null;
  cache.promise = null;

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

/**
 * Verifies MongoDB connectivity by ensuring an active connection and running an admin ping.
 */
export async function checkDatabaseHealth(): Promise<DatabaseHealth> {
  const startedAt = Date.now();

  try {
    await connectToDatabase();
    const readyState = mongoose.connection.readyState;

    if (readyState !== 1) {
      return {
        status: getReadyStateLabel(readyState),
        readyState,
        error: "Database connection is not in a connected state.",
      };
    }

    const db = mongoose.connection.db;
    if (!db) {
      return {
        status: "disconnected",
        readyState,
        error: "Database handle is unavailable.",
      };
    }

    await db.admin().ping();

    return {
      status: "connected",
      readyState,
      latencyMs: Date.now() - startedAt,
    };
  } catch (error: unknown) {
    const readyState = mongoose.connection.readyState;
    const message =
      error instanceof Error ? error.message : "Unknown database error.";

    return {
      status: getReadyStateLabel(readyState),
      readyState,
      error: message,
    };
  }
}
