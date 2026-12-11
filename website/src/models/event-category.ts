import { Schema, model, models, type Model } from "mongoose";

export interface IEventCategory {
  name: string;
  description?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const eventCategorySchema = new Schema<IEventCategory>(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

export const EventCategory: Model<IEventCategory> =
  (models.EventCategory as Model<IEventCategory> | undefined) ??
  model<IEventCategory>("EventCategory", eventCategorySchema);
