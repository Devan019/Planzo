/**
 * Returns true if the error represents a MongoDB duplicate key constraint violation (E11000).
 */
export function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

/**
 * Extracts field-level validation messages from Mongoose CastError or ValidationError instances.
 */
export function extractMongooseValidationErrors(
  error: unknown,
): Record<string, string> | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }

  const name = "name" in error ? (error as { name?: unknown }).name : undefined;

  if (name === "CastError") {
    const path =
      "path" in error && typeof (error as { path?: unknown }).path === "string"
        ? (error as { path: string }).path
        : "field";
    return { [path]: `Invalid ${path} format.` };
  }

  if (name === "ValidationError" && "errors" in error) {
    const rawErrors = (error as { errors?: unknown }).errors;
    if (typeof rawErrors !== "object" || rawErrors === null) {
      return null;
    }

    const mapped: Record<string, string> = {};
    for (const [field, detail] of Object.entries(rawErrors)) {
      if (
        typeof detail === "object" &&
        detail !== null &&
        "message" in detail &&
        typeof (detail as { message?: unknown }).message === "string"
      ) {
        mapped[field] = (detail as { message: string }).message;
      } else {
        mapped[field] = `Invalid ${field}.`;
      }
    }

    return Object.keys(mapped).length > 0 ? mapped : null;
  }

  return null;
}
