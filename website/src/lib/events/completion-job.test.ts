import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockConnectToDatabase, mockEventUpdateMany } = vi.hoisted(() => ({
  mockConnectToDatabase: vi.fn(),
  mockEventUpdateMany: vi.fn(),
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/event", () => ({
  Event: {
    updateMany: mockEventUpdateMany,
  },
}));

import {
  completeExpiredPublishedEvents,
  startEventCompletionScheduler,
  stopEventCompletionScheduler,
} from "@/lib/events/completion-job";

interface MockEventDoc {
  id: string;
  status: "DRAFT" | "PUBLISHED" | "CANCELLED" | "COMPLETED";
  endDate: Date;
}

describe("Automatic Event Completion job & scheduler", () => {
  let eventsStore: MockEventDoc[];

  beforeEach(() => {
    vi.clearAllMocks();
    stopEventCompletionScheduler();

    const now = Date.now();
    eventsStore = [
      {
        id: "evt_past_published",
        status: "PUBLISHED",
        endDate: new Date(now - 60_000),
      },
      {
        id: "evt_future_published",
        status: "PUBLISHED",
        endDate: new Date(now + 3_600_000),
      },
      {
        id: "evt_past_draft",
        status: "DRAFT",
        endDate: new Date(now - 60_000),
      },
      {
        id: "evt_past_cancelled",
        status: "CANCELLED",
        endDate: new Date(now - 60_000),
      },
      {
        id: "evt_past_completed",
        status: "COMPLETED",
        endDate: new Date(now - 120_000),
      },
    ];

    mockConnectToDatabase.mockResolvedValue({});
    mockEventUpdateMany.mockImplementation(
      async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
        const cutoff = (filter.endDate as { $lte?: Date } | undefined)?.$lte;
        const nextStatus = (update.$set as { status?: MockEventDoc["status"] } | undefined)
          ?.status;

        let matchedCount = 0;
        let modifiedCount = 0;
        for (const doc of eventsStore) {
          if (filter.status && doc.status !== filter.status) continue;
          if (cutoff && doc.endDate.getTime() > cutoff.getTime()) continue;
          matchedCount += 1;
          if (nextStatus && doc.status !== nextStatus) {
            doc.status = nextStatus;
            modifiedCount += 1;
          }
        }

        return { matchedCount, modifiedCount };
      },
    );
  });

  afterEach(() => {
    stopEventCompletionScheduler();
    vi.useRealTimers();
  });

  it("transitions only expired PUBLISHED events to COMPLETED while preserving DRAFT, CANCELLED, COMPLETED, and upcoming events", async () => {
    const now = new Date();
    const result = await completeExpiredPublishedEvents(now);

    expect(result.matchedCount).toBe(1);
    expect(result.completedCount).toBe(1);
    expect(eventsStore.find((e) => e.id === "evt_past_published")?.status).toBe(
      "COMPLETED",
    );
    expect(eventsStore.find((e) => e.id === "evt_future_published")?.status).toBe(
      "PUBLISHED",
    );
    expect(eventsStore.find((e) => e.id === "evt_past_draft")?.status).toBe(
      "DRAFT",
    );
    expect(eventsStore.find((e) => e.id === "evt_past_cancelled")?.status).toBe(
      "CANCELLED",
    );
    expect(eventsStore.find((e) => e.id === "evt_past_completed")?.status).toBe(
      "COMPLETED",
    );
  });

  it("is idempotent across repeated executions", async () => {
    const now = new Date();
    const first = await completeExpiredPublishedEvents(now);
    const second = await completeExpiredPublishedEvents(now);

    expect(first.completedCount).toBe(1);
    expect(second.matchedCount).toBe(0);
    expect(second.completedCount).toBe(0);
  });

  it("runs periodically as a singleton scheduler and prevents overlapping ticks", async () => {
    vi.useFakeTimers();

    let resolvePending!: () => void;
    mockEventUpdateMany.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending = () =>
            resolve({ matchedCount: 0, modifiedCount: 0 });
        }),
    );

    const startedFirst = startEventCompletionScheduler(10_000);
    const startedDuplicate = startEventCompletionScheduler(10_000);
    expect(startedFirst).toBe(true);
    expect(startedDuplicate).toBe(false);

    // First tick starts pending updateMany
    await vi.advanceTimersByTimeAsync(10_000);
    expect(mockEventUpdateMany).toHaveBeenCalledTimes(1);

    // Second tick while first is still in flight should skip overlap
    await vi.advanceTimersByTimeAsync(10_000);
    expect(mockEventUpdateMany).toHaveBeenCalledTimes(1);

    resolvePending();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(mockEventUpdateMany).toHaveBeenCalledTimes(2);
  });
});
