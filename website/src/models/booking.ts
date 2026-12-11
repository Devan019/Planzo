import { Schema, model, models, type Model, type Types } from "mongoose";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";

export const BOOKING_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "CANCELLED",
  "EXPIRED",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface IBooking {
  userId: Types.ObjectId | string;
  eventId: Types.ObjectId | string;
  totalTickets: number;
  totalAmount: number;
  currency: string;
  status: BookingStatus;
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<IBooking>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    eventId: {
      type: Schema.Types.ObjectId,
      ref: "Event",
      required: true,
      index: true,
    },
    totalTickets: {
      type: Number,
      required: true,
      min: 1,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      required: true,
      enum: [DEFAULT_CURRENCY],
      default: DEFAULT_CURRENCY,
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3,
    },
    status: {
      type: String,
      enum: BOOKING_STATUSES,
      default: "PENDING",
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

bookingSchema.index({ userId: 1, eventId: 1, createdAt: -1 });

export const Booking: Model<IBooking> =
  (models.Booking as Model<IBooking> | undefined) ??
  model<IBooking>("Booking", bookingSchema);
