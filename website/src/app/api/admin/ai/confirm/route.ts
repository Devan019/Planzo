import { NextResponse } from "next/server";
import { claimPendingAiAction } from "@/lib/admin/ai-confirmation";
import {
  ForbiddenError,
  requireAdmin,
  UnauthorizedError,
} from "@/lib/auth/session";
import { executeTool } from "@/tools/executor";
import type { ToolErrorCode } from "@/tools/types";

function mapToolErrorCodeToHttpStatus(code: ToolErrorCode): number {
  switch (code) {
    case "UNAUTHORIZED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "CONFLICT":
      return 409;
    case "INVALID_ARGUMENTS":
    case "UNKNOWN_TOOL":
    case "DUPLICATE_TOOL":
      return 400;
    default:
      return 500;
  }
}

/**
 * POST /api/admin/ai/confirm
 * Revalidates admin session, confirmation signature, argument integrity, replay lock,
 * and Zod schema before executing the confirmed tool with server-derived AdminContext.
 */
export async function POST(request: Request): Promise<NextResponse> {
  let adminUser: {
    id: string;
    email: string;
    role: string;
  };
  try {
    adminUser = await requireAdmin();
  } catch (error: unknown) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: "Unable to verify authorization at this time." },
      { status: 500 },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  if (
    typeof rawBody !== "object" ||
    rawBody === null ||
    Array.isArray(rawBody)
  ) {
    return NextResponse.json(
      { error: "Invalid confirmation payload." },
      { status: 400 },
    );
  }

  const body = rawBody as Record<string, unknown>;
  const callId = typeof body.id === "string" ? body.id.trim() : "";
  const toolName =
    typeof body.toolName === "string" ? body.toolName.trim() : "";
  const confirmationToken =
    typeof body.confirmationToken === "string"
      ? body.confirmationToken.trim()
      : "";
  const args = body.arguments;

  if (
    !callId ||
    !toolName ||
    !confirmationToken ||
    typeof args !== "object" ||
    args === null ||
    Array.isArray(args)
  ) {
    return NextResponse.json(
      {
        error:
          "Confirmation payload requires id, toolName, arguments, and confirmationToken.",
      },
      { status: 400 },
    );
  }

  const claimResult = claimPendingAiAction({
    callId,
    toolName,
    arguments: args as Record<string, unknown>,
    confirmationToken,
    adminId: adminUser.id,
  });

  if (!claimResult.ok) {
    return NextResponse.json(
      { error: claimResult.error },
      { status: claimResult.status },
    );
  }

  try {
    const execResult = await executeTool({
      toolName: claimResult.action.toolName,
      args: claimResult.action.arguments,
      context: {
        adminId: adminUser.id,
        adminEmail: adminUser.email,
        adminRole: adminUser.role,
        requestContext: { source: "admin-ai-assistant" },
      },
    });

    claimResult.finalize();

    if (!execResult.ok) {
      return NextResponse.json(
        {
          error: execResult.error.message,
          code: execResult.error.code,
          ...(execResult.error.fieldErrors
            ? { errors: execResult.error.fieldErrors }
            : {}),
        },
        { status: mapToolErrorCodeToHttpStatus(execResult.error.code) },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        toolName: execResult.toolName,
        result: execResult.data,
      },
      { status: 200 },
    );
  } catch {
    claimResult.finalize();
    return NextResponse.json(
      { error: "Unable to execute confirmed action at this time." },
      { status: 500 },
    );
  }
}
