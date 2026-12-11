import { connectToDatabase } from "@/lib/db/mongoose";
import { Event } from "@/models/event";

const DEFAULT_COMPLETION_INTERVAL_MS = 60_000;
const MIN_COMPLETION_INTERVAL_MS = 5_000;

export interface CompleteEventsResult {
  checkedAt: string;
  matchedCount: number;
  completedCount: number;
}

interface CompletionSchedulerState {
  timer: ReturnType<typeof setInterval> | null;
  isRunning: boolean;
}

const globalForScheduler = globalThis as typeof globalThis & {
  __planzoCompletionScheduler?: CompletionSchedulerState;
};

function getSchedulerState(): CompletionSchedulerState {
  if (!globalForScheduler.__planzoCompletionScheduler) {
    globalForScheduler.__planzoCompletionScheduler = {
      timer: null,
      isRunning: false,
    };
  }
  return globalForScheduler.__planzoCompletionScheduler;
}

/**
 * Resolves the background polling interval (ms) from EVENT_COMPLETION_INTERVAL_MS.
 * Returns null if explicitly disabled ("0" or "disabled").
 */
export function resolveCompletionIntervalMs(): number | null {
  const raw = process.env.EVENT_COMPLETION_INTERVAL_MS?.trim().toLowerCase();
  if (raw === "0" || raw === "disabled" || raw === "false") {
    return null;
  }
  if (!raw) {
    return DEFAULT_COMPLETION_INTERVAL_MS;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_COMPLETION_INTERVAL_MS;
  }
  return Math.max(MIN_COMPLETION_INTERVAL_MS, Math.floor(parsed));
}

/**
 * Idempotently marks all PUBLISHED events whose endDate <= now as COMPLETED.
 * Leaves DRAFT, CANCELLED, and already COMPLETED events untouched.
 */
export async function completeExpiredPublishedEvents(
  now: Date = new Date(),
): Promise<CompleteEventsResult> {
  await connectToDatabase();

  const updateResult = await Event.updateMany(
    {
      status: "PUBLISHED",
      endDate: { $lte: now },
    },
    {
      $set: { status: "COMPLETED" },
    },
  );

  const matchedCount =
    typeof updateResult.matchedCount === "number"
      ? updateResult.matchedCount
      : 0;
  const completedCount =
    typeof updateResult.modifiedCount === "number"
      ? updateResult.modifiedCount
      : 0;

  return {
    checkedAt: now.toISOString(),
    matchedCount,
    completedCount,
  };
}

async function runScheduledTick(): Promise<void> {
  const state = getSchedulerState();
  if (state.isRunning) {
    return;
  }

  state.isRunning = true;
  try {
    await completeExpiredPublishedEvents(new Date());
  } catch (error: unknown) {
    console.error("[EventCompletionScheduler] Scheduled check failed:", error);
  } finally {
    state.isRunning = false;
  }
}

/**
 * Starts the singleton background interval that periodically marks expired PUBLISHED events
 * as COMPLETED. Safe under HMR reloads; prevents overlapping ticks.
 */
export function startEventCompletionScheduler(
  explicitIntervalMs?: number,
): boolean {
  const state = getSchedulerState();
  if (state.timer !== null) {
    return false;
  }

  const intervalMs =
    explicitIntervalMs !== undefined
      ? explicitIntervalMs
      : resolveCompletionIntervalMs();

  if (intervalMs === null || intervalMs <= 0) {
    return false;
  }

  const timer = setInterval(() => {
    void runScheduledTick();
  }, intervalMs);

  if (typeof timer === "object" && timer !== null && "unref" in timer) {
    (timer as { unref: () => void }).unref();
  }

  state.timer = timer;
  return true;
}

/**
 * Stops the background completion scheduler interval (primarily for tests/shutdown).
 */
export function stopEventCompletionScheduler(): void {
  const state = getSchedulerState();
  if (state.timer !== null) {
    clearInterval(state.timer);
    state.timer = null;
  }
  state.isRunning = false;
}
