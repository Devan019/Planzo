import { describe, expect, it } from "vitest";
import { validateCreateEventInput } from "@/lib/events/validation";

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
