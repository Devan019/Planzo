import { describe, expect, it } from "vitest";
import {
  buildPaginationMeta,
  escapeRegExp,
  validateCreateEventInput,
  validateListEventsQuery,
  validateOrganizeEventsQuery,
  validateSearchEventsQuery,
  validateUpdateEventInput,
} from "@/lib/events/validation";

const VALID_PAYLOAD = {
  organizerId: "507f1f77bcf86cd799439011",
  title: "Planzo Tech Summit 2026",
  description: "Annual engineering and product leadership conference.",
  totalSpots: 150,
  amount: 49.99,
  eventCode: "tech-summit-2026",
  startDate: "2026-12-20T09:00:00.000Z",
  endDate: "2026-12-20T18:00:00.000Z",
};

describe("validateCreateEventInput", () => {
  it("validates, trims, and normalizes a valid event creation payload", () => {
    const result = validateCreateEventInput({
      ...VALID_PAYLOAD,
      organizerId: "  507f1f77bcf86cd799439011  ",
      title: "  Planzo Tech Summit 2026  ",
      description: "  Annual engineering conference.  ",
      eventCode: "  tech-summit-2026  ",
      id: "client-supplied-id",
      availableSpots: 1,
      status: "PUBLISHED",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data).toEqual({
      organizerId: "507f1f77bcf86cd799439011",
      title: "Planzo Tech Summit 2026",
      description: "Annual engineering conference.",
      totalSpots: 150,
      amount: 49.99,
      eventCode: "TECH-SUMMIT-2026",
      startDate: new Date("2026-12-20T09:00:00.000Z"),
      endDate: new Date("2026-12-20T18:00:00.000Z"),
    });
    expect(result.data).not.toHaveProperty("id");
    expect(result.data).not.toHaveProperty("availableSpots");
    expect(result.data).not.toHaveProperty("status");
  });

  it("allows free events where amount is 0", () => {
    const result = validateCreateEventInput({
      ...VALID_PAYLOAD,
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

  it("requires all mandatory fields", () => {
    const result = validateCreateEventInput({});

    expect(result.success).toBe(false);
    if (result.success) return;

    expect(result.errors.organizerId).toBeDefined();
    expect(result.errors.title).toBeDefined();
    expect(result.errors.description).toBeDefined();
    expect(result.errors.totalSpots).toBeDefined();
    expect(result.errors.amount).toBeDefined();
    expect(result.errors.eventCode).toBeDefined();
    expect(result.errors.startDate).toBeDefined();
    expect(result.errors.endDate).toBeDefined();
  });

  it("rejects blank strings for text fields", () => {
    const result = validateCreateEventInput({
      ...VALID_PAYLOAD,
      organizerId: "   ",
      title: "   ",
      description: "   ",
      eventCode: "   ",
    });

    expect(result.success).toBe(false);
    if (result.success) return;

    expect(result.errors.organizerId).toBeDefined();
    expect(result.errors.title).toBeDefined();
    expect(result.errors.description).toBeDefined();
    expect(result.errors.eventCode).toBeDefined();
  });

  it("rejects totalSpots <= 0, non-integers, or non-numeric values", () => {
    for (const invalidSpots of [0, -10, 12.5, NaN, Infinity, "100"]) {
      const result = validateCreateEventInput({
        ...VALID_PAYLOAD,
        totalSpots: invalidSpots,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors.totalSpots).toBeDefined();
      }
    }
  });

  it("rejects negative amount or non-numeric values", () => {
    for (const invalidAmount of [-0.01, -50, NaN, Infinity, "50"]) {
      const result = validateCreateEventInput({
        ...VALID_PAYLOAD,
        amount: invalidAmount,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors.amount).toBeDefined();
      }
    }
  });

  it("rejects invalid date formats", () => {
    const result = validateCreateEventInput({
      ...VALID_PAYLOAD,
      startDate: "not-a-date",
      endDate: 12345,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.startDate).toBeDefined();
      expect(result.errors.endDate).toBeDefined();
    }
  });

  it("rejects endDate equal to or before startDate", () => {
    const equalResult = validateCreateEventInput({
      ...VALID_PAYLOAD,
      startDate: "2026-12-20T10:00:00.000Z",
      endDate: "2026-12-20T10:00:00.000Z",
    });
    expect(equalResult.success).toBe(false);
    if (!equalResult.success) {
      expect(equalResult.errors.endDate).toMatch(/after start date/i);
    }

    const beforeResult = validateCreateEventInput({
      ...VALID_PAYLOAD,
      startDate: "2026-12-20T18:00:00.000Z",
      endDate: "2026-12-20T10:00:00.000Z",
    });
    expect(beforeResult.success).toBe(false);
    if (!beforeResult.success) {
      expect(beforeResult.errors.endDate).toMatch(/after start date/i);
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
  it("parses valid combined search filters, pagination, and sorting", () => {
    const result = validateSearchEventsQuery(
      new URLSearchParams({
        name: "  Tech Summit  ",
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

  it("rejects unsupported venue and category filters that do not exist on Event", () => {
    const result = validateSearchEventsQuery(
      new URLSearchParams({
        venue: "Main Hall",
        category: "Tech",
      }),
    );

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.venue).toMatch(/does not exist/i);
      expect(result.errors.category).toMatch(/does not exist/i);
    }
  });

  it("rejects invalid price ranges, date ranges, and sort parameters", () => {
    const rangeResult = validateSearchEventsQuery(
      new URLSearchParams({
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
      expect(rangeResult.errors.maxPrice).toBeDefined();
      expect(rangeResult.errors.endDate).toBeDefined();
      expect(rangeResult.errors.sortBy).toBeDefined();
      expect(rangeResult.errors.sortOrder).toBeDefined();
    }

    const malformedResult = validateSearchEventsQuery(
      new URLSearchParams({
        minPrice: "-5",
        maxPrice: "not-a-number",
        startDate: "invalid-date",
      }),
    );

    expect(malformedResult.success).toBe(false);
    if (!malformedResult.success) {
      expect(malformedResult.errors.minPrice).toBeDefined();
      expect(malformedResult.errors.maxPrice).toBeDefined();
      expect(malformedResult.errors.startDate).toBeDefined();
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
  it("validates partial updates, normalizes eventCode, and strips immutable fields", () => {
    const result = validateUpdateEventInput({
      id: "spoofed_id",
      _id: "spoofed_id",
      organizerId: "507f1f77bcf86cd799439099",
      title: "  Updated Title  ",
      eventCode: "  new-code-2026  ",
      status: "PUBLISHED",
    });

    expect(result).toEqual({
      success: true,
      data: {
        title: "Updated Title",
        eventCode: "NEW-CODE-2026",
        status: "PUBLISHED",
      },
    });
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
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.title).toBeDefined();
      expect(result.errors.availableSpots).toBeDefined();
      expect(result.errors.amount).toBeDefined();
      expect(result.errors.status).toBeDefined();
      expect(result.errors.endDate).toBeDefined();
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
