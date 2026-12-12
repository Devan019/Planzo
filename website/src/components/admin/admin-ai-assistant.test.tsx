import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";
import { PLANZO_ADMIN_DATA_CHANGED_EVENT } from "@/lib/admin/ai-events";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function loadAdminAiAssistant(): Promise<{
  AdminAiAssistant?: ComponentType;
}> {
  const componentPath: string = "./admin-ai-assistant";
  return (await import(componentPath)) as {
    AdminAiAssistant?: ComponentType;
  };
}

const SAMPLE_PREVIEW_ARGS = {
  categoryId: "6758c0010000000000000001",
  title: "Planzo AI Admin Summit",
  description: "Admin workshop on tool-calling workflows.",
  eventType: "ONLINE",
  totalSpots: 120,
  amount: 499,
  startDate: "2026-12-25T09:00:00.000Z",
  endDate: "2026-12-25T17:00:00.000Z",
  registrationStartDate: "2026-12-12T00:00:00.000Z",
  registrationEndDate: "2026-12-24T23:59:59.000Z",
  onlineMeetingUrl: "https://meet.planzo.test/ai-summit",
};

describe("AdminAiAssistant UI workflow (RED)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("submits admin prompts, displays loading state, and renders normal assistant text responses without calling confirm", async () => {
    const { AdminAiAssistant } = await loadAdminAiAssistant();
    expect(AdminAiAssistant).toBeDefined();
    const Assistant = AdminAiAssistant!;

    let resolveChat!: (res: Response) => void;
    vi.mocked(globalThis.fetch).mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveChat = resolve;
        }),
    );

    const user = userEvent.setup();
    render(<Assistant />);

    const promptInput = screen.getByRole("textbox", { name: /prompt|message|assistant/i });
    const submitButton = screen.getByRole("button", { name: /send|submit|ask/i });

    await user.type(promptInput, "Help me plan an online summit.");
    await user.click(submitButton);

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(submitButton).toBeDisabled();

    resolveChat(
      jsonResponse({
        content: "Please provide the event date and category ID.",
        toolCalls: [],
      }),
    );

    expect(
      await screen.findByText("Please provide the event date and category ID."),
    ).toBeInTheDocument();

    const fetchCalls = vi.mocked(globalThis.fetch).mock.calls;
    expect(fetchCalls).toHaveLength(1);
    expect(String(fetchCalls[0]?.[0])).toBe("/api/admin/ai/chat");
  });

  it("displays an accessible error alert when chat request fails and recovers for retry", async () => {
    const { AdminAiAssistant } = await loadAdminAiAssistant();
    expect(AdminAiAssistant).toBeDefined();
    const Assistant = AdminAiAssistant!;

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse({ error: "Unable to complete request with Groq service." }, 502),
    );

    const user = userEvent.setup();
    render(<Assistant />);

    await user.type(
      screen.getByRole("textbox", { name: /prompt|message|assistant/i }),
      "Create a developer conference.",
    );
    await user.click(screen.getByRole("button", { name: /send|submit|ask/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/groq|unable|error/i);
  });

  it("displays field-specific validation details when chat endpoint returns field errors", async () => {
    const { AdminAiAssistant } = await loadAdminAiAssistant();
    expect(AdminAiAssistant).toBeDefined();
    const Assistant = AdminAiAssistant!;

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse(
        {
          error: "Tool call 'create_event' arguments failed validation.",
          code: "INVALID_TOOL_CALL",
          errors: {
            categoryId: "Category ID must be a valid identifier.",
            totalSpots: "Total spots must be a whole number greater than 0.",
          },
        },
        400,
      ),
    );

    const user = userEvent.setup();
    render(<Assistant />);

    await user.type(
      screen.getByRole("textbox", { name: /prompt|message|assistant/i }),
      "Create event with invalid fields{Enter}",
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Category ID must be a valid identifier/i);
    expect(alert).toHaveTextContent(/Total spots must be a whole number/i);
  });

  it("renders tool previews without auto-executing, and supports confirm and cancel across multiple proposed actions", async () => {
    const { AdminAiAssistant } = await loadAdminAiAssistant();
    expect(AdminAiAssistant).toBeDefined();
    const Assistant = AdminAiAssistant!;

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(
        jsonResponse({
          content: "Review the two proposed events below before confirming.",
          toolCalls: [
            {
              id: "call_1",
              name: "create_event",
              arguments: SAMPLE_PREVIEW_ARGS,
              confirmationToken: "sig-token-1",
            },
            {
              id: "call_2",
              name: "create_event",
              arguments: {
                ...SAMPLE_PREVIEW_ARGS,
                title: "Planzo Community Mixer",
                amount: 0,
                totalSpots: 60,
              },
              confirmationToken: "sig-token-2",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          result: {
            id: "6758c0010000000000000777",
            title: "Planzo AI Admin Summit",
            eventCode: "EVT-2026-AI0001",
            status: "DRAFT",
            visibility: "PUBLIC",
            totalSpots: 120,
            availableSpots: 120,
            amount: 499,
            currency: DEFAULT_CURRENCY,
          },
        }),
      );

    const user = userEvent.setup();
    const dataChangedListener = vi.fn();
    window.addEventListener(
      PLANZO_ADMIN_DATA_CHANGED_EVENT,
      dataChangedListener,
    );
    render(<Assistant />);

    await user.type(
      screen.getByRole("textbox", { name: /prompt|message|assistant/i }),
      "Create two events.",
    );
    await user.click(screen.getByRole("button", { name: /send|submit|ask/i }));

    expect(await screen.findByText("Planzo AI Admin Summit")).toBeInTheDocument();
    expect(screen.getByText("Planzo Community Mixer")).toBeInTheDocument();

    // Must not execute before confirmation
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    const confirmButtons = screen.getAllByRole("button", { name: /confirm/i });
    const cancelButtons = screen.getAllByRole("button", { name: /cancel/i });
    expect(confirmButtons).toHaveLength(2);
    expect(cancelButtons).toHaveLength(2);

    // Cancel second action without calling /api/admin/ai/confirm
    await user.click(cancelButtons[1]);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(dataChangedListener).not.toHaveBeenCalled();
    expect(screen.getByText(/cancelled|dismissed/i)).toBeInTheDocument();

    // Confirm first action -> calls /api/admin/ai/confirm and notifies listeners
    await user.click(confirmButtons[0]);

    expect(await screen.findByText(/EVT-2026-AI0001/i)).toBeInTheDocument();
    expect(screen.getByText(/DRAFT/i)).toBeInTheDocument();
    expect(dataChangedListener).toHaveBeenCalledTimes(1);
    window.removeEventListener(
      PLANZO_ADMIN_DATA_CHANGED_EVENT,
      dataChangedListener,
    );

    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    expect(String(vi.mocked(globalThis.fetch).mock.calls[1]?.[0])).toBe(
      "/api/admin/ai/confirm",
    );
  });

  it("displays API/execution errors and prevents repeated confirmation during in-flight execution", async () => {
    const { AdminAiAssistant } = await loadAdminAiAssistant();
    expect(AdminAiAssistant).toBeDefined();
    const Assistant = AdminAiAssistant!;

    let resolveConfirm!: (res: Response) => void;

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(
        jsonResponse({
          content: null,
          toolCalls: [
            {
              id: "call_lock_1",
              name: "create_event",
              arguments: SAMPLE_PREVIEW_ARGS,
              confirmationToken: "sig-lock-1",
            },
          ],
        }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveConfirm = resolve;
          }),
      );

    const user = userEvent.setup();
    render(<Assistant />);

    await user.type(
      screen.getByRole("textbox", { name: /prompt|message|assistant/i }),
      "Create an AI summit.",
    );
    await user.click(screen.getByRole("button", { name: /send|submit|ask/i }));

    const confirmBtn = await screen.findByRole("button", { name: /confirm/i });

    // Trigger confirmation and immediately click again while still pending
    await user.click(confirmBtn);
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(confirmBtn).toBeDisabled();
    });
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);

    resolveConfirm(
      jsonResponse(
        { error: "Selected event category is inactive." },
        400,
      ),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/inactive/i);
  });

  it("displays welcome guidance and suggested admin tasks that populate the prompt without executing", async () => {
    const { AdminAiAssistant } = await loadAdminAiAssistant();
    expect(AdminAiAssistant).toBeDefined();
    const Assistant = AdminAiAssistant!;

    const user = userEvent.setup();
    render(<Assistant />);

    expect(
      screen.getByText(/Welcome to the Planzo Admin Task Agent/i),
    ).toBeInTheDocument();

    for (const label of [
      "Create a new event",
      "Update an existing event",
      "Find/search events",
      "Cancel an event",
      "View booking information",
      "Manage event availability",
    ]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }

    await user.click(
      screen.getByRole("button", { name: "Create a new event" }),
    );

    const promptInput = screen.getByRole("textbox", {
      name: /prompt|message|assistant/i,
    }) as HTMLTextAreaElement;
    expect(promptInput.value).toMatch(/Create a new online event/i);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("renders an icon-only send button without 'Send Prompt' text, submits on Enter, and preserves newlines on Shift+Enter", async () => {
    const { AdminAiAssistant } = await loadAdminAiAssistant();
    expect(AdminAiAssistant).toBeDefined();
    const Assistant = AdminAiAssistant!;

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse({
        content: "I'll help you create that event. I need a few more details.",
        toolCalls: [],
      }),
    );

    const user = userEvent.setup();
    render(<Assistant />);

    expect(screen.queryByText(/send prompt/i)).not.toBeInTheDocument();
    const sendBtn = screen.getByRole("button", { name: /send message/i });
    expect(sendBtn.textContent?.trim()).toBe("");
    expect(sendBtn.querySelector("svg")).not.toBeNull();

    const chatInput = screen.getByRole("textbox", {
      name: /message assistant/i,
    }) as HTMLTextAreaElement;

    // Shift+Enter inserts a newline without sending
    await user.type(chatInput, "Line one{Shift>}{Enter}{/Shift}Line two");
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(chatInput.value).toContain("\n");

    // Plain Enter submits the chat task immediately
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(
        "I'll help you create that event. I need a few more details.",
      ),
    ).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(globalThis.fetch).mock.calls[0]?.[0])).toBe(
      "/api/admin/ai/chat",
    );
    expect(chatInput.value).toBe("");
  });
});
