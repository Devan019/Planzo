import { Error as MongooseError, Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { User } from "@/models/user";

describe("User Mongoose model for Google OAuth", () => {
  it("defines an optional string image field on the User schema", () => {
    const imagePath = User.schema.path("image");

    expect(imagePath).toBeDefined();
    expect(imagePath?.instance).toBe("String");
  });

  it("validates a Google OAuth user without passwordHash and maps name, normalized email, and image", async () => {
    const user = new User({
      name: "  Priya Nair  ",
      email: "  PRIYA.NAIR@Example.COM ",
      image: "https://lh3.googleusercontent.com/a/photo-123",
    });

    expect(user._id).toBeInstanceOf(Types.ObjectId);
    expect(user.name).toBe("Priya Nair");
    expect(user.email).toBe("priya.nair@example.com");
    expect((user as unknown as { image?: string }).image).toBe(
      "https://lh3.googleusercontent.com/a/photo-123",
    );
    expect(user.passwordHash).toBeUndefined();
    expect(user.role).toBe("user");
    expect(user.isActive).toBe(true);

    await expect(user.validate()).resolves.toBeUndefined();
  });

  it("allows Google OAuth users when optional profile image is omitted", async () => {
    const user = new User({
      name: "Arjun Mehta",
      email: "arjun.mehta@example.com",
    });

    expect(user.role).toBe("user");
    expect(user.isActive).toBe(true);
    await expect(user.validate()).resolves.toBeUndefined();
  });

  it("enforces required name and email fields and rejects invalid values", async () => {
    const missingFieldsUser = new User({});
    await expect(missingFieldsUser.validate()).rejects.toBeInstanceOf(
      MongooseError.ValidationError,
    );

    const shortNameUser = new User({
      name: "A",
      email: "short@example.com",
      image: "https://lh3.googleusercontent.com/a/photo-123",
    });
    await expect(shortNameUser.validate()).rejects.toBeInstanceOf(
      MongooseError.ValidationError,
    );
  });

  it("configures unique email indexing to prevent duplicate accounts", () => {
    const emailPath = User.schema.path("email") as
      | { options?: { unique?: boolean; lowercase?: boolean; trim?: boolean } }
      | undefined;

    expect(emailPath?.options?.unique).toBe(true);
    expect(emailPath?.options?.lowercase).toBe(true);
    expect(emailPath?.options?.trim).toBe(true);
  });
});
