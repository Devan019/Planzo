import { Error as MongooseError, Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { Booking, BOOKING_STATUSES } from "@/models/booking";
import { Ticket, TICKET_STATUSES } from "@/models/ticket";

describe("Booking and Ticket Mongoose models", () => {
  it("defaults Booking status to PENDING and currency to INR", async () => {
    const booking = new Booking({
      userId: new Types.ObjectId(),
      eventId: new Types.ObjectId(),
      totalTickets: 2,
      totalAmount: 1598,
    });

    expect(booking._id).toBeInstanceOf(Types.ObjectId);
    expect(booking.status).toBe("PENDING");
    expect(booking.currency).toBe("INR");
    expect(BOOKING_STATUSES).toContain("PENDING");
    await expect(booking.validate()).resolves.toBeUndefined();
  });

  it("enforces Booking constraints and Ticket required fields and defaults", async () => {
    const invalidBooking = new Booking({
      totalTickets: 0,
      totalAmount: -10,
      currency: "USD",
      status: "UNKNOWN",
    });

    await expect(invalidBooking.validate()).rejects.toBeInstanceOf(
      MongooseError.ValidationError,
    );

    const ticket = new Ticket({
      bookingId: new Types.ObjectId(),
      eventId: new Types.ObjectId(),
      userId: new Types.ObjectId(),
      ticketCode: "tkt-2026-abc12345",
      attendeeName: "Aarav Sharma",
      attendeeEmail: "aarav@planzo.in",
      attendeeContactNo: "9876543210",
    });

    expect(ticket._id).toBeInstanceOf(Types.ObjectId);
    expect(ticket.status).toBe("PENDING");
    expect(ticket.ticketCode).toBe("TKT-2026-ABC12345");
    expect(TICKET_STATUSES).toContain("PENDING");
    await expect(ticket.validate()).resolves.toBeUndefined();
  });
});
