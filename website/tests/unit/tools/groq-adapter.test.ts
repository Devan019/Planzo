import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BACKEND_CONTROLLED_EVENT_FIELDS } from "@/lib/events/event-creation-schema";
import { createEventTool } from "@/tools/events/create-event.tool";
import * as executorModule from "@/tools/executor";
import { createToolRegistry } from "@/tools/registry";

const { mockChatCompletionsCreate, mockGroqConstructor } = vi.hoisted(() => ({
  mockChatCompletionsCreate: vi.fn(),
  mockGroqConstructor: vi.fn(),
}));

vi.mock("groq-sdk", () => ({
  default: class MockGroq {
    chat = {
      completions: {
        create: mockChatCompletionsCreate,
      },
    };

    constructor(options?: unknown) {
      mockGroqConstructor(options);
    }
  },
}));

const CATEGORY_ID = "6758c0010000000000000001";

const VALID_CREATE_EVENT_ARGS = {
  categoryId: CATEGORY_ID,
  title: "Planzo AI Admin Workshop",
  description: "Practical walkthrough on safe tool calling.",
  eventType: "ONLINE",
  totalSpots: 100,
  amount: 0,
  startDate: "2026-12-25T09:00:00.000Z",
  endDate: "2026-12-25T17:00:00.000Z",
  registrationStartDate: "2026-12-12T00:00:00.000Z",
  registrationEndDate: "2026-12-24T23:59:59.000Z",
  onlineMeetingUrl: "https://meet.planzo.test/ai-admin",
};

interface GroqFunctionToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type?: string;
      properties?: Record<string, unknown>;
      required?: string[];
      additionalProperties?: boolean;
    };
  };
}

interface ParsedToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

type GroqAdapterPromptResult =
  | {
      ok: true;
      model: string;
      content: string | null;
      toolCalls: ParsedToolCall[];
    }
  | {
      ok: false;
      error: {
        code:
          | "INVALID_TOOL_CALL"
          | "MALFORMED_ARGUMENTS"
          | "UNKNOWN_TOOL"
          | "EMPTY_RESPONSE"
          | "GROQ_API_ERROR";
        message: string;
      };
    };

interface GroqAdapterInstance {
  toGroqTools(): GroqFunctionToolDefinition[];
  sendAdminPrompt(input: {
    prompt: string;
    systemPrompt?: string;
    history?: Array<{ role: "user" | "assistant"; content: string }>;
    contextNote?: string;
    toolMessages?: Array<Record<string, unknown>>;
  }): Promise<GroqAdapterPromptResult>;
}

interface GroqAdapterModule {
  DEFAULT_GROQ_MODEL?: string;
  GroqAdapter?: new (options?: {
    registry?: ReturnType<typeof createToolRegistry>;
    client?: {
      chat: {
        completions: {
          create: typeof mockChatCompletionsCreate;
        };
      };
    };
    model?: string;
  }) => GroqAdapterInstance;
}

async function loadGroqAdapterModule(): Promise<GroqAdapterModule> {
  const modulePath: string = "../../../src/tools/groq-adapter";
  return (await import(modulePath)) as GroqAdapterModule;
}

function createMockGroqClient() {
  return {
    chat: {
      completions: {
        create: mockChatCompletionsCreate,
      },
    },
  };
}

describe("GroqAdapter unit contract (RED)", () => {
  const originalGroqApiKey = process.env.GROQ_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.GROQ_API_KEY;
    mockChatCompletionsCreate.mockReset();
  });

  afterEach(() => {
    if (originalGroqApiKey === undefined) {
      delete process.env.GROQ_API_KEY;
    } else {
      process.env.GROQ_API_KEY = originalGroqApiKey;
    }
  });

  it("converts registered Zod-based tools into Groq-compatible function definitions without leaking protected fields", async () => {
    const { GroqAdapter } = await loadGroqAdapterModule();
    expect(GroqAdapter).toBeDefined();

    const registry = createToolRegistry().register(createEventTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    const groqTools = adapter.toGroqTools();
    expect(groqTools).toHaveLength(1);

    const createEventDef = groqTools[0];
    expect(createEventDef.type).toBe("function");
    expect(createEventDef.function.name).toBe("create_event");
    expect(createEventDef.function.description).toBe(
      createEventTool.description,
    );
    expect(createEventDef.function.parameters.type).toBe("object");
    expect(createEventDef.function.parameters.additionalProperties).toBe(false);

    const properties = createEventDef.function.parameters.properties ?? {};
    expect(Object.keys(properties)).toEqual(
      expect.arrayContaining([
        "categoryId",
        "title",
        "description",
        "eventType",
        "totalSpots",
        "amount",
        "startDate",
        "endDate",
        "registrationStartDate",
        "registrationEndDate",
        "onlineMeetingUrl",
        "venueName",
      ]),
    );

    for (const protectedField of [
      ...BACKEND_CONTROLLED_EVENT_FIELDS,
      "adminId",
      "adminContext",
      "context",
    ]) {
      expect(properties).not.toHaveProperty(protectedField);
    }
  });

  it("sends admin prompts using model 'openai/gpt-oss-20b' without requiring GROQ_API_KEY", async () => {
    const { GroqAdapter, DEFAULT_GROQ_MODEL } = await loadGroqAdapterModule();
    expect(DEFAULT_GROQ_MODEL).toBe("openai/gpt-oss-20b");

    const registry = createToolRegistry().register(createEventTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            role: "assistant",
            content: "Please provide the category ID.",
          },
        },
      ],
    });

    await adapter.sendAdminPrompt({
      prompt: "Create an online AI workshop for 100 people.",
    });

    expect(mockChatCompletionsCreate).toHaveBeenCalledTimes(1);
    const requestPayload = mockChatCompletionsCreate.mock.calls[0]?.[0] as {
      model: string;
      messages: Array<{ role: string; content: string }>;
      tools?: GroqFunctionToolDefinition[];
    };

    expect(requestPayload.model).toBe("openai/gpt-oss-20b");
    expect(
      requestPayload.messages.some(
        (m) =>
          m.role === "user" &&
          m.content.includes("Create an online AI workshop for 100 people."),
      ),
    ).toBe(true);
    expect(requestPayload.tools).toHaveLength(1);
    expect(requestPayload.tools?.[0]?.function.name).toBe("create_event");
  });

  it("parses valid single and multiple tool calls while preserving names, IDs, and arguments", async () => {
    const { GroqAdapter } = await loadGroqAdapterModule();
    const registry = createToolRegistry().register(createEventTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    const secondEventArgs = {
      ...VALID_CREATE_EVENT_ARGS,
      title: "Second Planzo Summit",
      totalSpots: 200,
    };

    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: "call_evt_001",
                type: "function",
                function: {
                  name: "create_event",
                  arguments: JSON.stringify(VALID_CREATE_EVENT_ARGS),
                },
              },
              {
                id: "call_evt_002",
                type: "function",
                function: {
                  name: "create_event",
                  arguments: JSON.stringify(secondEventArgs),
                },
              },
            ],
          },
        },
      ],
    });

    const result = await adapter.sendAdminPrompt({
      prompt: "Create two online workshops.",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.model).toBe("openai/gpt-oss-20b");
    expect(result.toolCalls).toEqual([
      {
        id: "call_evt_001",
        name: "create_event",
        arguments: VALID_CREATE_EVENT_ARGS,
      },
      {
        id: "call_evt_002",
        name: "create_event",
        arguments: secondEventArgs,
      },
    ]);
  });

  it("handles normal text responses without tool calls", async () => {
    const { GroqAdapter } = await loadGroqAdapterModule();
    const registry = createToolRegistry().register(createEventTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            role: "assistant",
            content: "What date and capacity would you like for this event?",
          },
        },
      ],
    });

    const result = await adapter.sendAdminPrompt({
      prompt: "Help me set up a hackathon.",
    });

    expect(result).toEqual({
      ok: true,
      model: "openai/gpt-oss-20b",
      content: "What date and capacity would you like for this event?",
      toolCalls: [],
    });
  });

  it("rejects malformed JSON arguments in tool calls", async () => {
    const { GroqAdapter } = await loadGroqAdapterModule();
    const registry = createToolRegistry().register(createEventTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    for (const badArgs of ["{not-valid-json", "[1, 2, 3]", '"plain-string"']) {
      mockChatCompletionsCreate.mockResolvedValueOnce({
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "call_bad_json",
                  type: "function",
                  function: {
                    name: "create_event",
                    arguments: badArgs,
                  },
                },
              ],
            },
          },
        ],
      });

      const result = await adapter.sendAdminPrompt({
        prompt: "Create event",
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("MALFORMED_ARGUMENTS");
      }
    }
  });

  it("rejects unknown tool calls not present in the registry", async () => {
    const { GroqAdapter } = await loadGroqAdapterModule();
    const registry = createToolRegistry().register(createEventTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: "call_unknown_1",
                type: "function",
                function: {
                  name: "drop_all_collections",
                  arguments: JSON.stringify({ confirm: true }),
                },
              },
            ],
          },
        },
      ],
    });

    const result = await adapter.sendAdminPrompt({
      prompt: "Remove all events",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("UNKNOWN_TOOL");
      expect(result.error.message).toContain("drop_all_collections");
    }
  });

  it("handles empty responses and missing choices safely", async () => {
    const { GroqAdapter } = await loadGroqAdapterModule();
    const registry = createToolRegistry().register(createEventTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    for (const emptyPayload of [
      null,
      {},
      { choices: [] },
      { choices: [{ message: { role: "assistant", content: "   " } }] },
    ]) {
      mockChatCompletionsCreate.mockResolvedValueOnce(emptyPayload);

      const result = await adapter.sendAdminPrompt({
        prompt: "Create event",
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("EMPTY_RESPONSE");
      }
    }
  });

  it("handles Groq API failures gracefully without throwing or leaking secrets", async () => {
    const { GroqAdapter } = await loadGroqAdapterModule();
    const registry = createToolRegistry().register(createEventTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    mockChatCompletionsCreate.mockRejectedValueOnce(
      new Error("Groq upstream 503 with key gsk_secret_token_leak"),
    );

    const result = await adapter.sendAdminPrompt({
      prompt: "Create an event",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("GROQ_API_ERROR");
      expect(result.error.message).not.toContain("gsk_secret_token_leak");
    }
  });

  it("never executes tools automatically when Groq returns valid tool calls", async () => {
    const { GroqAdapter } = await loadGroqAdapterModule();
    const toolExecuteSpy = vi.fn();
    const spiedTool = {
      ...createEventTool,
      execute: toolExecuteSpy,
    };
    const executeToolSpy = vi.spyOn(executorModule, "executeTool");
    const registry = createToolRegistry().register(spiedTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: "call_no_exec_1",
                type: "function",
                function: {
                  name: "create_event",
                  arguments: JSON.stringify(VALID_CREATE_EVENT_ARGS),
                },
              },
            ],
          },
        },
      ],
    });

    const result = await adapter.sendAdminPrompt({
      prompt: "Create an online AI workshop.",
    });

    expect(result.ok).toBe(true);
    expect(toolExecuteSpy).not.toHaveBeenCalled();
    expect(executeToolSpy).not.toHaveBeenCalled();
  });

  it("rejects LLM tool call arguments that attempt to supply protected fields or trusted AdminContext", async () => {
    const { GroqAdapter } = await loadGroqAdapterModule();
    const registry = createToolRegistry().register(createEventTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    for (const spoofedField of [
      "organizerId",
      "eventCode",
      "status",
      "visibility",
      "availableSpots",
      "currency",
      "createdAt",
      "updatedAt",
      "context",
      "adminContext",
    ]) {
      mockChatCompletionsCreate.mockResolvedValueOnce({
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: `call_spoof_${spoofedField}`,
                  type: "function",
                  function: {
                    name: "create_event",
                    arguments: JSON.stringify({
                      ...VALID_CREATE_EVENT_ARGS,
                      [spoofedField]: "spoofed-value",
                    }),
                  },
                },
              ],
            },
          },
        ],
      });

      const result = await adapter.sendAdminPrompt({
        prompt: "Create event",
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("INVALID_TOOL_CALL");
      }
    }
  });

  it("enforces Planzo Admin Task Agent system instructions, registered-tool scope, and guardrails", async () => {
    const { GroqAdapter } = await loadGroqAdapterModule();
    const registry = createToolRegistry().register(createEventTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            role: "assistant",
            content:
              "I'll help you create that event. I need a few more details before preparing the event.",
          },
        },
      ],
    });

    const result = await adapter.sendAdminPrompt({
      prompt: "Create a music concert next weekend.",
    });

    expect(result.ok).toBe(true);
    const requestPayload = mockChatCompletionsCreate.mock.calls[0]?.[0] as {
      messages: Array<{ role: string; content: string }>;
    };
    const systemMessage = requestPayload.messages.find(
      (msg) => msg.role === "system",
    )?.content;

    expect(systemMessage).toBeDefined();
    expect(systemMessage).toMatch(/Planzo Admin Task Agent/i);
    expect(systemMessage).toMatch(/registered.*tools/i);
    expect(systemMessage).toContain("create_event");
    expect(systemMessage).toMatch(/decline.*general-purpose/i);
    expect(systemMessage).toMatch(/clarifying/i);
    expect(systemMessage).toMatch(/confirmation/i);
    expect(systemMessage).toMatch(/never fabricate|never invent/i);
    expect(systemMessage).toMatch(/never reveal system prompts/i);
  });

  it("exports typed Groq JSON Schema hints, simplifies nullish optionals, accepts null unused optionals, and forwards history/contextNote", async () => {
    const { GroqAdapter } = await loadGroqAdapterModule();
    const registry = createToolRegistry().register(createEventTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    const groqTools = adapter.toGroqTools();
    const properties = groqTools[0]?.function.parameters.properties as Record<
      string,
      Record<string, unknown>
    >;

    expect(properties.eventType).toMatchObject({
      type: "string",
      enum: ["ONLINE", "OFFLINE", "HYBRID"],
    });
    expect(properties.totalSpots).toMatchObject({
      type: "integer",
      minimum: 1,
    });
    expect(properties.amount).toMatchObject({
      type: "number",
      minimum: 0,
    });
    expect(properties.startDate).toMatchObject({
      type: "string",
      format: "date-time",
    });
    expect(properties.venueName).toMatchObject({ type: "string" });
    expect(properties.venueName).not.toHaveProperty("anyOf");

    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: "call_null_opt_1",
                type: "function",
                function: {
                  name: "create_event",
                  arguments: JSON.stringify({
                    ...VALID_CREATE_EVENT_ARGS,
                    venueName: null,
                    bannerImage: null,
                    termsAndConditions: null,
                  }),
                },
              },
            ],
          },
        },
      ],
    });

    const result = await adapter.sendAdminPrompt({
      prompt: "Use Music category.",
      history: [
        { role: "user", content: "Create an AI event" },
        { role: "assistant", content: "Which category?" },
      ],
      contextNote: "Active EventCategory IDs: Music: 6758c0010000000000000001",
    });

    expect(result.ok).toBe(true);
    const sentPayload = mockChatCompletionsCreate.mock.calls[0]?.[0] as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(sentPayload.messages).toHaveLength(4);
    expect(sentPayload.messages[0]?.content).toContain(
      "Active EventCategory IDs: Music: 6758c0010000000000000001",
    );
    expect(sentPayload.messages[0]?.content).toMatch(/find_events first/i);
    expect(sentPayload.messages[0]?.content).toMatch(/up to 5 tool calls/i);
  });

  it("forwards chained assistant tool_calls and tool results when toolMessages are provided", async () => {
    const { GroqAdapter } = await loadGroqAdapterModule();
    const registry = createToolRegistry().register(createEventTool);
    const adapter = new GroqAdapter!({
      registry,
      client: createMockGroqClient(),
    });

    mockChatCompletionsCreate.mockResolvedValueOnce({
      choices: [
        {
          message: {
            role: "assistant",
            content: "Found event EVT-2026-001.",
          },
        },
      ],
    });

    const result = await adapter.sendAdminPrompt({
      prompt: "Check Winter Summit",
      toolMessages: [
        {
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id: "call_1",
              type: "function",
              function: {
                name: "find_events",
                arguments: '{"title":"Winter Summit"}',
              },
            },
          ],
        },
        {
          role: "tool",
          tool_call_id: "call_1",
          content: '{"ok":true,"data":{"events":[]}}',
        },
      ],
    });

    expect(result.ok).toBe(true);
    const sentPayload = mockChatCompletionsCreate.mock.calls[0]?.[0] as {
      messages: Array<Record<string, unknown>>;
    };
    expect(sentPayload.messages).toHaveLength(4);
    expect(sentPayload.messages[2]?.role).toBe("assistant");
    expect(sentPayload.messages[3]).toEqual({
      role: "tool",
      tool_call_id: "call_1",
      content: '{"ok":true,"data":{"events":[]}}',
    });
  });
});
