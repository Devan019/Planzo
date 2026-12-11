import { describe, expect, it } from "vitest";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";
import {
  BACKEND_CONTROLLED_EVENT_FIELDS,
  EventCreateInputSchema,
  EventCreateSchema,
  validateEventCreateInput,
  validateEventCreateTrusted,
} from "@/lib/events/event-creation-schema";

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
    it("accepts a valid payload containing only required admin inputs via EventCreateInputSchema", () => {
      const result = validateEventCreateInput(VALID_ONLINE_ADMIN_INPUT);

      expect(result.success).toBe(true);
      expect(
        EventCreateInputSchema.safeParse(VALID_ONLINE_ADMIN_INPUT).success,
      ).toBe(true);
    });

    it("rejects non-ObjectId categoryId values", () => {
      const result = validateEventCreateInput({
        ...VALID_ONLINE_ADMIN_INPUT,
        categoryId: "not-a-valid-object-id",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors.categoryId).toBeDefined();
      }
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

      const result = validateEventCreateInput(payload);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors[field]).toBeDefined();
      }
    });
  });

  describe("B. Event type and conditional field rules", () => {
    it("accepts only ONLINE, OFFLINE, and HYBRID event types", () => {
      for (const invalidType of ["IN_PERSON", "VIRTUAL", "METAVERSE", ""]) {
        const result = validateEventCreateInput({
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
      expect(validateEventCreateInput(VALID_OFFLINE_ADMIN_INPUT).success).toBe(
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

        const result = validateEventCreateInput(incomplete);
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.errors[venueField]).toBeDefined();
        }
      }
    });

    it("requires onlineMeetingUrl for ONLINE and does not require physical venue fields", () => {
      expect(validateEventCreateInput(VALID_ONLINE_ADMIN_INPUT).success).toBe(
        true,
      );

      const missingUrl = { ...VALID_ONLINE_ADMIN_INPUT } as Record<
        string,
        unknown
      >;
      delete missingUrl.onlineMeetingUrl;

      const result = validateEventCreateInput(missingUrl);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors.onlineMeetingUrl).toBeDefined();
      }
    });

    it("requires both all physical venue fields and onlineMeetingUrl for HYBRID", () => {
      expect(validateEventCreateInput(VALID_HYBRID_ADMIN_INPUT).success).toBe(
        true,
      );

      const hybridMissingUrl = { ...VALID_HYBRID_ADMIN_INPUT } as Record<
        string,
        unknown
      >;
      delete hybridMissingUrl.onlineMeetingUrl;

      const missingUrlRes = validateEventCreateInput(hybridMissingUrl);
      expect(missingUrlRes.success).toBe(false);
      if (!missingUrlRes.success) {
        expect(missingUrlRes.errors.onlineMeetingUrl).toBeDefined();
      }

      const hybridMissingCity = { ...VALID_HYBRID_ADMIN_INPUT } as Record<
        string,
        unknown
      >;
      delete hybridMissingCity.city;

      const missingCityRes = validateEventCreateInput(hybridMissingCity);
      expect(missingCityRes.success).toBe(false);
      if (!missingCityRes.success) {
        expect(missingCityRes.errors.city).toBeDefined();
      }
    });
  });

  describe("C. Backend-derived fields are rejected on input and defaulted on EventCreateSchema", () => {
    it.each(BACKEND_CONTROLLED_EVENT_FIELDS)(
      "rejects backend-controlled field '%s' when supplied on EventCreateInputSchema",
      (protectedField) => {
        const sampleValues: Record<string, unknown> = {
          organizerId: "6758c0010000000000000900",
          eventCode: "LLM-SPOOFED-CODE",
          status: "PUBLISHED",
          visibility: "PRIVATE",
          availableSpots: 50,
          currency: "USD",
          createdAt: "2020-01-01T00:00:00.000Z",
          updatedAt: "2020-01-01T00:00:00.000Z",
        };

        const result = validateEventCreateInput({
          ...VALID_ONLINE_ADMIN_INPUT,
          [protectedField]: sampleValues[protectedField],
        });

        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.errors[protectedField]).toBeDefined();
        }
      },
    );

    it("applies server defaults (status=DRAFT, visibility=PUBLIC, currency=DEFAULT_CURRENCY) on EventCreateSchema", () => {
      const parsed = EventCreateSchema.parse({
        ...VALID_ONLINE_ADMIN_INPUT,
        organizerId: "6758c0010000000000000900",
        eventCode: "EVT-2026-TRUST1",
        availableSpots: VALID_ONLINE_ADMIN_INPUT.totalSpots,
      });

      expect(parsed.status).toBe("DRAFT");
      expect(parsed.visibility).toBe("PUBLIC");
      expect(parsed.currency).toBe(DEFAULT_CURRENCY);
      expect(parsed.availableSpots).toBe(parsed.totalSpots);
    });
  });

  describe("D. Optional fields", () => {
    it("succeeds without bannerImage, termsAndConditions, and cancellationPolicy and preserves them when supplied", () => {
      const withoutOptionals = validateEventCreateInput(VALID_ONLINE_ADMIN_INPUT);
      expect(withoutOptionals.success).toBe(true);
      if (withoutOptionals.success) {
        expect(withoutOptionals.data.bannerImage).toBeUndefined();
        expect(withoutOptionals.data.termsAndConditions).toBeUndefined();
        expect(withoutOptionals.data.cancellationPolicy).toBeUndefined();
      }

      const withOptionals = validateEventCreateInput({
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
        const result = validateEventCreateInput({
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
      const freeRes = validateEventCreateInput({
        ...VALID_ONLINE_ADMIN_INPUT,
        amount: 0,
      });
      expect(freeRes.success).toBe(true);
      if (freeRes.success) {
        expect(freeRes.data.amount).toBe(0);
      }

      const negativeRes = validateEventCreateInput({
        ...VALID_ONLINE_ADMIN_INPUT,
        amount: -0.01,
      });
      expect(negativeRes.success).toBe(false);
      if (!negativeRes.success) {
        expect(negativeRes.errors.amount).toBeDefined();
      }
    });

    it("rejects availableSpots on input and enforces availableSpots === totalSpots (and <= totalSpots) on EventCreateSchema", () => {
      const inputResult = validateEventCreateInput({
        ...VALID_ONLINE_ADMIN_INPUT,
        availableSpots: 50,
      });

      expect(inputResult.success).toBe(false);
      if (!inputResult.success) {
        expect(inputResult.errors.availableSpots).toBeDefined();
      }

      const exceedingResult = validateEventCreateTrusted({
        ...VALID_ONLINE_ADMIN_INPUT,
        organizerId: "6758c0010000000000000900",
        eventCode: "EVT-2026-CAP001",
        totalSpots: 100,
        availableSpots: 150,
      });
      expect(exceedingResult.success).toBe(false);
      if (!exceedingResult.success) {
        expect(exceedingResult.errors.availableSpots).toBeDefined();
      }

      const mismatchedResult = validateEventCreateTrusted({
        ...VALID_ONLINE_ADMIN_INPUT,
        organizerId: "6758c0010000000000000900",
        eventCode: "EVT-2026-CAP002",
        totalSpots: 100,
        availableSpots: 80,
      });
      expect(mismatchedResult.success).toBe(false);
      if (!mismatchedResult.success) {
        expect(mismatchedResult.errors.availableSpots).toBeDefined();
      }
    });
  });

  describe("F. Date validation rules", () => {
    it("accepts valid ISO date ranges where registration precedes event dates", () => {
      const result = validateEventCreateInput(VALID_ONLINE_ADMIN_INPUT);
      expect(result.success).toBe(true);
      if (!result.success) return;

      expect(result.data.startDate).toBeInstanceOf(Date);
      expect(result.data.endDate).toBeInstanceOf(Date);
      expect(result.data.registrationStartDate).toBeInstanceOf(Date);
      expect(result.data.registrationEndDate).toBeInstanceOf(Date);
    });

    it("rejects invalid date strings, endDate <= startDate, and registrationEndDate <= registrationStartDate", () => {
      const invalidDateRes = validateEventCreateInput({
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

      const invertedOrderRes = validateEventCreateInput({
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
      const regAfterEventRes = validateEventCreateInput({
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
