import { NextResponse } from "next/server";
import { createPendingAiAction } from "@/lib/admin/ai-confirmation";
import {
  ForbiddenError,
  requireAdmin,
  UnauthorizedError,
} from "@/lib/auth/session";
import { GroqAdapter, type GroqHistoryMessage } from "@/tools/groq-adapter";

const MAX_ADMIN_PROMPT_LENGTH = 4000;
const MAX_HISTORY_MESSAGES = 10;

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
  let adminId: string;
  try {
    const adminUser = await requireAdmin();
    adminId = adminUser.id;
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
    const adapterResult = await adapter.sendAdminPrompt({
      prompt,
      ...(history.length > 0 ? { history } : {}),
      ...(contextNote ? { contextNote } : {}),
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

    const previewToolCalls = adapterResult.toolCalls.map((call) => {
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
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to process admin prompt at this time." },
      { status: 500 },
    );
  }
}
