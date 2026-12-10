import { Schema, model, models, type Model, type Types } from "mongoose";

export const EVENT_STATUSES = [
  "DRAFT",
  "PUBLISHED",
  "CANCELLED",
  "COMPLETED",
] as const;

export type EventStatus = (typeof EVENT_STATUSES)[number];

export interface IEvent {
  organizerId: Types.ObjectId | string;
  title: string;
  description: string;
  totalSpots: number;
  availableSpots: number;
  amount: number;
  eventCode: string;
  status: EventStatus;
  startDate: Date;
  endDate: Date;
  createdAt: Date;
  updatedAt: Date;
}

const eventSchema = new Schema<IEvent>(
  {
    organizerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 5000,
    },
    totalSpots: {
      type: Number,
      required: true,
      min: 1,
    },
    availableSpots: {
      type: Number,
      required: true,
      min: 0,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    eventCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: 64,
    },
    status: {
      type: String,
      enum: EVENT_STATUSES,
      default: "DRAFT",
      required: true,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

export const Event: Model<IEvent> =
  (models.Event as Model<IEvent> | undefined) ??
  model<IEvent>("Event", eventSchema);
