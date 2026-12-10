export interface MongoConfig {
  uri: string;
  dbName?: string;
}

/**
 * Reads and validates MongoDB connection configuration from environment variables.
 */
export function getMongoConfig(): MongoConfig {
  const uri = process.env.MONGODB_URI?.trim();

  if (!uri) {
    throw new Error(
      "Missing MONGODB_URI environment variable. Set it in .env.local or your deployment environment.",
    );
  }

  const dbName = process.env.MONGODB_DB_NAME?.trim();

  return dbName ? { uri, dbName } : { uri };
}
