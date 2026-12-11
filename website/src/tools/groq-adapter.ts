import Groq from "groq-sdk";
import { z } from "zod";
import { BACKEND_CONTROLLED_EVENT_FIELDS } from "@/lib/events/event-creation-schema";
import { adminToolRegistry, type ToolRegistry } from "@/tools/registry";

export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-20b";

const DEFAULT_ADMIN_SYSTEM_PROMPT = [
  "You are Planzo's AI Admin Assistant.",
  "Help administrators prepare structured actions using the registered tools.",
  "Never fabricate or override server-controlled fields such as organizerId, eventCode, status, visibility, availableSpots, currency, createdAt, updatedAt, or admin context.",
  "If required details are missing or ambiguous, ask a concise clarifying question instead of calling a tool.",
].join(" ");

const DISALLOWED_LLM_ARGUMENT_KEYS = new Set<string>([
  ...BACKEND_CONTROLLED_EVENT_FIELDS,
  "adminId",
  "adminEmail",
  "adminRole",
  "adminContext",
  "context",
  "requestContext",
]);

export interface GroqFunctionToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, unknown>;
      required?: string[];
      additionalProperties: false;
    };
  };
}

export interface GroqChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface GroqRawToolCall {
  id?: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
}

export interface GroqCompletionResponse {
  choices?: Array<{
    message?: {
      role?: string;
      content?: string | null;
      tool_calls?: GroqRawToolCall[] | null;
    } | null;
  }> | null;
}

export interface GroqChatCompletionsClient {
  chat: {
    completions: {
      create(params: {
        model: string;
        messages: GroqChatMessage[];
        tools?: GroqFunctionToolDefinition[];
      }): Promise<GroqCompletionResponse>;
    };
  };
}

export interface ParsedGroqToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export type GroqAdapterErrorCode =
  | "INVALID_TOOL_CALL"
  | "MALFORMED_ARGUMENTS"
  | "UNKNOWN_TOOL"
  | "EMPTY_RESPONSE"
  | "GROQ_API_ERROR";

export type GroqAdapterPromptResult =
  | {
      ok: true;
      model: string;
      content: string | null;
      toolCalls: ParsedGroqToolCall[];
    }
  | {
      ok: false;
      error: {
        code: GroqAdapterErrorCode;
        message: string;
        fieldErrors?: Record<string, string>;
      };
    };

export interface GroqAdapterOptions {
  registry?: ToolRegistry;
  client?: GroqChatCompletionsClient;
  model?: string;
}

export interface SendAdminPromptInput {
  prompt: string;
  systemPrompt?: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatZodErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

function convertZodSchemaToGroqParameters(
  schema: z.ZodType<unknown>,
): GroqFunctionToolDefinition["function"]["parameters"] {
  const rawJsonSchema = z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
  }) as Record<string, unknown>;

  const rawProperties = isPlainRecord(rawJsonSchema.properties)
    ? rawJsonSchema.properties
    : {};
  const properties: Record<string, unknown> = {};

  for (const [key, propSchema] of Object.entries(rawProperties)) {
    if (!DISALLOWED_LLM_ARGUMENT_KEYS.has(key)) {
      properties[key] = propSchema;
    }
  }

  const required = Array.isArray(rawJsonSchema.required)
    ? rawJsonSchema.required.filter(
        (key): key is string =>
          typeof key === "string" && !DISALLOWED_LLM_ARGUMENT_KEYS.has(key),
      )
    : undefined;

  return {
    type: "object",
    properties,
    ...(required && required.length > 0 ? { required } : {}),
    additionalProperties: false,
  };
}

/**
 * Provider adapter connecting Planzo's ToolRegistry to Groq Cloud chat completions.
 * Strictly converts tool schemas, sends prompts, and validates/parses returned tool calls
 * without executing tools automatically.
 */
export class GroqAdapter {
  private readonly registry: ToolRegistry;
  private readonly model: string;
  private client: GroqChatCompletionsClient | undefined;

  constructor(options: GroqAdapterOptions = {}) {
    this.registry = options.registry ?? adminToolRegistry;
    this.client = options.client;
    this.model = options.model?.trim() || DEFAULT_GROQ_MODEL;
  }

  private getClient(): GroqChatCompletionsClient {
    if (!this.client) {
      const apiKey = process.env.GROQ_API_KEY?.trim();
      if (!apiKey) {
        throw new Error("Missing GROQ_API_KEY configuration.");
      }
      this.client = new Groq({ apiKey }) as unknown as GroqChatCompletionsClient;
    }
    return this.client;
  }

  /**
   * Converts all registered AdminTools into Groq-compatible function definitions.
   */
  toGroqTools(): GroqFunctionToolDefinition[] {
    return this.registry.list().map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: convertZodSchemaToGroqParameters(tool.inputSchema),
      },
    }));
  }

  /**
   * Sends an admin prompt to Groq with registered tool definitions and returns
   * either assistant text or validated (unexecuted) tool calls.
   */
  async sendAdminPrompt(
    input: SendAdminPromptInput,
  ): Promise<GroqAdapterPromptResult> {
    const prompt = typeof input?.prompt === "string" ? input.prompt.trim() : "";
    if (!prompt) {
      return {
        ok: false,
        error: {
          code: "INVALID_TOOL_CALL",
          message: "Admin prompt must be a non-empty string.",
        },
      };
    }

    const systemContent =
      typeof input.systemPrompt === "string" && input.systemPrompt.trim().length > 0
        ? input.systemPrompt.trim()
        : DEFAULT_ADMIN_SYSTEM_PROMPT;

    const tools = this.toGroqTools();
    let response: GroqCompletionResponse;

    try {
      const client = this.getClient();
      response = await client.chat.completions.create({
        model: this.model,
        messages: [
          { role: "system", content: systemContent },
          { role: "user", content: prompt },
        ],
        ...(tools.length > 0 ? { tools } : {}),
      });
    } catch {
      return {
        ok: false,
        error: {
          code: "GROQ_API_ERROR",
          message: "Unable to complete request with Groq service.",
        },
      };
    }

    const message = response?.choices?.[0]?.message;
    if (!message) {
      return {
        ok: false,
        error: {
          code: "EMPTY_RESPONSE",
          message: "Groq returned an empty response.",
        },
      };
    }

    const rawToolCalls = Array.isArray(message.tool_calls)
      ? message.tool_calls
      : [];

    if (rawToolCalls.length === 0) {
      const content =
        typeof message.content === "string" ? message.content : null;
      if (!content || content.trim().length === 0) {
        return {
          ok: false,
          error: {
            code: "EMPTY_RESPONSE",
            message: "Groq returned an empty response.",
          },
        };
      }

      return {
        ok: true,
        model: this.model,
        content,
        toolCalls: [],
      };
    }

    const parsedToolCalls: ParsedGroqToolCall[] = [];

    for (const rawCall of rawToolCalls) {
      const callId = typeof rawCall?.id === "string" ? rawCall.id.trim() : "";
      const toolName =
        typeof rawCall?.function?.name === "string"
          ? rawCall.function.name.trim()
          : "";

      if (!toolName) {
        return {
          ok: false,
          error: {
            code: "UNKNOWN_TOOL",
            message: "Tool call is missing a tool name.",
          },
        };
      }

      const registeredTool = this.registry.get(toolName);
      if (!registeredTool) {
        return {
          ok: false,
          error: {
            code: "UNKNOWN_TOOL",
            message: `Unknown tool '${toolName}'.`,
          },
        };
      }

      if (!callId) {
        return {
          ok: false,
          error: {
            code: "MALFORMED_ARGUMENTS",
            message: `Tool call '${toolName}' is missing a call ID.`,
          },
        };
      }

      const rawArgsText = rawCall?.function?.arguments;
      if (typeof rawArgsText !== "string") {
        return {
          ok: false,
          error: {
            code: "MALFORMED_ARGUMENTS",
            message: `Arguments for tool '${toolName}' must be a JSON string.`,
          },
        };
      }

      let parsedArgs: unknown;
      try {
        parsedArgs = JSON.parse(rawArgsText);
      } catch {
        return {
          ok: false,
          error: {
            code: "MALFORMED_ARGUMENTS",
            message: `Malformed JSON arguments for tool '${toolName}'.`,
          },
        };
      }

      if (!isPlainRecord(parsedArgs)) {
        return {
          ok: false,
          error: {
            code: "MALFORMED_ARGUMENTS",
            message: `Arguments for tool '${toolName}' must decode to a JSON object.`,
          },
        };
      }

      for (const disallowedKey of DISALLOWED_LLM_ARGUMENT_KEYS) {
        if (
          Object.prototype.hasOwnProperty.call(parsedArgs, disallowedKey) &&
          parsedArgs[disallowedKey] !== undefined
        ) {
          return {
            ok: false,
            error: {
              code: "INVALID_TOOL_CALL",
              message: `Tool call '${toolName}' attempted to supply protected field '${disallowedKey}'.`,
              fieldErrors: {
                [disallowedKey]: `${disallowedKey} cannot be supplied by the model.`,
              },
            },
          };
        }
      }

      const validation = registeredTool.inputSchema.safeParse(parsedArgs);
      if (!validation.success) {
        return {
          ok: false,
          error: {
            code: "INVALID_TOOL_CALL",
            message: `Tool call '${toolName}' arguments failed validation.`,
            fieldErrors: formatZodErrors(validation.error),
          },
        };
      }

      parsedToolCalls.push({
        id: callId,
        name: registeredTool.name,
        arguments: parsedArgs,
      });
    }

    return {
      ok: true,
      model: this.model,
      content: typeof message.content === "string" ? message.content : null,
      toolCalls: parsedToolCalls,
    };
  }
}
