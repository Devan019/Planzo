import crypto from "node:crypto";

export interface PendingAiAction {
  confirmationId: string;
  callId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  argumentsDigest: string;
  adminId: string;
  expiresAt: number;
  status: "PENDING" | "EXECUTING" | "EXECUTED";
}

interface ConfirmationTokenPayload {
  confirmationId: string;
  callId: string;
  toolName: string;
  argumentsDigest: string;
  adminId: string;
  expiresAt: number;
}

export type ClaimPendingActionResult =
  | {
      ok: true;
      action: PendingAiAction;
      finalize: () => void;
    }
  | {
      ok: false;
      status: 400 | 403 | 409;
      error: string;
    };

const DEFAULT_CONFIRMATION_TTL_MS = 15 * 60 * 1000;

interface GlobalAiState {
  __planzoPendingAiActions?: Map<string, PendingAiAction>;
  __planzoAiEphemeralSecret?: Buffer;
}

const globalAiState = globalThis as unknown as GlobalAiState;

function getPendingActionStore(): Map<string, PendingAiAction> {
  if (!globalAiState.__planzoPendingAiActions) {
    globalAiState.__planzoPendingAiActions = new Map<string, PendingAiAction>();
  }
  return globalAiState.__planzoPendingAiActions;
}

function getConfirmationSecret(): Buffer | string {
  const configured =
    process.env.AI_CONFIRMATION_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim();

  if (configured && configured.length >= 16) {
    return configured;
  }

  if (!globalAiState.__planzoAiEphemeralSecret) {
    globalAiState.__planzoAiEphemeralSecret = crypto.randomBytes(32);
  }
  return globalAiState.__planzoAiEphemeralSecret;
}

function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort();
  const entries: string[] = [];
  for (const key of sortedKeys) {
    if (record[key] === undefined) continue;
    entries.push(`${JSON.stringify(key)}:${canonicalizeJson(record[key])}`);
  }
  return `{${entries.join(",")}}`;
}

function computeArgumentsDigest(args: Record<string, unknown>): string {
  return crypto
    .createHash("sha256")
    .update(canonicalizeJson(args))
    .digest("hex");
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac("sha256", getConfirmationSecret())
    .update(payloadB64)
    .digest("base64url");
}

function pruneExpiredActions(now: number): void {
  const store = getPendingActionStore();
  for (const [id, entry] of store.entries()) {
    if (now > entry.expiresAt) {
      store.delete(id);
    }
  }
}

/**
 * Registers a tool-call preview server-side and returns a signed confirmation token
 * bound to the call ID, tool name, canonical argument digest, and authenticated admin.
 */
export function createPendingAiAction(params: {
  callId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  adminId: string;
  ttlMs?: number;
}): { confirmationId: string; confirmationToken: string; expiresAt: number } {
  const now = Date.now();
  pruneExpiredActions(now);

  const confirmationId = crypto.randomUUID();
  const clonedArgs = JSON.parse(
    JSON.stringify(params.arguments),
  ) as Record<string, unknown>;
  const argumentsDigest = computeArgumentsDigest(clonedArgs);
  const expiresAt = now + (params.ttlMs ?? DEFAULT_CONFIRMATION_TTL_MS);

  const store = getPendingActionStore();
  store.set(confirmationId, {
    confirmationId,
    callId: params.callId,
    toolName: params.toolName,
    arguments: clonedArgs,
    argumentsDigest,
    adminId: params.adminId,
    expiresAt,
    status: "PENDING",
  });

  const payload: ConfirmationTokenPayload = {
    confirmationId,
    callId: params.callId,
    toolName: params.toolName,
    argumentsDigest,
    adminId: params.adminId,
    expiresAt,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const signature = signPayload(payloadB64);

  return {
    confirmationId,
    confirmationToken: `${payloadB64}.${signature}`,
    expiresAt,
  };
}

/**
 * Verifies confirmation token integrity, admin ownership, original call/arguments binding,
 * and single-use replay protection, atomically locking the action for execution.
 */
export function claimPendingAiAction(params: {
  callId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  confirmationToken: string;
  adminId: string;
}): ClaimPendingActionResult {
  const parts = params.confirmationToken.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return {
      ok: false,
      status: 403,
      error: "Invalid confirmation token.",
    };
  }

  const [payloadB64, providedSig] = parts;
  const expectedSig = signPayload(payloadB64);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return {
      ok: false,
      status: 403,
      error: "Invalid confirmation signature.",
    };
  }

  let payload: ConfirmationTokenPayload;
  try {
    payload = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8"),
    ) as ConfirmationTokenPayload;
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Malformed confirmation token payload.",
    };
  }

  const now = Date.now();
  if (typeof payload.expiresAt !== "number" || now > payload.expiresAt) {
    return {
      ok: false,
      status: 400,
      error: "Confirmation token has expired. Please regenerate the preview.",
    };
  }

  if (payload.adminId !== params.adminId) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: Confirmation belongs to a different administrator.",
    };
  }

  const store = getPendingActionStore();
  const pendingAction = store.get(payload.confirmationId);
  if (!pendingAction) {
    return {
      ok: false,
      status: 403,
      error: "Pending action not found or expired.",
    };
  }

  if (pendingAction.adminId !== params.adminId) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: Pending action belongs to a different administrator.",
    };
  }

  if (
    pendingAction.callId !== params.callId ||
    payload.callId !== params.callId
  ) {
    return {
      ok: false,
      status: 400,
      error: "Confirmation does not match the original action identifier.",
    };
  }

  if (
    pendingAction.toolName !== params.toolName ||
    payload.toolName !== params.toolName
  ) {
    return {
      ok: false,
      status: 400,
      error: "Confirmed tool name does not match the previewed tool.",
    };
  }

  const incomingDigest = computeArgumentsDigest(params.arguments);
  if (
    incomingDigest !== pendingAction.argumentsDigest ||
    incomingDigest !== payload.argumentsDigest
  ) {
    return {
      ok: false,
      status: 400,
      error:
        "Confirmed arguments were modified and do not match the original preview.",
    };
  }

  if (pendingAction.status !== "PENDING") {
    return {
      ok: false,
      status: 409,
      error: "This action has already been executed or is currently in progress.",
    };
  }

  pendingAction.status = "EXECUTING";

  return {
    ok: true,
    action: pendingAction,
    finalize: () => {
      pendingAction.status = "EXECUTED";
    },
  };
}
