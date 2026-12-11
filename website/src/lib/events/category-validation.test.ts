import { describe, expect, it } from "vitest";
import {
  validateCreateCategoryInput,
  validateListCategoriesQuery,
  validateUpdateCategoryInput,
} from "@/lib/events/category-validation";

describe("EventCategory validation", () => {
  it("validates and normalizes create category input with default isActive=true", () => {
    const result = validateCreateCategoryInput({
      name: "  Workshops  ",
      description: "  Hands-on sessions.  ",
    });

    expect(result).toEqual({
      success: true,
      data: {
        name: "Workshops",
        description: "Hands-on sessions.",
        isActive: true,
      },
    });
  });

  it("rejects missing, blank, or overly long category names", () => {
    expect(validateCreateCategoryInput({}).success).toBe(false);
    expect(validateCreateCategoryInput({ name: "   " }).success).toBe(false);
    expect(
      validateCreateCategoryInput({ name: "X".repeat(101) }).success,
    ).toBe(false);
    expect(
      validateCreateCategoryInput({ name: "Valid", isActive: "yes" }).success,
    ).toBe(false);
  });

  it("validates partial update input including deactivation", () => {
    expect(validateUpdateCategoryInput({}).success).toBe(false);
    expect(
      validateUpdateCategoryInput({ isActive: false }),
    ).toEqual({
      success: true,
      data: { isActive: false },
    });
    expect(
      validateUpdateCategoryInput({ name: "  Music & Arts ", description: null }),
    ).toEqual({
      success: true,
      data: { name: "Music & Arts", description: "" },
    });
  });

  it("validates isActive query filter for listing categories", () => {
    expect(validateListCategoriesQuery(new URLSearchParams())).toEqual({
      success: true,
      data: {},
    });
    expect(
      validateListCategoriesQuery(new URLSearchParams({ isActive: "true" })),
    ).toEqual({
      success: true,
      data: { isActive: true },
    });
    expect(
      validateListCategoriesQuery(new URLSearchParams({ isActive: "false" })),
    ).toEqual({
      success: true,
      data: { isActive: false },
    });
    expect(
      validateListCategoriesQuery(new URLSearchParams({ isActive: "invalid" }))
        .success,
    ).toBe(false);
  });
});
