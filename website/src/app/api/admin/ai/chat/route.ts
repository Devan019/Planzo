import { NextResponse } from "next/server";
import { createPendingAiAction } from "@/lib/admin/ai-confirmation";
import {
  ForbiddenError,
  requireAdmin,
  UnauthorizedError,
} from "@/lib/auth/session";
import { executeTool } from "@/tools/executor";
import {
  GroqAdapter,
  type GroqChatMessage,
  type GroqHistoryMessage,
} from "@/tools/groq-adapter";

const MAX_ADMIN_PROMPT_LENGTH = 4000;
const MAX_HISTORY_MESSAGES = 10;
const MAX_TOOL_CALLS_PER_PROMPT = 5;

const READ_ONLY_TOOL_NAMES = new Set<string>([
  "find_events",
  "get_booking_statistics",
  "get_event_attendees",
]);

function isReadOnlyToolCall(
  toolName: string,
  args: Record<string, unknown>,
): boolean {
  if (READ_ONLY_TOOL_NAMES.has(toolName)) {
    return true;
  }
  if (toolName === "manage_event_capacity" && args.action !== "UPDATE") {
    return true;
  }
  return false;
}

async function buildAdminRuntimeContextNote(): Promise<string | undefined> {
  if (!process.env.MONGODB_URI?.trim()) {
    return undefined;
  }

  const lines = [`Current UTC timestamp: ${new Date().toISOString()}`];

  try {
    const [{ connectToDatabase }, { EventCategory }] = await Promise.all([
      import("@/lib/db/mongoose"),
      import("@/models/event-category"),
    ]);
    await connectToDatabase();
    const categories = await EventCategory.find({ isActive: true })
      .select("_id name")
      .sort({ name: 1 })
      .limit(50);

    if (categories.length > 0) {
      const categoryList = categories
        .map((cat) => `${cat.name}: ${cat._id.toString()}`)
        .join("; ");
      lines.push(
        `Active EventCategory IDs (use exact 24-hex categoryId matching admin request): ${categoryList}`,
      );
    } else {
      lines.push(
        "Active EventCategory IDs: none found. Ask admin to create/activate a category first.",
      );
    }
  } catch {
    // Non-fatal: still provide current timestamp if DB lookup is unavailable.
  }

  return lines.join("\n");
}

/**
 * POST /api/admin/ai/chat
 * Authenticates an admin, forwards the prompt to GroqAdapter, and returns assistant text
 * plus server-signed tool-call previews without executing any tools automatically.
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
  const adminId = adminUser.id;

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
      { error: "Invalid request payload." },
      { status: 400 },
    );
  }

  const rawRecord = rawBody as Record<string, unknown>;
  const promptRaw = rawRecord.prompt;
  const prompt = typeof promptRaw === "string" ? promptRaw.trim() : "";

  const history: GroqHistoryMessage[] = Array.isArray(rawRecord.history)
    ? rawRecord.history
        .filter(
          (item): item is GroqHistoryMessage =>
            typeof item === "object" &&
            item !== null &&
            !Array.isArray(item) &&
            ((item as { role?: unknown }).role === "user" ||
              (item as { role?: unknown }).role === "assistant") &&
            typeof (item as { content?: unknown }).content === "string" &&
            (item as { content: string }).content.trim().length > 0,
        )
        .slice(-MAX_HISTORY_MESSAGES)
        .map((item) => ({
          role: item.role,
          content: item.content.trim(),
        }))
    : [];

  if (!prompt) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        errors: { prompt: "Prompt is required." },
      },
      { status: 400 },
    );
  }

  if (prompt.length > MAX_ADMIN_PROMPT_LENGTH) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        errors: {
          prompt: `Prompt must not exceed ${MAX_ADMIN_PROMPT_LENGTH} characters.`,
        },
      },
      { status: 400 },
    );
  }

  try {
    const contextNote = await buildAdminRuntimeContextNote();
    const adapter = new GroqAdapter();

    const toolMessages: GroqChatMessage[] = [];
    const executedTools: Array<{
      id: string;
      name: string;
      ok: boolean;
      error?: string;
    }> = [];
    let totalToolCallsUsed = 0;

    for (let step = 0; step <= MAX_TOOL_CALLS_PER_PROMPT; step++) {
      const adapterResult = await adapter.sendAdminPrompt({
        prompt,
        ...(history.length > 0 ? { history } : {}),
        ...(contextNote ? { contextNote } : {}),
        ...(toolMessages.length > 0 ? { toolMessages } : {}),
      });

      if (!adapterResult.ok) {
        const { code, message, fieldErrors } = adapterResult.error;
        const status =
          code === "GROQ_API_ERROR" || code === "EMPTY_RESPONSE" ? 502 : 400;

        return NextResponse.json(
          {
            error: message,
            code,
            ...(fieldErrors ? { errors: fieldErrors } : {}),
          },
          { status },
        );
      }

      if (adapterResult.toolCalls.length === 0) {
        return NextResponse.json(
          {
            model: adapterResult.model,
            content: adapterResult.content,
            toolCalls: [],
            requiresConfirmation: false,
            ...(executedTools.length > 0 ? { executedTools } : {}),
          },
          { status: 200 },
        );
      }

      if (
        totalToolCallsUsed + adapterResult.toolCalls.length >
        MAX_TOOL_CALLS_PER_PROMPT
      ) {
        return NextResponse.json(
          {
            error: `Tool chain limit exceeded (maximum ${MAX_TOOL_CALLS_PER_PROMPT} tool calls per prompt). Please refine your request.`,
            code: "TOOL_CHAIN_LIMIT_EXCEEDED",
            ...(executedTools.length > 0 ? { executedTools } : {}),
          },
          { status: 400 },
        );
      }

      const readOnlyCalls = adapterResult.toolCalls.filter((call) =>
        isReadOnlyToolCall(call.name, call.arguments),
      );
      const mutatingCalls = adapterResult.toolCalls.filter(
        (call) => !isReadOnlyToolCall(call.name, call.arguments),
      );

      // Any mutating or destructive call stops the chain and requires explicit admin confirmation.
      if (mutatingCalls.length > 0) {
        const previewToolCalls = mutatingCalls.map((call) => {
          const { confirmationToken, expiresAt } = createPendingAiAction({
            callId: call.id,
            toolName: call.name,
            arguments: call.arguments,
            adminId,
          });

          return {
            id: call.id,
            name: call.name,
            arguments: call.arguments,
            confirmationToken,
            expiresAt,
          };
        });

        return NextResponse.json(
          {
            model: adapterResult.model,
            content: adapterResult.content,
            toolCalls: previewToolCalls,
            requiresConfirmation: previewToolCalls.length > 0,
            ...(executedTools.length > 0 ? { executedTools } : {}),
          },
          { status: 200 },
        );
      }

      // All calls in this turn are read-only lookups: execute safely with trusted AdminContext and feed results back.
      toolMessages.push({
        role: "assistant",
        content: adapterResult.content ?? null,
        tool_calls: readOnlyCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: {
            name: call.name,
            arguments: JSON.stringify(call.arguments),
          },
        })),
      });

      for (const call of readOnlyCalls) {
        totalToolCallsUsed += 1;
        const execResult = await executeTool({
          toolName: call.name,
          args: call.arguments,
          context: {
            adminId: adminUser.id,
            adminEmail: adminUser.email,
            adminRole: adminUser.role,
            requestContext: { source: "admin-ai-tool-chain" },
          },
        });

        executedTools.push({
          id: call.id,
          name: call.name,
          ok: execResult.ok,
          ...(execResult.ok ? {} : { error: execResult.error.message }),
        });

        toolMessages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(
            execResult.ok
              ? { ok: true, data: execResult.data }
              : { ok: false, error: execResult.error },
          ),
        });
      }
    }

    return NextResponse.json(
      {
        error: `Tool chain limit exceeded (maximum ${MAX_TOOL_CALLS_PER_PROMPT} tool calls per prompt). Please refine your request.`,
        code: "TOOL_CHAIN_LIMIT_EXCEEDED",
        ...(executedTools.length > 0 ? { executedTools } : {}),
      },
      { status: 400 },
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to process admin prompt at this time." },
      { status: 500 },
    );
  }
}
