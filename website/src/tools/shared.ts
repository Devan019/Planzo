import { z } from "zod";
import {
  extractMongooseValidationErrors,
  isDuplicateKeyError,
} from "@/lib/events/errors";
import { isObjectIdString } from "@/lib/events/validation";
import { type AdminContext, ToolExecutionError } from "@/tools/types";

export const DISALLOWED_TOOL_CONTEXT_KEYS = new Set<string>([
  "adminId",
  "adminEmail",
  "adminRole",
  "adminContext",
  "context",
  "requestContext",
]);

export const PROTECTED_EVENT_MUTATION_KEYS = new Set<string>([
  "organizerId",
  "eventCode",
  "availableSpots",
  "currency",
  "createdAt",
  "updatedAt",
]);

/**
 * Validates trusted server AdminContext and returns normalized adminId.
 */
export function assertValidAdminContext(context: AdminContext): string {
  if (
    !context ||
    typeof context.adminId !== "string" ||
    context.adminId.trim().length === 0
  ) {
    throw new ToolExecutionError({
      code: "UNAUTHORIZED",
      message: "Authenticated AdminContext with adminId is required.",
    });
  }

  if (
    context.adminRole !== undefined &&
    context.adminRole.trim().toLowerCase() !== "admin"
  ) {
    throw new ToolExecutionError({
      code: "FORBIDDEN",
      message: "Forbidden: Admin access is required.",
    });
  }

  return context.adminId.trim();
}

export function requiredObjectIdSchema(label: string, description?: string) {
  return z
    .string({ error: `${label} is required.` })
    .trim()
    .min(1, { message: `${label} is required.` })
    .refine((val) => isObjectIdString(val), {
      message: `${label} must be a valid identifier.`,
    })
    .meta({
      type: "string",
      description:
        description ?? `24-character hexadecimal MongoDB ObjectId for ${label}.`,
    });
}

export function rejectUnexpectedAndProtectedKeys(
  data: Record<string, unknown>,
  ctx: z.RefinementCtx,
  allowedKeys: Set<string>,
  protectedKeys: Set<string> = PROTECTED_EVENT_MUTATION_KEYS,
): void {
  for (const key of Object.keys(data)) {
    if (allowedKeys.has(key)) continue;
    if (data[key] === undefined) continue;

    if (protectedKeys.has(key) || DISALLOWED_TOOL_CONTEXT_KEYS.has(key)) {
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: `${key} is protected and cannot be supplied by clients.`,
      });
    } else {
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: `Unexpected field '${key}' is not allowed.`,
      });
    }
  }
}

export function parseDateInput(
  val: unknown,
  label: string,
  ctx: z.RefinementCtx,
): Date | typeof z.NEVER {
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) {
      ctx.addIssue({ code: "custom", message: `${label} must be a valid date.` });
      return z.NEVER;
    }
    return new Date(val.getTime());
  }

  if (typeof val === "string" && val.trim().length > 0) {
    const parsed = new Date(val.trim());
    if (Number.isNaN(parsed.getTime())) {
      ctx.addIssue({ code: "custom", message: `${label} must be a valid date.` });
      return z.NEVER;
    }
    return parsed;
  }

  ctx.addIssue({ code: "custom", message: `${label} must be a valid date.` });
  return z.NEVER;
}

export function handleDatabaseToolError(
  error: unknown,
  fallbackMessage: string,
): never {
  if (error instanceof ToolExecutionError) {
    throw error;
  }

  if (isDuplicateKeyError(error)) {
    throw new ToolExecutionError({
      code: "CONFLICT",
      message: "A conflicting record already exists.",
    });
  }

  const validationErrors = extractMongooseValidationErrors(error);
  if (validationErrors) {
    throw new ToolExecutionError({
      code: "INVALID_ARGUMENTS",
      message: "Validation failed.",
      fieldErrors: validationErrors,
    });
  }

  throw new ToolExecutionError({
    code: "EXECUTION_ERROR",
    message: fallbackMessage,
  });
}
