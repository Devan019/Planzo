import { Schema, model, models, type Model, type Types } from "mongoose";

export const TICKET_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "CANCELLED",
  "EXPIRED",
] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];

export interface ITicket {
  bookingId: Types.ObjectId | string;
  eventId: Types.ObjectId | string;
  userId: Types.ObjectId | string;
  ticketCode: string;
  status: TicketStatus;
  createdAt: Date;
  updatedAt: Date;
}

const ticketSchema = new Schema<ITicket>(
  {
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      index: true,
    },
    eventId: {
      type: Schema.Types.ObjectId,
      ref: "Event",
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    ticketCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: 50,
    },
    status: {
      type: String,
      enum: TICKET_STATUSES,
      default: "PENDING",
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

ticketSchema.index({ eventId: 1, userId: 1 });

export const Ticket: Model<ITicket> =
  (models.Ticket as Model<ITicket> | undefined) ??
  model<ITicket>("Ticket", ticketSchema);
