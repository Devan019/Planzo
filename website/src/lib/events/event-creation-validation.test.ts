import { describe, expect, it } from "vitest";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";
import { validateCreateEventInput } from "@/lib/events/validation";

const CATEGORY_ID = "6758c0010000000000000001";

const VALID_ONLINE_ADMIN_INPUT = {
  categoryId: CATEGORY_ID,
  title: "Planzo AI Engineering Live",
  description: "Interactive architecture walkthrough for AI tool calling.",
  eventType: "ONLINE",
  totalSpots: 100,
  amount: 299,
  startDate: "2026-12-25T09:00:00.000Z",
  endDate: "2026-12-25T17:00:00.000Z",
  registrationStartDate: "2026-12-12T00:00:00.000Z",
  registrationEndDate: "2026-12-24T23:59:59.000Z",
  onlineMeetingUrl: "https://meet.planzo.test/ai-live",
};

const VALID_OFFLINE_ADMIN_INPUT = {
  categoryId: CATEGORY_ID,
  title: "Planzo Builders Meetup",
  description: "In-person networking and lightning talks.",
  eventType: "OFFLINE",
  totalSpots: 80,
  amount: 499,
  startDate: "2026-12-25T09:00:00.000Z",
  endDate: "2026-12-25T17:00:00.000Z",
  registrationStartDate: "2026-12-12T00:00:00.000Z",
  registrationEndDate: "2026-12-24T23:59:59.000Z",
  venueName: "Planzo Studio",
  venueAddress: "42 Church Street",
  city: "Bengaluru",
  state: "Karnataka",
  country: "India",
  postalCode: "560001",
};

const VALID_HYBRID_ADMIN_INPUT = {
  ...VALID_OFFLINE_ADMIN_INPUT,
  eventType: "HYBRID",
  onlineMeetingUrl: "https://meet.planzo.test/hybrid-stream",
};

describe("Event creation validation contract (unit)", () => {
  describe("A. Required admin fields", () => {
    it("accepts a valid payload containing only required admin inputs without backend-derived eventCode", () => {
      const result = validateCreateEventInput(VALID_ONLINE_ADMIN_INPUT);

      expect(result.success).toBe(true);
    });

    it.each([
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
    ] as const)("rejects payload when required field '%s' is missing", (field) => {
      const payload = { ...VALID_ONLINE_ADMIN_INPUT } as Record<string, unknown>;
      delete payload[field];

      const result = validateCreateEventInput(payload);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors[field]).toBeDefined();
      }
    });
  });

  describe("B. Event type and conditional field rules", () => {
    it("accepts only ONLINE, OFFLINE, and HYBRID event types", () => {
      for (const invalidType of ["IN_PERSON", "VIRTUAL", "METAVERSE", ""]) {
        const result = validateCreateEventInput({
          ...VALID_ONLINE_ADMIN_INPUT,
          eventType: invalidType,
        });
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.errors.eventType).toBeDefined();
        }
      }
    });

    it("requires all physical venue fields for OFFLINE and does not require onlineMeetingUrl", () => {
      expect(validateCreateEventInput(VALID_OFFLINE_ADMIN_INPUT).success).toBe(
        true,
      );

      for (const venueField of [
        "venueName",
        "venueAddress",
        "city",
        "state",
        "country",
        "postalCode",
      ] as const) {
        const incomplete = { ...VALID_OFFLINE_ADMIN_INPUT } as Record<
          string,
          unknown
        >;
        delete incomplete[venueField];

        const result = validateCreateEventInput(incomplete);
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.errors[venueField]).toBeDefined();
        }
      }
    });

    it("requires onlineMeetingUrl for ONLINE and does not require physical venue fields", () => {
      expect(validateCreateEventInput(VALID_ONLINE_ADMIN_INPUT).success).toBe(
        true,
      );

      const missingUrl = { ...VALID_ONLINE_ADMIN_INPUT } as Record<
        string,
        unknown
      >;
      delete missingUrl.onlineMeetingUrl;

      const result = validateCreateEventInput(missingUrl);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors.onlineMeetingUrl).toBeDefined();
      }
    });

    it("requires both all physical venue fields and onlineMeetingUrl for HYBRID", () => {
      expect(validateCreateEventInput(VALID_HYBRID_ADMIN_INPUT).success).toBe(
        true,
      );

      const hybridMissingUrl = { ...VALID_HYBRID_ADMIN_INPUT } as Record<
        string,
        unknown
      >;
      delete hybridMissingUrl.onlineMeetingUrl;

      const missingUrlRes = validateCreateEventInput(hybridMissingUrl);
      expect(missingUrlRes.success).toBe(false);
      if (!missingUrlRes.success) {
        expect(missingUrlRes.errors.onlineMeetingUrl).toBeDefined();
      }

      const hybridMissingCity = { ...VALID_HYBRID_ADMIN_INPUT } as Record<
        string,
        unknown
      >;
      delete hybridMissingCity.city;

      const missingCityRes = validateCreateEventInput(hybridMissingCity);
      expect(missingCityRes.success).toBe(false);
      if (!missingCityRes.success) {
        expect(missingCityRes.errors.city).toBeDefined();
      }
    });
  });

  describe("C. Backend-derived fields cannot be overridden by admin/LLM inputs", () => {
    it("prevents client/LLM-provided values from overriding organizerId, eventCode, status, visibility, currency, createdAt, or updatedAt", () => {
      const result = validateCreateEventInput({
        ...VALID_ONLINE_ADMIN_INPUT,
        organizerId: "spoofed-organizer-id",
        eventCode: "LLM-SPOOFED-CODE",
        status: "PUBLISHED",
        visibility: "PRIVATE",
        currency: "USD",
        createdAt: "2020-01-01T00:00:00.000Z",
        updatedAt: "2020-01-01T00:00:00.000Z",
      });

      expect(result.success).toBe(true);
      if (!result.success) return;

      expect(result.data).not.toHaveProperty("organizerId");
      expect(result.data).not.toHaveProperty("status");
      expect(result.data).not.toHaveProperty("createdAt");
      expect(result.data).not.toHaveProperty("updatedAt");
      expect(result.data.visibility).toBe("PUBLIC");
      expect(result.data.currency).toBe(DEFAULT_CURRENCY);
      expect(result.data.eventCode).not.toBe("LLM-SPOOFED-CODE");
    });
  });

  describe("D. Optional fields", () => {
    it("succeeds without bannerImage, termsAndConditions, and cancellationPolicy and preserves them when supplied", () => {
      const withoutOptionals = validateCreateEventInput(VALID_ONLINE_ADMIN_INPUT);
      expect(withoutOptionals.success).toBe(true);
      if (withoutOptionals.success) {
        expect(withoutOptionals.data.bannerImage).toBeUndefined();
        expect(withoutOptionals.data.termsAndConditions).toBeUndefined();
        expect(withoutOptionals.data.cancellationPolicy).toBeUndefined();
      }

      const withOptionals = validateCreateEventInput({
        ...VALID_ONLINE_ADMIN_INPUT,
        bannerImage: "https://cdn.planzo.test/banner.png",
        termsAndConditions: "  Standard event terms apply.  ",
        cancellationPolicy: "  50% refund up to 24h before event.  ",
      });
      expect(withOptionals.success).toBe(true);
      if (withOptionals.success) {
        expect(withOptionals.data.bannerImage).toBe(
          "https://cdn.planzo.test/banner.png",
        );
        expect(withOptionals.data.termsAndConditions).toBe(
          "Standard event terms apply.",
        );
        expect(withOptionals.data.cancellationPolicy).toBe(
          "50% refund up to 24h before event.",
        );
      }
    });
  });

  describe("E. Numeric validation & G. Capacity rules", () => {
    it("enforces positive integer totalSpots and rejects zero, negative, or fractional totalSpots", () => {
      for (const badSpots of [0, -10, 12.5, "50", NaN]) {
        const result = validateCreateEventInput({
          ...VALID_ONLINE_ADMIN_INPUT,
          totalSpots: badSpots,
        });
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.errors.totalSpots).toBeDefined();
        }
      }
    });

    it("allows amount = 0 for free events and rejects negative amounts", () => {
      const freeRes = validateCreateEventInput({
        ...VALID_ONLINE_ADMIN_INPUT,
        amount: 0,
      });
      expect(freeRes.success).toBe(true);
      if (freeRes.success) {
        expect(freeRes.data.amount).toBe(0);
      }

      const negativeRes = validateCreateEventInput({
        ...VALID_ONLINE_ADMIN_INPUT,
        amount: -0.01,
      });
      expect(negativeRes.success).toBe(false);
      if (!negativeRes.success) {
        expect(negativeRes.errors.amount).toBeDefined();
      }
    });

    it("rejects availableSpots when supplied as an admin/LLM input field", () => {
      const result = validateCreateEventInput({
        ...VALID_ONLINE_ADMIN_INPUT,
        availableSpots: 50,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors.availableSpots).toBeDefined();
      }
    });
  });

  describe("F. Date validation rules", () => {
    it("accepts valid ISO date ranges where registration precedes event dates", () => {
      const result = validateCreateEventInput(VALID_ONLINE_ADMIN_INPUT);
      expect(result.success).toBe(true);
      if (!result.success) return;

      expect(result.data.startDate).toBeInstanceOf(Date);
      expect(result.data.endDate).toBeInstanceOf(Date);
      expect(result.data.registrationStartDate).toBeInstanceOf(Date);
      expect(result.data.registrationEndDate).toBeInstanceOf(Date);
    });

    it("rejects invalid date strings, endDate <= startDate, and registrationEndDate <= registrationStartDate", () => {
      const invalidDateRes = validateCreateEventInput({
        ...VALID_ONLINE_ADMIN_INPUT,
        startDate: "not-a-valid-date",
        endDate: "invalid-end",
        registrationStartDate: "bad-reg-start",
        registrationEndDate: "bad-reg-end",
      });
      expect(invalidDateRes.success).toBe(false);
      if (!invalidDateRes.success) {
        expect(invalidDateRes.errors.startDate).toBeDefined();
        expect(invalidDateRes.errors.endDate).toBeDefined();
        expect(invalidDateRes.errors.registrationStartDate).toBeDefined();
        expect(invalidDateRes.errors.registrationEndDate).toBeDefined();
      }

      const invertedOrderRes = validateCreateEventInput({
        ...VALID_ONLINE_ADMIN_INPUT,
        startDate: "2026-12-25T17:00:00.000Z",
        endDate: "2026-12-25T09:00:00.000Z",
        registrationStartDate: "2026-12-20T12:00:00.000Z",
        registrationEndDate: "2026-12-20T12:00:00.000Z",
      });
      expect(invertedOrderRes.success).toBe(false);
      if (!invertedOrderRes.success) {
        expect(invertedOrderRes.errors.endDate).toBeDefined();
        expect(invertedOrderRes.errors.registrationEndDate).toBeDefined();
      }
    });

    it("rejects registration windows that start or end after the event has started or ended", () => {
      const regAfterEventRes = validateCreateEventInput({
        ...VALID_ONLINE_ADMIN_INPUT,
        startDate: "2026-12-20T09:00:00.000Z",
        endDate: "2026-12-20T17:00:00.000Z",
        registrationStartDate: "2026-12-21T00:00:00.000Z",
        registrationEndDate: "2026-12-22T00:00:00.000Z",
      });

      expect(regAfterEventRes.success).toBe(false);
      if (!regAfterEventRes.success) {
        expect(
          regAfterEventRes.errors.registrationEndDate ??
            regAfterEventRes.errors.registrationStartDate,
        ).toBeDefined();
      }
    });
  });
});
