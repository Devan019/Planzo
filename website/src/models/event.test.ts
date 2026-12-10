import { Error as MongooseError, Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { Event, EVENT_STATUSES } from "@/models/event";

describe("Event Mongoose model", () => {
  it("defaults status to DRAFT and automatically generates _id", async () => {
    const organizerId = new Types.ObjectId();
    const doc = new Event({
      organizerId,
      title: "Design Systems Workshop",
      description: "Hands-on workshop covering tokens and components.",
      totalSpots: 40,
      availableSpots: 40,
      amount: 0,
      eventCode: "design-2026",
      startDate: new Date("2026-12-22T09:00:00.000Z"),
      endDate: new Date("2026-12-22T17:00:00.000Z"),
    });

    expect(doc._id).toBeInstanceOf(Types.ObjectId);
    expect(doc.status).toBe("DRAFT");
    expect(doc.eventCode).toBe("DESIGN-2026");
    await expect(doc.validate()).resolves.toBeUndefined();
  });

  it("enforces schema constraints for required fields, status enum, and numeric bounds", async () => {
    const invalidDoc = new Event({
      totalSpots: 0,
      availableSpots: -1,
      amount: -5,
      status: "INVALID_STATUS",
    });

    let caughtError: unknown;
    try {
      await invalidDoc.validate();
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(MongooseError.ValidationError);
    const validationError = caughtError as MongooseError.ValidationError;
    expect(validationError.errors.organizerId).toBeDefined();
    expect(validationError.errors.title).toBeDefined();
    expect(validationError.errors.description).toBeDefined();
    expect(validationError.errors.totalSpots).toBeDefined();
    expect(validationError.errors.availableSpots).toBeDefined();
    expect(validationError.errors.amount).toBeDefined();
    expect(validationError.errors.eventCode).toBeDefined();
    expect(validationError.errors.status).toBeDefined();
    expect(validationError.errors.startDate).toBeDefined();
    expect(validationError.errors.endDate).toBeDefined();
    expect(EVENT_STATUSES).toContain("DRAFT");
  });
});
