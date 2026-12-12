"use client";

import {
  type Dispatch,
  type FormEvent,
  type KeyboardEvent,
  type SetStateAction,
  useRef,
  useState,
} from "react";
import { dispatchAdminDataChangedEvent } from "@/lib/admin/ai-events";

interface PreviewToolCallPayload {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  confirmationToken: string;
}

interface ConfirmedToolResult {
  id?: string;
  title?: string;
  eventCode?: string;
  status?: string;
  visibility?: string;
  totalSpots?: number;
  availableSpots?: number;
  amount?: number;
  currency?: string;
}

interface ProposedToolAction extends PreviewToolCallPayload {
  actionStatus: "pending" | "confirming" | "confirmed" | "cancelled";
  result?: ConfirmedToolResult;
  error?: string | null;
}

interface ExecutedLookupTool {
  id: string;
  name: string;
  ok: boolean;
  error?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string | null;
  actions: ProposedToolAction[];
  executedTools?: ExecutedLookupTool[];
}

export interface AdminAiChatSessionState {
  prompt: string;
  isSubmitting: boolean;
  chatError: string | null;
  messages: ChatMessage[];
}

export const INITIAL_ADMIN_AI_CHAT_STATE: AdminAiChatSessionState = {
  prompt: "",
  isSubmitting: false,
  chatError: null,
  messages: [],
};

export interface AdminAiAssistantProps {
  onActionExecuted?: () => void;
  variant?: "embedded" | "panel";
  sessionState?: AdminAiChatSessionState;
  onSessionStateChange?: Dispatch<SetStateAction<AdminAiChatSessionState>>;
}

export const ADMIN_SUGGESTED_ACTIONS: ReadonlyArray<{
  label: string;
  prompt: string;
}> = [
  {
    label: "Create a new event",
    prompt:
      "Create a new online event in Planzo for 100 attendees priced at 499 INR. Ask me for any missing schedule or category details.",
  },
  {
    label: "Update an existing event",
    prompt: "Update an existing Planzo event's schedule or details.",
  },
  {
    label: "Find/search events",
    prompt: "Find and search upcoming Planzo events.",
  },
  {
    label: "Cancel an event",
    prompt: "Cancel an existing Planzo event.",
  },
  {
    label: "View booking information",
    prompt: "View booking statistics and attendee details for an event.",
  },
  {
    label: "Manage event availability",
    prompt: "Manage spot capacity and availability for an event.",
  },
];

function formatArgumentValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

function findActionInMessages(
  messages: ChatMessage[],
  actionId: string,
): ProposedToolAction | undefined {
  for (const message of messages) {
    const match = message.actions.find((item) => item.id === actionId);
    if (match) return match;
  }
  return undefined;
}

function updateActionInMessages(
  messages: ChatMessage[],
  actionId: string,
  updater: (action: ProposedToolAction) => ProposedToolAction,
): ChatMessage[] {
  return messages.map((message) => {
    if (!message.actions.some((item) => item.id === actionId)) {
      return message;
    }
    return {
      ...message,
      actions: message.actions.map((item) =>
        item.id === actionId ? updater(item) : item,
      ),
    };
  });
}

export function AdminAiAssistant({
  onActionExecuted,
  variant = "embedded",
  sessionState,
  onSessionStateChange,
}: AdminAiAssistantProps) {
  const [internalChatState, setInternalChatState] =
    useState<AdminAiChatSessionState>(INITIAL_ADMIN_AI_CHAT_STATE);

  const chatState = sessionState ?? internalChatState;
  const setChatState = onSessionStateChange ?? setInternalChatState;
  const { prompt, isSubmitting, chatError, messages } = chatState;

  const setPrompt = (value: SetStateAction<string>) =>
    setChatState((prev) => ({
      ...prev,
      prompt: typeof value === "function" ? value(prev.prompt) : value,
    }));

  const setIsSubmitting = (value: SetStateAction<boolean>) =>
    setChatState((prev) => ({
      ...prev,
      isSubmitting:
        typeof value === "function" ? value(prev.isSubmitting) : value,
    }));

  const setChatError = (value: SetStateAction<string | null>) =>
    setChatState((prev) => ({
      ...prev,
      chatError: typeof value === "function" ? value(prev.chatError) : value,
    }));

  const setMessages = (value: SetStateAction<ChatMessage[]>) =>
    setChatState((prev) => ({
      ...prev,
      messages: typeof value === "function" ? value(prev.messages) : value,
    }));

  const messageCounterRef = useRef(0);
  const promptInputRef = useRef<HTMLTextAreaElement | null>(null);
  const inFlightConfirmIdsRef = useRef<Set<string>>(new Set());

  function nextMessageId(prefix: string): string {
    if (
      typeof crypto !== "undefined" &&
      typeof crypto.randomUUID === "function"
    ) {
      return `${prefix}-${crypto.randomUUID()}`;
    }

    messageCounterRef.current += 1;
    return `${prefix}-${Date.now()}-${messageCounterRef.current}`;
  }

  function handleSuggestionClick(suggestionPrompt: string) {
    setPrompt(suggestionPrompt);
    setChatError(null);
    promptInputRef.current?.focus();
  }

  function handleResetConversation() {
    setChatState((prev) => ({
      ...prev,
      messages: [],
      chatError: null,
      prompt: "",
    }));
    promptInputRef.current?.focus();
  }

  async function submitPromptMessage() {
    if (isSubmitting) return;

    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      setChatError("Please enter a message for the task agent.");
      return;
    }

    const historyPayload = messages
      .filter(
        (msg): msg is ChatMessage & { content: string } =>
          typeof msg.content === "string" && msg.content.trim().length > 0,
      )
      .slice(-10)
      .map((msg) => ({
        role: msg.role,
        content: msg.content,
      }));

    setIsSubmitting(true);
    setChatError(null);
    setPrompt("");
    setMessages((prev) => [
      ...prev,
      {
        id: nextMessageId("user"),
        role: "user",
        content: trimmedPrompt,
        actions: [],
      },
    ]);

    try {
      const response = await fetch("/api/admin/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: trimmedPrompt,
          ...(historyPayload.length > 0 ? { history: historyPayload } : {}),
        }),
      });

      const payload = (await response.json()) as {
        content?: string | null;
        toolCalls?: PreviewToolCallPayload[];
        executedTools?: ExecutedLookupTool[];
        error?: string;
        errors?: Record<string, string>;
      };

      if (!response.ok) {
        const fieldSummary = payload.errors
          ? Object.entries(payload.errors)
              .map(([field, msg]) => `${field}: ${msg}`)
              .join("; ")
          : "";
        const baseError =
          payload.error || "Unable to generate AI assistant response.";
        setChatError(fieldSummary ? `${baseError} (${fieldSummary})` : baseError);
        return;
      }

      const content =
        typeof payload.content === "string" && payload.content.trim().length > 0
          ? payload.content
          : null;
      const calls = Array.isArray(payload.toolCalls) ? payload.toolCalls : [];
      const executedTools = Array.isArray(payload.executedTools)
        ? payload.executedTools
        : [];

      setMessages((prev) => [
        ...prev,
        {
          id: nextMessageId("assistant"),
          role: "assistant",
          content,
          executedTools,
          actions: calls.map((call) => ({
            id: call.id,
            name: call.name,
            arguments: call.arguments,
            confirmationToken: call.confirmationToken,
            actionStatus: "pending",
            error: null,
          })),
        },
      ]);
    } catch {
      setChatError("Network error while contacting the AI assistant.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitPromptMessage();
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void submitPromptMessage();
    }
  }

  function handleCancelAction(actionId: string) {
    if (inFlightConfirmIdsRef.current.has(actionId)) {
      return;
    }

    setMessages((prev) =>
      updateActionInMessages(prev, actionId, (item) =>
        item.actionStatus === "pending"
          ? { ...item, actionStatus: "cancelled", error: null }
          : item,
      ),
    );
  }

  async function handleConfirmAction(actionId: string) {
    if (inFlightConfirmIdsRef.current.has(actionId)) {
      return;
    }

    const targetAction = findActionInMessages(messages, actionId);
    if (!targetAction || targetAction.actionStatus !== "pending") {
      return;
    }

    inFlightConfirmIdsRef.current.add(actionId);
    setMessages((prev) =>
      updateActionInMessages(prev, actionId, (item) => ({
        ...item,
        actionStatus: "confirming",
        error: null,
      })),
    );

    try {
      const response = await fetch("/api/admin/ai/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: targetAction.id,
          toolName: targetAction.name,
          arguments: targetAction.arguments,
          confirmationToken: targetAction.confirmationToken,
        }),
      });

      const payload = (await response.json()) as {
        result?: ConfirmedToolResult;
        error?: string;
        errors?: Record<string, string>;
      };

      if (!response.ok) {
        const firstFieldError = payload.errors
          ? Object.values(payload.errors)[0]
          : undefined;
        const errorMessage =
          firstFieldError ||
          payload.error ||
          "Unable to confirm this action right now.";

        setMessages((prev) =>
          updateActionInMessages(prev, actionId, (item) => ({
            ...item,
            actionStatus: "pending",
            error: errorMessage,
          })),
        );
        return;
      }

      setMessages((prev) =>
        updateActionInMessages(prev, actionId, (item) => ({
          ...item,
          actionStatus: "confirmed",
          result: payload.result,
          error: null,
        })),
      );
      dispatchAdminDataChangedEvent({
        toolName: targetAction.name,
        result: payload.result,
      });
      onActionExecuted?.();
    } catch {
      setMessages((prev) =>
        updateActionInMessages(prev, actionId, (item) => ({
          ...item,
          actionStatus: "pending",
          error: "Network error while executing the confirmed action.",
        })),
      );
    } finally {
      inFlightConfirmIdsRef.current.delete(actionId);
    }
  }

  const showIdleSuggestions =
    !isSubmitting && !chatError && messages.length === 0;

  const containerClassName =
    variant === "panel"
      ? "flex flex-col gap-4"
      : "flex flex-col gap-4 rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_3px_rgba(41,37,36,0.04)]";

  return (
    <section aria-label="Admin AI Assistant" className={containerClassName}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="rounded-full border border-border bg-surface-muted px-3 py-1 font-mono text-xs font-medium uppercase tracking-wider text-muted">
            AI Task Agent
          </span>
          <h2 className="mt-2.5 font-serif text-xl font-medium tracking-tight text-foreground">
            AI Operations Assistant
          </h2>
        </div>

        {messages.length > 0 && !isSubmitting ? (
          <button
            type="button"
            onClick={handleResetConversation}
            className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
          >
            New Chat
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3">
        {showIdleSuggestions ? (
          <div className="space-y-3">
            <div className="rounded-2xl rounded-bl-sm border border-border bg-surface-muted/70 px-4 py-3 text-sm text-foreground">
              Welcome to the Planzo Admin Task Agent. Tell me what Planzo
              administrative task you want to perform—for example creating,
              updating, searching, or cancelling events—and I will prepare a
              preview for your approval.
            </div>

            <div
              aria-label="Suggested admin tasks"
              className="flex flex-wrap gap-2"
            >
              {ADMIN_SUGGESTED_ACTIONS.map((suggestion) => (
                <button
                  key={suggestion.label}
                  type="button"
                  onClick={() => handleSuggestionClick(suggestion.prompt)}
                  className="rounded-xl border border-border bg-surface-muted/80 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary-soft/60 hover:text-primary"
                >
                  {suggestion.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {messages.map((message) => {
          if (message.role === "user") {
            return (
              <div
                key={message.id}
                className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-white shadow-xs"
              >
                <p className="whitespace-pre-wrap">{message.content}</p>
              </div>
            );
          }

          return (
            <div key={message.id} className="flex flex-col gap-3">
              {message.executedTools && message.executedTools.length > 0 ? (
                <p className="font-mono text-[11px] text-muted">
                  Looked up via{" "}
                  {message.executedTools.map((tool) => tool.name).join(" → ")}
                </p>
              ) : null}

              {message.content ? (
                <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-border bg-surface-muted/70 px-4 py-3 text-sm text-foreground">
                  <p className="whitespace-pre-wrap">{message.content}</p>
                </div>
              ) : null}

              {message.actions.map((action) => {
                const titleValue =
                  typeof action.arguments.title === "string"
                    ? action.arguments.title
                    : action.name;

                return (
                  <article
                    key={action.id}
                    className="rounded-2xl border border-border bg-surface-muted/50 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="rounded-full border border-primary/25 bg-primary-soft px-2.5 py-0.5 font-mono text-xs font-medium text-primary">
                          {action.name}
                        </span>
                        <h4 className="mt-2 font-serif text-base font-medium text-foreground">
                          {titleValue}
                        </h4>
                      </div>
                    </div>

                    <dl className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                      {Object.entries(action.arguments)
                        .filter(([key]) => key !== "title")
                        .map(([key, val]) => (
                          <div
                            key={key}
                            className="rounded-lg border border-border bg-surface px-3 py-2"
                          >
                            <dt className="font-mono text-[11px] text-muted">
                              {key}
                            </dt>
                            <dd className="mt-0.5 break-words font-medium text-foreground">
                              {formatArgumentValue(val)}
                            </dd>
                          </div>
                        ))}
                    </dl>

                    {action.error ? (
                      <div
                        role="alert"
                        className="mt-3 rounded-xl border border-rose-200 bg-danger-soft px-3.5 py-2.5 text-sm text-danger"
                      >
                        {action.error}
                      </div>
                    ) : null}

                    {action.actionStatus === "confirmed" ? (
                      <div
                        role="status"
                        className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900"
                      >
                        Confirmed and executed
                        {action.result?.eventCode ? (
                          <>
                            {" "}
                            (
                            <span className="font-mono">
                              {action.result.eventCode}
                            </span>
                            )
                          </>
                        ) : null}
                        {action.result?.status ? (
                          <>
                            {" "}
                            — Status:{" "}
                            <span className="font-mono font-semibold">
                              {action.result.status}
                            </span>
                          </>
                        ) : null}
                      </div>
                    ) : null}

                    {action.actionStatus === "cancelled" ? (
                      <p className="mt-3 text-xs font-medium text-muted">
                        Action cancelled — no changes were executed.
                      </p>
                    ) : null}

                    {action.actionStatus === "pending" ||
                    action.actionStatus === "confirming" ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={action.actionStatus === "confirming"}
                          onClick={() => void handleConfirmAction(action.id)}
                          className="rounded-xl bg-primary px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {action.actionStatus === "confirming"
                            ? "Confirming..."
                            : "Confirm"}
                        </button>
                        <button
                          type="button"
                          disabled={action.actionStatus === "confirming"}
                          onClick={() => handleCancelAction(action.id)}
                          className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          );
        })}

        {isSubmitting ? (
          <div
            role="status"
            aria-live="polite"
            className="max-w-[75%] rounded-2xl rounded-bl-sm border border-border bg-surface-muted px-4 py-2.5 text-sm text-muted"
          >
            Thinking...
          </div>
        ) : null}

        {chatError ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            {chatError}
          </div>
        ) : null}
      </div>

      <form
        onSubmit={handleFormSubmit}
        className="flex items-end gap-2 rounded-2xl border border-border bg-background p-2 focus-within:border-primary"
      >
        <label htmlFor="admin-ai-prompt" className="sr-only">
          Message assistant
        </label>
        <textarea
          ref={promptInputRef}
          id="admin-ai-prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handleTextareaKeyDown}
          
          disabled={isSubmitting}
          placeholder="Message Planzo Task Agent... (Enter to send, Shift+Enter for new line)"
          className="max-h-32 flex-1 resize-none bg-transparent px-2.5 py-2 text-sm text-foreground placeholder:text-muted focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Send message"
          disabled={isSubmitting}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
          >
            <path d="M22 2 11 13" />
            <path d="m22 2-7 20-4-9-9-4Z" />
          </svg>
        </button>
      </form>
    </section>
  );
}
