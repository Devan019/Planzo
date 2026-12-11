import mongoose from "mongoose";

/**
 * Checks whether the active MongoDB connection supports multi-document transactions
 * (replica set member or mongos). Returns true when connection.db is unavailable
 * (e.g., unit/integration tests with mocked Mongoose) so transaction paths are exercised.
 */
export async function supportsMongoTransactions(): Promise<boolean> {
  const db = mongoose.connection?.db;
  if (!db) {
    return true;
  }

  try {
    const hello = await db.admin().command({ hello: 1 });
    return Boolean(hello?.setName || hello?.msg === "isdbgrid");
  } catch {
    return false;
  }
}

/**
 * Returns true if a MongoDB error indicates transactions/retryable writes are unsupported
 * by a standalone deployment (error code 20 / IllegalOperation).
 */
export function isUnsupportedTransactionError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const code = "code" in error ? (error as { code?: unknown }).code : undefined;
  const message =
    "message" in error && typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message
      : "";

  return (
    code === 20 ||
    /Transaction numbers are only allowed on a replica set/i.test(message) ||
    /does not support retryable writes/i.test(message)
  );
}
