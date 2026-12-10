import { describe, expect, it } from "vitest";
import { generateEventCode } from "@/lib/events/code";

describe("generateEventCode", () => {
  it("generates an uppercase code matching EVT-YYYY-XXXXXX", () => {
    const code = generateEventCode("2026-12-25T09:00:00.000Z");
    expect(code).toMatch(/^EVT-2026-[A-Z0-9]{6}$/);
  });

  it("falls back to the current year when referenceDate is omitted or invalid", () => {
    const currentYear = new Date().getFullYear();
    expect(generateEventCode()).toMatch(
      new RegExp(`^EVT-${currentYear}-[A-Z0-9]{6}$`),
    );
    expect(generateEventCode("not-a-date")).toMatch(
      new RegExp(`^EVT-${currentYear}-[A-Z0-9]{6}$`),
    );
  });

  it("generates distinct codes across successive calls", () => {
    const codes = new Set(Array.from({ length: 20 }, () => generateEventCode()));
    expect(codes.size).toBeGreaterThan(15);
  });
});
