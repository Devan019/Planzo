import { Error as MongooseError, Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { Event, EVENT_STATUSES, EVENT_TYPES, EVENT_VISIBILITIES } from "@/models/event";

describe("Event Mongoose model", () => {
  it("defaults status to DRAFT, visibility to PUBLIC, currency to INR, and automatically generates _id", async () => {
    const organizerId = new Types.ObjectId();
    const categoryId = new Types.ObjectId();
    const doc = new Event({
      organizerId,
      categoryId,
      title: "Design Systems Workshop",
      description: "Hands-on workshop covering tokens and components.",
      eventCode: "design-2026",
      eventType: "ONLINE",
      totalSpots: 40,
      availableSpots: 40,
      amount: 0,
      startDate: new Date("2026-12-22T09:00:00.000Z"),
      endDate: new Date("2026-12-22T17:00:00.000Z"),
      registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
      registrationEndDate: new Date("2026-12-21T23:59:59.000Z"),
      onlineMeetingUrl: "https://meet.planzo.test/design-2026",
    });

    expect(doc._id).toBeInstanceOf(Types.ObjectId);
    expect(doc.status).toBe("DRAFT");
    expect(doc.visibility).toBe("PUBLIC");
    expect(doc.currency).toBe("INR");
    expect(doc.eventCode).toBe("DESIGN-2026");
    await expect(doc.validate()).resolves.toBeUndefined();
  });

  it("enforces schema constraints for required fields, enums, numeric bounds, dates, and conditional venue/online fields", async () => {
    const invalidDoc = new Event({
      totalSpots: 0,
      availableSpots: -1,
      amount: -5,
      status: "INVALID_STATUS",
      eventType: "INVALID_TYPE",
      visibility: "INVALID_VISIBILITY",
      currency: "USD",
      startDate: new Date("2026-12-22T18:00:00.000Z"),
      endDate: new Date("2026-12-22T09:00:00.000Z"),
      registrationStartDate: new Date("2026-12-20T18:00:00.000Z"),
      registrationEndDate: new Date("2026-12-19T09:00:00.000Z"),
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
    expect(validationError.errors.categoryId).toBeDefined();
    expect(validationError.errors.title).toBeDefined();
    expect(validationError.errors.description).toBeDefined();
    expect(validationError.errors.totalSpots).toBeDefined();
    expect(validationError.errors.availableSpots).toBeDefined();
    expect(validationError.errors.amount).toBeDefined();
    expect(validationError.errors.currency).toBeDefined();
    expect(validationError.errors.eventCode).toBeDefined();
    expect(validationError.errors.eventType).toBeDefined();
    expect(validationError.errors.status).toBeDefined();
    expect(validationError.errors.visibility).toBeDefined();
    expect(validationError.errors.endDate).toBeDefined();
    expect(validationError.errors.registrationEndDate).toBeDefined();
    expect(EVENT_STATUSES).toContain("DRAFT");
    expect(EVENT_TYPES).toContain("ONLINE");
    expect(EVENT_VISIBILITIES).toContain("PUBLIC");
  });

  it("requires venue fields for OFFLINE/HYBRID events and onlineMeetingUrl for ONLINE events", async () => {
    const offlineMissingVenue = new Event({
      organizerId: new Types.ObjectId(),
      categoryId: new Types.ObjectId(),
      title: "Offline Meetup",
      description: "In-person gathering.",
      eventCode: "OFF-2026",
      eventType: "OFFLINE",
      totalSpots: 50,
      availableSpots: 50,
      amount: 100,
      startDate: new Date("2026-12-22T09:00:00.000Z"),
      endDate: new Date("2026-12-22T17:00:00.000Z"),
      registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
      registrationEndDate: new Date("2026-12-21T23:59:59.000Z"),
    });

    await expect(offlineMissingVenue.validate()).rejects.toBeInstanceOf(
      MongooseError.ValidationError,
    );

    const onlineMissingUrl = new Event({
      organizerId: new Types.ObjectId(),
      categoryId: new Types.ObjectId(),
      title: "Online Webinar",
      description: "Live stream.",
      eventCode: "ONL-2026",
      eventType: "ONLINE",
      totalSpots: 50,
      availableSpots: 20,
      amount: 0,
      startDate: new Date("2026-12-22T09:00:00.000Z"),
      endDate: new Date("2026-12-22T17:00:00.000Z"),
      registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
      registrationEndDate: new Date("2026-12-21T23:59:59.000Z"),
    });

    await expect(onlineMissingUrl.validate()).rejects.toBeInstanceOf(
      MongooseError.ValidationError,
    );
  });
});
