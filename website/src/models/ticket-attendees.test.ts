import { Error as MongooseError, Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { Ticket } from "@/models/ticket";

describe("Ticket Mongoose model attendee details", () => {
  it("stores attendeeName, attendeeEmail, and attendeeContactNo on Ticket documents", async () => {
    const ticket = new Ticket({
      bookingId: new Types.ObjectId(),
      eventId: new Types.ObjectId(),
      userId: new Types.ObjectId(),
      ticketCode: "TKT-2026-ATT00001",
      status: "CONFIRMED",
      attendeeName: "  John Doe  ",
      attendeeEmail: "  JOHN@EXAMPLE.COM  ",
      attendeeContactNo: "  9876543210  ",
    });

    expect((ticket as unknown as Record<string, unknown>).attendeeName).toBe(
      "John Doe",
    );
    expect((ticket as unknown as Record<string, unknown>).attendeeEmail).toBe(
      "john@example.com",
    );
    expect(
      (ticket as unknown as Record<string, unknown>).attendeeContactNo,
    ).toBe("9876543210");
    await expect(ticket.validate()).resolves.toBeUndefined();
  });

  it("requires attendeeName, attendeeEmail, and attendeeContactNo on Ticket schema", async () => {
    const incompleteTicket = new Ticket({
      bookingId: new Types.ObjectId(),
      eventId: new Types.ObjectId(),
      userId: new Types.ObjectId(),
      ticketCode: "TKT-2026-ATT00002",
      status: "CONFIRMED",
    });

    let caughtError: unknown;
    try {
      await incompleteTicket.validate();
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(MongooseError.ValidationError);
    const validationError = caughtError as MongooseError.ValidationError;
    expect(validationError.errors.attendeeName).toBeDefined();
    expect(validationError.errors.attendeeEmail).toBeDefined();
    expect(validationError.errors.attendeeContactNo).toBeDefined();
  });
});
