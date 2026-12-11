import { describe, expect, it } from "vitest";
import {
  buildPaginationMeta,
  escapeRegExp,
  validateAddSeatsInput,
  validateBookEventInput,
  validateCreateEventInput,
  validateListEventsQuery,
  validateOrganizeEventsQuery,
  validateSearchEventsQuery,
  validateUpdateEventInput,
} from "@/lib/events/validation";

const VALID_ONLINE_PAYLOAD = {
  categoryId: "6758c0010000000000000001",
  title: "Planzo Tech Summit 2026",
  description: "Annual engineering and product leadership conference.",
  eventCode: "tech-summit-2026",
  eventType: "ONLINE",
  visibility: "PUBLIC",
  totalSpots: 150,
  amount: 49.99,
  currency: "INR",
  startDate: "2026-12-20T09:00:00.000Z",
  endDate: "2026-12-20T18:00:00.000Z",
  registrationStartDate: "2026-12-12T00:00:00.000Z",
  registrationEndDate: "2026-12-19T23:59:59.000Z",
  onlineMeetingUrl: "https://meet.planzo.test/tech-summit",
};

const VALID_OFFLINE_PAYLOAD = {
  categoryId: "6758c0010000000000000001",
  title: "Planzo Design Workshop",
  description: "Hands-on studio workshop.",
  eventCode: "design-2026",
  eventType: "OFFLINE",
  totalSpots: 60,
  amount: 499,
  startDate: "2026-12-22T09:00:00.000Z",
  endDate: "2026-12-22T17:00:00.000Z",
  registrationStartDate: "2026-12-12T00:00:00.000Z",
  registrationEndDate: "2026-12-21T23:59:59.000Z",
  venueName: "Planzo Convention Hall",
  venueAddress: "123 MG Road",
  city: "Bengaluru",
  state: "Karnataka",
  country: "India",
  postalCode: "560001",
};

describe("validateCreateEventInput", () => {
  it("validates, trims, and normalizes an ONLINE event creation payload with defaults", () => {
    const result = validateCreateEventInput({
      ...VALID_ONLINE_PAYLOAD,
      title: "  Planzo Tech Summit 2026  ",
      description: "  Annual engineering conference.  ",
      eventCode: "  tech-summit-2026  ",
      currency: "inr",
      id: "client-supplied-id",
      organizerId: "spoofed-organizer",
      availableSpots: 1,
      status: "PUBLISHED",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data).toEqual({
      categoryId: "6758c0010000000000000001",
      title: "Planzo Tech Summit 2026",
      description: "Annual engineering conference.",
      eventCode: "TECH-SUMMIT-2026",
      eventType: "ONLINE",
      visibility: "PUBLIC",
      totalSpots: 150,
      amount: 49.99,
      currency: "INR",
      startDate: new Date("2026-12-20T09:00:00.000Z"),
      endDate: new Date("2026-12-20T18:00:00.000Z"),
      registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
      registrationEndDate: new Date("2026-12-19T23:59:59.000Z"),
      onlineMeetingUrl: "https://meet.planzo.test/tech-summit",
    });
    expect(result.data).not.toHaveProperty("id");
    expect(result.data).not.toHaveProperty("organizerId");
    expect(result.data).not.toHaveProperty("availableSpots");
    expect(result.data).not.toHaveProperty("status");
  });

  it("defaults visibility to PUBLIC and currency to INR for OFFLINE events", () => {
    const result = validateCreateEventInput(VALID_OFFLINE_PAYLOAD);
    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data.visibility).toBe("PUBLIC");
    expect(result.data.currency).toBe("INR");
    expect(result.data.venueName).toBe("Planzo Convention Hall");
  });

  it("allows free events where amount is 0", () => {
    const result = validateCreateEventInput({
      ...VALID_ONLINE_PAYLOAD,
      amount: 0,
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.amount).toBe(0);
    }
  });

  it("rejects non-object payloads", () => {
    for (const payload of [null, "text", 123, ["array"]]) {
      const result = validateCreateEventInput(payload);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors.form).toBeDefined();
      }
    }
  });

  it("requires all mandatory fields including categoryId, eventType, and registration dates", () => {
    const result = validateCreateEventInput({});

    expect(result.success).toBe(false);
    if (result.success) return;

    expect(result.errors.categoryId).toBeDefined();
    expect(result.errors.title).toBeDefined();
    expect(result.errors.description).toBeDefined();
    expect(result.errors.eventCode).toBeDefined();
    expect(result.errors.eventType).toBeDefined();
    expect(result.errors.totalSpots).toBeDefined();
    expect(result.errors.amount).toBeDefined();
    expect(result.errors.startDate).toBeDefined();
    expect(result.errors.endDate).toBeDefined();
    expect(result.errors.registrationStartDate).toBeDefined();
    expect(result.errors.registrationEndDate).toBeDefined();
  });

  it("enforces conditional venue requirements for OFFLINE and HYBRID, and meeting URL for ONLINE", () => {
    const offlineMissingVenue = validateCreateEventInput({
      ...VALID_ONLINE_PAYLOAD,
      eventType: "OFFLINE",
    });
    expect(offlineMissingVenue.success).toBe(false);
    if (!offlineMissingVenue.success) {
      expect(offlineMissingVenue.errors.venueName).toBeDefined();
      expect(offlineMissingVenue.errors.venueAddress).toBeDefined();
      expect(offlineMissingVenue.errors.city).toBeDefined();
      expect(offlineMissingVenue.errors.state).toBeDefined();
      expect(offlineMissingVenue.errors.country).toBeDefined();
      expect(offlineMissingVenue.errors.postalCode).toBeDefined();
    }

    const hybridMissingVenue = validateCreateEventInput({
      ...VALID_ONLINE_PAYLOAD,
      eventType: "HYBRID",
    });
    expect(hybridMissingVenue.success).toBe(false);

    const onlineMissingUrl = validateCreateEventInput({
      ...VALID_ONLINE_PAYLOAD,
      onlineMeetingUrl: "",
    });
    expect(onlineMissingUrl.success).toBe(false);
    if (!onlineMissingUrl.success) {
      expect(onlineMissingUrl.errors.onlineMeetingUrl).toBeDefined();
    }
  });

  it("rejects totalSpots <= 0, negative amount, non-INR currency, and invalid dates", () => {
    const result = validateCreateEventInput({
      ...VALID_ONLINE_PAYLOAD,
      totalSpots: 0,
      amount: -5,
      currency: "USD",
      startDate: "2026-12-20T18:00:00.000Z",
      endDate: "2026-12-20T10:00:00.000Z",
      registrationStartDate: "2026-12-15T12:00:00.000Z",
      registrationEndDate: "2026-12-15T12:00:00.000Z",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.totalSpots).toBeDefined();
      expect(result.errors.amount).toBeDefined();
      expect(result.errors.currency).toBeDefined();
      expect(result.errors.endDate).toBeDefined();
      expect(result.errors.registrationEndDate).toBeDefined();
    }
  });
});

describe("validateListEventsQuery", () => {
  it("uses default page and limit when parameters are omitted", () => {
    const result = validateListEventsQuery(new URLSearchParams());
    expect(result).toEqual({
      success: true,
      data: { page: 1, limit: 10 },
    });
  });

  it("parses valid positive integer page and limit", () => {
    const result = validateListEventsQuery(
      new URLSearchParams({ page: "3", limit: "25" }),
    );
    expect(result).toEqual({
      success: true,
      data: { page: 3, limit: 25 },
    });
  });

  it("rejects invalid page and limit values", () => {
    const invalidCases: Array<Record<string, string>> = [
      { page: "0" },
      { page: "-2" },
      { page: "1.5" },
      { page: "abc" },
      { page: "" },
      { limit: "0" },
      { limit: "101" },
      { limit: "abc" },
      { limit: "" },
    ];

    for (const badParams of invalidCases) {
      const result = validateListEventsQuery(new URLSearchParams(badParams));
      expect(result.success).toBe(false);
    }
  });
});

describe("validateSearchEventsQuery", () => {
  it("parses valid combined search filters including category, eventType, venue, pagination, and sorting", () => {
    const result = validateSearchEventsQuery(
      new URLSearchParams({
        name: "  Tech Summit  ",
        category: "  Technology  ",
        eventType: "hybrid",
        venue: "  Bengaluru  ",
        startDate: "2026-12-20T00:00:00.000Z",
        endDate: "2026-12-30T23:59:59.000Z",
        minPrice: "0",
        maxPrice: "199.5",
        page: "2",
        limit: "15",
        sortBy: "amount",
        sortOrder: "DESC",
      }),
    );

    expect(result).toEqual({
      success: true,
      data: {
        name: "Tech Summit",
        category: "Technology",
        eventType: "HYBRID",
        venue: "Bengaluru",
        startDate: new Date("2026-12-20T00:00:00.000Z"),
        endDate: new Date("2026-12-30T23:59:59.000Z"),
        minPrice: 0,
        maxPrice: 199.5,
        page: 2,
        limit: 15,
        sortBy: "amount",
        sortOrder: "desc",
      },
    });
  });

  it("rejects invalid eventType, price ranges, date ranges, and sort parameters", () => {
    const rangeResult = validateSearchEventsQuery(
      new URLSearchParams({
        eventType: "METAVERSE",
        minPrice: "100",
        maxPrice: "50",
        startDate: "2026-12-30T00:00:00.000Z",
        endDate: "2026-12-20T00:00:00.000Z",
        sortBy: "unknownField",
        sortOrder: "sideways",
      }),
    );

    expect(rangeResult.success).toBe(false);
    if (!rangeResult.success) {
      expect(rangeResult.errors.eventType).toBeDefined();
      expect(rangeResult.errors.maxPrice).toBeDefined();
      expect(rangeResult.errors.endDate).toBeDefined();
      expect(rangeResult.errors.sortBy).toBeDefined();
      expect(rangeResult.errors.sortOrder).toBeDefined();
    }
  });
});

describe("buildPaginationMeta and escapeRegExp", () => {
  it("computes pagination metadata including empty results", () => {
    expect(buildPaginationMeta(1, 10, 0)).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPrevPage: false,
    });

    expect(buildPaginationMeta(2, 10, 25)).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasNextPage: true,
      hasPrevPage: true,
    });
  });

  it("escapes regex metacharacters to prevent regex injection", () => {
    expect(escapeRegExp("C++ (2026) [VIP]?.*")).toBe(
      "C\\+\\+ \\(2026\\) \\[VIP\\]\\?\\.\\*",
    );
  });
});

describe("validateUpdateEventInput", () => {
  it("validates partial updates, normalizes enums/eventCode, and strips immutable fields", () => {
    const result = validateUpdateEventInput({
      id: "spoofed_id",
      _id: "spoofed_id",
      organizerId: "507f1f77bcf86cd799439099",
      title: "  Updated Title  ",
      eventCode: "  new-code-2026  ",
      status: "PUBLISHED",
      visibility: "private",
      currency: "inr",
    });

    expect(result).toEqual({
      success: true,
      data: {
        title: "Updated Title",
        eventCode: "NEW-CODE-2026",
        status: "PUBLISHED",
        visibility: "PRIVATE",
        currency: "INR",
      },
    });
  });

  it("rejects non-INR currency on update", () => {
    const result = validateUpdateEventInput({ currency: "USD" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.currency).toMatch(/INR/i);
    }
  });

  it("rejects empty payloads or payloads with only immutable fields", () => {
    expect(validateUpdateEventInput({}).success).toBe(false);
    expect(
      validateUpdateEventInput({
        id: "123",
        organizerId: "456",
      }).success,
    ).toBe(false);
  });

  it("rejects null values, invalid status, invalid numbers, and invalid date/spot pairings", () => {
    const result = validateUpdateEventInput({
      title: null,
      totalSpots: 10,
      availableSpots: 20,
      amount: -5,
      status: "UNKNOWN",
      startDate: "2026-12-25T18:00:00.000Z",
      endDate: "2026-12-25T09:00:00.000Z",
      registrationStartDate: "2026-12-20T18:00:00.000Z",
      registrationEndDate: "2026-12-20T09:00:00.000Z",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.title).toBeDefined();
      expect(result.errors.availableSpots).toBeDefined();
      expect(result.errors.amount).toBeDefined();
      expect(result.errors.status).toBeDefined();
      expect(result.errors.endDate).toBeDefined();
      expect(result.errors.registrationEndDate).toBeDefined();
    }
  });
});

describe("validateOrganizeEventsQuery", () => {
  it("accepts optional status filter and ALL", () => {
    expect(
      validateOrganizeEventsQuery(new URLSearchParams({ status: "ALL" })),
    ).toEqual({
      success: true,
      data: { page: 1, limit: 10 },
    });

    expect(
      validateOrganizeEventsQuery(
        new URLSearchParams({ status: "published", page: "2", limit: "20" }),
      ),
    ).toEqual({
      success: true,
      data: { page: 2, limit: 20, status: "PUBLISHED" },
    });
  });

  it("rejects invalid status values", () => {
    const result = validateOrganizeEventsQuery(
      new URLSearchParams({ status: "INVALID" }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.status).toBeDefined();
    }
  });
});

describe("validateBookEventInput", () => {
  it("accepts positive integer tickets with valid attendees and strips unexpected fields", () => {
    const result = validateBookEventInput({
      tickets: 2,
      attendees: [
        {
          name: "  John Doe  ",
          email: "  JOHN@EXAMPLE.COM  ",
          contactNo: " 9876543210 ",
        },
        {
          name: "Jane Doe",
          email: "jane@example.com",
          contactNo: "+91 9876543211",
        },
      ],
      userId: "spoofed_user",
      totalAmount: 0,
      status: "CONFIRMED",
    });

    expect(result).toEqual({
      success: true,
      data: {
        tickets: 2,
        attendees: [
          {
            name: "John Doe",
            email: "john@example.com",
            contactNo: "9876543210",
          },
          {
            name: "Jane Doe",
            email: "jane@example.com",
            contactNo: "+91 9876543211",
          },
        ],
      },
    });
  });

  it("rejects missing, zero, negative, decimal, or non-numeric tickets", () => {
    for (const payload of [
      null,
      {},
      { tickets: 0 },
      { tickets: -1 },
      { tickets: 2.5 },
      { tickets: "2" },
      { tickets: NaN },
    ]) {
      expect(validateBookEventInput(payload).success).toBe(false);
    }
  });
});

describe("validateAddSeatsInput", () => {
  it("accepts positive integer seat counts", () => {
    expect(validateAddSeatsInput({ seats: 50 })).toEqual({
      success: true,
      data: { seats: 50 },
    });
  });

  it("rejects missing, zero, negative, decimal, or non-numeric seat values", () => {
    for (const payload of [
      null,
      {},
      { seats: 0 },
      { seats: -5 },
      { seats: 12.5 },
      { seats: "50" },
      { seats: NaN },
    ]) {
      expect(validateAddSeatsInput(payload).success).toBe(false);
    }
  });
});
