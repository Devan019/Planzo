import { z } from "zod";
import { adminToolRegistry, type ToolRegistry } from "@/tools/registry";
import {
  type AdminContext,
  ToolExecutionError,
  type ToolExecutionResult,
} from "@/tools/types";

export interface ExecuteToolParams {
  toolName: string;
  args: unknown;
  context: AdminContext;
  registry?: ToolRegistry;
}

function formatZodIssues(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

function validateTrustedAdminContext(context: unknown):
  | { ok: true; context: AdminContext }
  | { ok: false; code: "UNAUTHORIZED" | "FORBIDDEN"; message: string } {
  if (!context || typeof context !== "object" || Array.isArray(context)) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      message: "Trusted AdminContext with an authenticated adminId is required.",
    };
  }

  const candidate = context as AdminContext;
  if (
    typeof candidate.adminId !== "string" ||
    candidate.adminId.trim().length === 0
  ) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      message: "Trusted AdminContext with a valid adminId is required.",
    };
  }

  if (
    candidate.adminRole !== undefined &&
    candidate.adminRole.trim().toLowerCase() !== "admin"
  ) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Forbidden: Admin access is required to execute admin tools.",
    };
  }

  return {
    ok: true,
    context: {
      adminId: candidate.adminId.trim(),
      ...(typeof candidate.adminEmail === "string" &&
      candidate.adminEmail.trim().length > 0
        ? { adminEmail: candidate.adminEmail.trim() }
        : {}),
      ...(typeof candidate.adminRole === "string" &&
      candidate.adminRole.trim().length > 0
        ? { adminRole: candidate.adminRole.trim() }
        : {}),
      ...(candidate.requestContext !== undefined
        ? { requestContext: candidate.requestContext }
        : {}),
    },
  };
}

/**
 * Validates tool name, trusted AdminContext, and Zod input arguments before executing an AdminTool.
 */
export async function executeTool<TOutput = unknown>(
  params: ExecuteToolParams,
): Promise<ToolExecutionResult<TOutput>> {
  const registry = params.registry ?? adminToolRegistry;
  const normalizedName =
    typeof params.toolName === "string" ? params.toolName.trim() : "";

  const tool = registry.get(normalizedName);
  if (!tool) {
    return {
      ok: false,
      toolName: normalizedName,
      error: {
        code: "UNKNOWN_TOOL",
        message: normalizedName
          ? `Unknown tool '${normalizedName}'.`
          : "Tool name is required.",
      },
    };
  }

  const contextCheck = validateTrustedAdminContext(params.context);
  if (!contextCheck.ok) {
    return {
      ok: false,
      toolName: tool.name,
      error: {
        code: contextCheck.code,
        message: contextCheck.message,
      },
    };
  }

  const parsedArgs = tool.inputSchema.safeParse(params.args);
  if (!parsedArgs.success) {
    return {
      ok: false,
      toolName: tool.name,
      error: {
        code: "INVALID_ARGUMENTS",
        message: "Tool arguments failed validation.",
        fieldErrors: formatZodIssues(parsedArgs.error),
      },
    };
  }

  try {
    const data = (await tool.execute(
      parsedArgs.data,
      contextCheck.context,
    )) as TOutput;
    return {
      ok: true,
      toolName: tool.name,
      data,
    };
  } catch (error: unknown) {
    if (error instanceof ToolExecutionError) {
      return {
        ok: false,
        toolName: tool.name,
        error: {
          code: error.code,
          message: error.message,
          ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
        },
      };
    }

    return {
      ok: false,
      toolName: tool.name,
      error: {
        code: "EXECUTION_ERROR",
        message: "Tool execution failed unexpectedly.",
      },
    };
  }
}
