import type { z } from "zod";

export interface AdminRequestContext {
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
  source?: string;
}

/**
 * Trusted server-side context provided exclusively by authenticated server callers.
 * Never populated from LLM or client tool arguments.
 */
export interface AdminContext {
  adminId: string;
  adminEmail?: string;
  adminRole?: string;
  requestContext?: AdminRequestContext;
}

export type ToolErrorCode =
  | "UNKNOWN_TOOL"
  | "DUPLICATE_TOOL"
  | "INVALID_ARGUMENTS"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "CONFLICT"
  | "EXECUTION_ERROR";

export interface ToolErrorDetail {
  code: ToolErrorCode;
  message: string;
  fieldErrors?: Record<string, string>;
}

export type ToolExecutionResult<TOutput = unknown> =
  | {
      ok: true;
      toolName: string;
      data: TOutput;
    }
  | {
      ok: false;
      toolName: string;
      error: ToolErrorDetail;
    };

export class ToolExecutionError extends Error {
  public readonly code: ToolErrorCode;
  public readonly fieldErrors?: Record<string, string>;

  constructor(options: {
    code: ToolErrorCode;
    message: string;
    fieldErrors?: Record<string, string>;
  }) {
    super(options.message);
    this.name = "ToolExecutionError";
    this.code = options.code;
    this.fieldErrors = options.fieldErrors;
  }
}

/**
 * Provider-independent interface implemented by all administrative tools.
 */
export interface AdminTool<TInput = unknown, TOutput = unknown> {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: z.ZodType<TInput>;
  execute(input: TInput, context: AdminContext): Promise<TOutput>;
}
