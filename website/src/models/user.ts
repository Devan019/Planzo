import { Schema, deleteModel, model, models, type Model } from "mongoose";

export type UserRole = "user" |"admin";

export interface IUser {
  name: string;
  email: string;
  image?: string;
  passwordHash?: string;
  passwordResetTokenHash?: string | null;
  passwordResetExpiresAt?: Date | null;
  passwordChangedAt?: Date | null;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    image: {
      type: String,
      required: false,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: false,
    },
    passwordResetTokenHash: {
      type: String,
      required: false,
      default: undefined,
      index: true,
      sparse: true,
    },
    passwordResetExpiresAt: {
      type: Date,
      required: false,
      default: undefined,
    },
    passwordChangedAt: {
      type: Date,
      required: false,
      default: undefined,
    },
    role: {
      type: String,
      enum: ["user", "organizer", "admin"],
      default: "user",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

const existingUserModel = models.User as Model<IUser> | undefined;
if (
  existingUserModel &&
  (!existingUserModel.schema.path("image") ||
    !existingUserModel.schema.path("passwordResetTokenHash") ||
    !existingUserModel.schema.path("passwordResetExpiresAt") ||
    !existingUserModel.schema.path("passwordChangedAt"))
) {
  deleteModel("User");
}

export const User: Model<IUser> =
  (models.User as Model<IUser> | undefined) ?? model<IUser>("User", userSchema);
