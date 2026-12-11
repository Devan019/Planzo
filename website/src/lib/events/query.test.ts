import { describe, expect, it } from "vitest";
import {
  buildEventSearchFilter,
  buildUpcomingPublishedFilter,
} from "@/lib/events/query";

describe("Event query builders", () => {
  const fixedNow = new Date("2026-12-11T00:00:00.000Z");

  it("builds base filter restricting to upcoming PUBLISHED PUBLIC events", () => {
    expect(buildUpcomingPublishedFilter(fixedNow)).toEqual({
      status: "PUBLISHED",
      visibility: "PUBLIC",
      startDate: { $gte: fixedNow },
    });
  });

  it("clamps past startDate search filters to now and applies category, eventType, and venue filters", () => {
    const pastDate = new Date("2026-01-01T00:00:00.000Z");
    const endDate = new Date("2026-12-31T23:59:59.000Z");

    const filter = buildEventSearchFilter(
      {
        name: "Summit (2026)",
        category: "6758c0010000000000000001",
        eventType: "HYBRID",
        venue: "Bengaluru",
        startDate: pastDate,
        endDate,
        minPrice: 0,
        maxPrice: 100,
      },
      fixedNow,
    );

    expect(filter).toEqual({
      status: "PUBLISHED",
      visibility: "PUBLIC",
      title: { $regex: "Summit \\(2026\\)", $options: "i" },
      categoryId: "6758c0010000000000000001",
      eventType: "HYBRID",
      $or: [
        { venueName: { $regex: "Bengaluru", $options: "i" } },
        { venueAddress: { $regex: "Bengaluru", $options: "i" } },
        { city: { $regex: "Bengaluru", $options: "i" } },
        { state: { $regex: "Bengaluru", $options: "i" } },
        { country: { $regex: "Bengaluru", $options: "i" } },
      ],
      startDate: { $gte: fixedNow },
      endDate: { $lte: endDate },
      amount: { $gte: 0, $lte: 100 },
    });
  });

  it("applies resolved category IDs when searching by category name", () => {
    const futureStart = new Date("2026-12-20T00:00:00.000Z");

    const filter = buildEventSearchFilter(
      {
        category: "Tech",
        startDate: futureStart,
      },
      fixedNow,
      ["cat_1", "cat_2"],
    );

    expect(filter).toEqual({
      status: "PUBLISHED",
      visibility: "PUBLIC",
      categoryId: { $in: ["cat_1", "cat_2"] },
      startDate: { $gte: futureStart },
    });
  });
});
