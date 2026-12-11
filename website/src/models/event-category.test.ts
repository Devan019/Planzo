import { Error as MongooseError, Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { EventCategory } from "@/models/event-category";

describe("EventCategory Mongoose model", () => {
  it("defaults isActive to true and auto-generates _id", async () => {
    const category = new EventCategory({
      name: "  Technology  ",
      description: "Tech conferences and developer meetups.",
    });

    expect(category._id).toBeInstanceOf(Types.ObjectId);
    expect(category.name).toBe("Technology");
    expect(category.isActive).toBe(true);
    await expect(category.validate()).resolves.toBeUndefined();
  });

  it("requires name and rejects names exceeding 100 characters", async () => {
    const missingName = new EventCategory({});
    await expect(missingName.validate()).rejects.toBeInstanceOf(
      MongooseError.ValidationError,
    );

    const longName = new EventCategory({ name: "A".repeat(101) });
    await expect(longName.validate()).rejects.toBeInstanceOf(
      MongooseError.ValidationError,
    );
  });
});
