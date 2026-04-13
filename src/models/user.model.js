import mongoose from "mongoose";

const activitySchema = new mongoose.Schema(
  {
    amount: {
      type: String,
      default: "+0.0000000000 XRP",
      trim: true,
    },
    id: {
      type: String,
      required: true,
      trim: true,
    },
    timeLabel: {
      type: String,
      default: "Just now",
      trim: true,
    },
    title: {
      type: String,
      default: "Welcome Bonus",
      trim: true,
    },
  },
  { _id: false },
);

const walletSchema = new mongoose.Schema(
  {
    address: {
      type: String,
      required: true,
      trim: true,
    },
    balance: {
      type: String,
      default: "0.0000000000 XRP",
      trim: true,
    },
    miningRate: {
      type: String,
      default: "0.0032 XRP/hour",
      trim: true,
    },
    totalEarnings: {
      type: String,
      default: "0.0000000000 XRP",
      trim: true,
    },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    uid: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    email: {
      type: String,
      default: null,
      trim: true,
      lowercase: true,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    displayName: {
      type: String,
      default: null,
      trim: true,
    },
    referralCode: {
      type: String,
      default: null,
      trim: true,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    photoURL: {
      type: String,
      default: null,
      trim: true,
    },
    providerIds: {
      type: [String],
      default: ["password"],
    },
    createdAt: {
      type: String,
      required: true,
    },
    updatedAt: {
      type: String,
      required: true,
    },
    lastLoginAt: {
      type: String,
      required: true,
    },
    wallet: {
      type: walletSchema,
      required: true,
    },
    activity: {
      type: [activitySchema],
      default: [],
    },
  },
  {
    collection: "users",
    versionKey: false,
  },
);

const User = mongoose.models.User || mongoose.model("User", userSchema);

export default User;
