import { describe, expect, it } from "vitest";
import {
  buildEventSearchFilter,
  buildUpcomingPublishedFilter,
} from "@/lib/events/query";

describe("Event query builders", () => {
  const fixedNow = new Date("2026-12-11T00:00:00.000Z");

  it("builds base filter restricting to upcoming PUBLISHED events", () => {
    expect(buildUpcomingPublishedFilter(fixedNow)).toEqual({
      status: "PUBLISHED",
      startDate: { $gte: fixedNow },
    });
  });

  it("clamps past startDate search filters to now so past events are never returned", () => {
    const pastDate = new Date("2026-01-01T00:00:00.000Z");
    const endDate = new Date("2026-12-31T23:59:59.000Z");

    const filter = buildEventSearchFilter(
      {
        name: "Summit (2026)",
        startDate: pastDate,
        endDate,
        minPrice: 0,
        maxPrice: 100,
      },
      fixedNow,
    );

    expect(filter).toEqual({
      status: "PUBLISHED",
      title: { $regex: "Summit \\(2026\\)", $options: "i" },
      startDate: { $gte: fixedNow },
      endDate: { $lte: endDate },
      amount: { $gte: 0, $lte: 100 },
    });
  });

  it("uses user startDate when it is later than now", () => {
    const futureStart = new Date("2026-12-20T00:00:00.000Z");

    const filter = buildEventSearchFilter(
      {
        startDate: futureStart,
      },
      fixedNow,
    );

    expect(filter).toEqual({
      status: "PUBLISHED",
      startDate: { $gte: futureStart },
    });
  });
});
