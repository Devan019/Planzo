import {
  Schema,
  model,
  models,
  type HydratedDocument,
  type Model,
  type Types,
} from "mongoose";
import {
  DEFAULT_CURRENCY,
  EVENT_STATUSES,
  EVENT_TYPES,
  EVENT_VISIBILITIES,
  type EventStatus,
  type EventType,
  type EventVisibility,
} from "@/lib/events/constants";

export {
  EVENT_STATUSES,
  EVENT_TYPES,
  EVENT_VISIBILITIES,
  type EventStatus,
  type EventType,
  type EventVisibility,
};

export interface IEvent {
  organizerId: Types.ObjectId | string;
  categoryId: Types.ObjectId | string;
  title: string;
  description: string;
  eventCode: string;
  eventType: EventType;
  status: EventStatus;
  visibility: EventVisibility;
  totalSpots: number;
  availableSpots: number;
  amount: number;
  currency: string;
  startDate: Date;
  endDate: Date;
  registrationStartDate: Date;
  registrationEndDate: Date;
  venueName?: string;
  venueAddress?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  onlineMeetingUrl?: string;
  bannerImage?: string;
  termsAndConditions?: string;
  cancellationPolicy?: string;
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
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: "EventCategory",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 255,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 5000,
    },
    eventCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: 50,
    },
    eventType: {
      type: String,
      enum: EVENT_TYPES,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: EVENT_STATUSES,
      default: "DRAFT",
      required: true,
      index: true,
    },
    visibility: {
      type: String,
      enum: EVENT_VISIBILITIES,
      default: "PUBLIC",
      required: true,
      index: true,
    },
    totalSpots: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Total spots must be a whole number.",
      },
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
    startDate: {
      type: Date,
      required: true,
      index: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
    registrationStartDate: {
      type: Date,
      required: true,
    },
    registrationEndDate: {
      type: Date,
      required: true,
    },
    venueName: {
      type: String,
      trim: true,
      maxlength: 255,
    },
    venueAddress: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    city: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    state: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    country: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    postalCode: {
      type: String,
      trim: true,
      maxlength: 20,
    },
    onlineMeetingUrl: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    bannerImage: {
      type: String,
      trim: true,
      maxlength: 3000000,
    },
    termsAndConditions: {
      type: String,
      trim: true,
      maxlength: 10000,
    },
    cancellationPolicy: {
      type: String,
      trim: true,
      maxlength: 10000,
    },
  },
  {
    timestamps: true,
  },
);

eventSchema.index({ status: 1, visibility: 1, startDate: 1 });

eventSchema.pre("validate", function () {
  const doc = this as unknown as HydratedDocument<IEvent>;

  if (
    typeof doc.totalSpots === "number" &&
    typeof doc.availableSpots === "number" &&
    doc.availableSpots > doc.totalSpots
  ) {
    doc.invalidate(
      "availableSpots",
      "Available spots cannot exceed total spots.",
    );
  }

  if (
    doc.startDate instanceof Date &&
    doc.endDate instanceof Date &&
    !Number.isNaN(doc.startDate.getTime()) &&
    !Number.isNaN(doc.endDate.getTime()) &&
    doc.endDate.getTime() <= doc.startDate.getTime()
  ) {
    doc.invalidate("endDate", "End date must be after start date.");
  }

  if (
    doc.registrationStartDate instanceof Date &&
    doc.registrationEndDate instanceof Date &&
    !Number.isNaN(doc.registrationStartDate.getTime()) &&
    !Number.isNaN(doc.registrationEndDate.getTime()) &&
    doc.registrationEndDate.getTime() <= doc.registrationStartDate.getTime()
  ) {
    doc.invalidate(
      "registrationEndDate",
      "Registration end date must be after registration start date.",
    );
  }

  if (
    doc.registrationStartDate instanceof Date &&
    doc.startDate instanceof Date &&
    !Number.isNaN(doc.registrationStartDate.getTime()) &&
    !Number.isNaN(doc.startDate.getTime()) &&
    doc.registrationStartDate.getTime() >= doc.startDate.getTime()
  ) {
    doc.invalidate(
      "registrationStartDate",
      "Registration start date must be before event start date.",
    );
  }

  if (
    doc.registrationEndDate instanceof Date &&
    doc.endDate instanceof Date &&
    !Number.isNaN(doc.registrationEndDate.getTime()) &&
    !Number.isNaN(doc.endDate.getTime()) &&
    doc.registrationEndDate.getTime() > doc.endDate.getTime()
  ) {
    doc.invalidate(
      "registrationEndDate",
      "Registration end date must be on or before event end date.",
    );
  }

  if (
    doc.registrationEndDate instanceof Date &&
    doc.startDate instanceof Date &&
    !Number.isNaN(doc.registrationEndDate.getTime()) &&
    !Number.isNaN(doc.startDate.getTime()) &&
    doc.registrationEndDate.getTime() > doc.startDate.getTime()
  ) {
    doc.invalidate(
      "registrationEndDate",
      "Registration end date must be on or before event start date.",
    );
  }

  if (doc.eventType === "OFFLINE" || doc.eventType === "HYBRID") {
    const requiredVenueFields: Array<[keyof IEvent, string]> = [
      ["venueName", "Venue name"],
      ["venueAddress", "Venue address"],
      ["city", "City"],
      ["state", "State"],
      ["country", "Country"],
      ["postalCode", "Postal code"],
    ];

    for (const [field, label] of requiredVenueFields) {
      const value = doc[field];
      if (typeof value !== "string" || value.trim().length === 0) {
        doc.invalidate(
          field,
          `${label} is required for ${doc.eventType} events.`,
        );
      }
    }
  }

  if (doc.eventType === "ONLINE" || doc.eventType === "HYBRID") {
    if (
      typeof doc.onlineMeetingUrl !== "string" ||
      doc.onlineMeetingUrl.trim().length === 0
    ) {
      doc.invalidate(
        "onlineMeetingUrl",
        `Online meeting URL is required for ${doc.eventType} events.`,
      );
    }
  }
});

export const Event: Model<IEvent> =
  (models.Event as Model<IEvent> | undefined) ??
  model<IEvent>("Event", eventSchema);
