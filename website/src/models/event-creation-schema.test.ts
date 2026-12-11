import { Error as MongooseError, Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";
import {
  Event,
  EVENT_STATUSES,
  EVENT_TYPES,
  EVENT_VISIBILITIES,
} from "@/models/event";

function buildBaseEventDoc(overrides: Record<string, unknown> = {}) {
  return {
    organizerId: new Types.ObjectId(),
    categoryId: new Types.ObjectId(),
    title: "Planzo AI Summit 2026",
    description: "Annual summit on AI systems and event engineering.",
    eventCode: "EVT-2026-AISUM1",
    eventType: "ONLINE",
    totalSpots: 100,
    availableSpots: 100,
    amount: 499,
    startDate: new Date("2026-12-25T09:00:00.000Z"),
    endDate: new Date("2026-12-25T17:00:00.000Z"),
    registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
    registrationEndDate: new Date("2026-12-24T23:59:59.000Z"),
    onlineMeetingUrl: "https://meet.planzo.test/ai-summit",
    ...overrides,
  };
}

describe("Event creation schema contract (unit)", () => {
  describe("enum constants and default values", () => {
    it("supports only ONLINE, OFFLINE, and HYBRID event types", () => {
      expect(EVENT_TYPES).toEqual(["ONLINE", "OFFLINE", "HYBRID"]);
      expect(EVENT_STATUSES).toContain("DRAFT");
      expect(EVENT_VISIBILITIES).toContain("PUBLIC");
    });

    it("initializes backend defaults: status=DRAFT, visibility=PUBLIC, currency=DEFAULT_CURRENCY, and Mongoose timestamps", async () => {
      const doc = new Event(buildBaseEventDoc());

      expect(doc.status).toBe("DRAFT");
      expect(doc.visibility).toBe("PUBLIC");
      expect(doc.currency).toBe(DEFAULT_CURRENCY);
      expect(Event.schema.options.timestamps).toBe(true);
      expect(Event.schema.path("createdAt")).toBeDefined();
      expect(Event.schema.path("updatedAt")).toBeDefined();
      await expect(doc.validate()).resolves.toBeUndefined();
    });
  });

  describe("required and conditional event-type constraints", () => {
    it("requires all mandatory fields on the Event schema", async () => {
      const emptyDoc = new Event({});
      let caught: unknown;
      try {
        await emptyDoc.validate();
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(MongooseError.ValidationError);
      const errors = (caught as MongooseError.ValidationError).errors;
      for (const field of [
        "organizerId",
        "categoryId",
        "title",
        "description",
        "eventCode",
        "eventType",
        "totalSpots",
        "availableSpots",
        "amount",
        "startDate",
        "endDate",
        "registrationStartDate",
        "registrationEndDate",
      ]) {
        expect(errors[field]).toBeDefined();
      }
    });

    it("requires all physical venue fields for OFFLINE without requiring onlineMeetingUrl", async () => {
      const validOffline = new Event(
        buildBaseEventDoc({
          eventType: "OFFLINE",
          onlineMeetingUrl: undefined,
          venueName: "Indiranagar Auditorium",
          venueAddress: "100 Feet Road",
          city: "Bengaluru",
          state: "Karnataka",
          country: "India",
          postalCode: "560038",
        }),
      );
      await expect(validOffline.validate()).resolves.toBeUndefined();

      const invalidOffline = new Event(
        buildBaseEventDoc({
          eventType: "OFFLINE",
          onlineMeetingUrl: undefined,
        }),
      );
      await expect(invalidOffline.validate()).rejects.toBeInstanceOf(
        MongooseError.ValidationError,
      );
    });

    it("requires onlineMeetingUrl for ONLINE without requiring physical venue fields", async () => {
      const validOnline = new Event(
        buildBaseEventDoc({
          eventType: "ONLINE",
          onlineMeetingUrl: "https://meet.planzo.test/online",
        }),
      );
      await expect(validOnline.validate()).resolves.toBeUndefined();

      const invalidOnline = new Event(
        buildBaseEventDoc({
          eventType: "ONLINE",
          onlineMeetingUrl: undefined,
        }),
      );
      await expect(invalidOnline.validate()).rejects.toBeInstanceOf(
        MongooseError.ValidationError,
      );
    });

    it("requires both physical venue fields and onlineMeetingUrl for HYBRID events", async () => {
      const hybridMissingMeetingUrl = new Event(
        buildBaseEventDoc({
          eventType: "HYBRID",
          onlineMeetingUrl: undefined,
          venueName: "Planzo Center",
          venueAddress: "10 Residency Road",
          city: "Bengaluru",
          state: "Karnataka",
          country: "India",
          postalCode: "560025",
        }),
      );

      await expect(hybridMissingMeetingUrl.validate()).rejects.toBeInstanceOf(
        MongooseError.ValidationError,
      );
    });
  });

  describe("numeric, capacity, and date invariants", () => {
    it("enforces positive integer totalSpots, non-negative amount, and availableSpots <= totalSpots", async () => {
      const fractionalSpots = new Event(
        buildBaseEventDoc({ totalSpots: 10.5, availableSpots: 10 }),
      );
      await expect(fractionalSpots.validate()).rejects.toBeInstanceOf(
        MongooseError.ValidationError,
      );

      const exceedingAvailable = new Event(
        buildBaseEventDoc({ totalSpots: 10, availableSpots: 15 }),
      );
      await expect(exceedingAvailable.validate()).rejects.toBeInstanceOf(
        MongooseError.ValidationError,
      );

      const freeEvent = new Event(buildBaseEventDoc({ amount: 0 }));
      await expect(freeEvent.validate()).resolves.toBeUndefined();

      const negativeAmount = new Event(buildBaseEventDoc({ amount: -1 }));
      await expect(negativeAmount.validate()).rejects.toBeInstanceOf(
        MongooseError.ValidationError,
      );
    });

    it("rejects registration windows that extend past the event start or end dates", async () => {
      const regAfterEventEnd = new Event(
        buildBaseEventDoc({
          startDate: new Date("2026-12-20T09:00:00.000Z"),
          endDate: new Date("2026-12-20T17:00:00.000Z"),
          registrationStartDate: new Date("2026-12-22T00:00:00.000Z"),
          registrationEndDate: new Date("2026-12-24T00:00:00.000Z"),
        }),
      );

      await expect(regAfterEventEnd.validate()).rejects.toBeInstanceOf(
        MongooseError.ValidationError,
      );
    });
  });

  describe("optional fields", () => {
    it("allows omitting bannerImage, termsAndConditions, and cancellationPolicy and preserves them when supplied", async () => {
      const minimal = new Event(buildBaseEventDoc());
      await expect(minimal.validate()).resolves.toBeUndefined();
      expect(minimal.bannerImage).toBeUndefined();
      expect(minimal.termsAndConditions).toBeUndefined();
      expect(minimal.cancellationPolicy).toBeUndefined();

      const withOptionals = new Event(
        buildBaseEventDoc({
          bannerImage: "https://cdn.planzo.test/banners/summit.png",
          termsAndConditions: "No refunds within 24 hours.",
          cancellationPolicy: "Full refund up to 48 hours prior.",
        }),
      );
      await expect(withOptionals.validate()).resolves.toBeUndefined();
      expect(withOptionals.bannerImage).toBe(
        "https://cdn.planzo.test/banners/summit.png",
      );
      expect(withOptionals.termsAndConditions).toBe(
        "No refunds within 24 hours.",
      );
      expect(withOptionals.cancellationPolicy).toBe(
        "Full refund up to 48 hours prior.",
      );
    });
  });
});
