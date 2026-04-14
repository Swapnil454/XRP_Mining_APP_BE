import mongoose from "mongoose";

const dailyRewardSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    day: {
      type: Number,
      required: true,
      min: 1,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    claimedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    status: {
      type: String,
      enum: ["claimed", "withdrawn", "expired"],
      default: "claimed",
      required: true,
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    withdrawalDate: {
      type: Date,
      default: null,
    },
  },
  {
    collection: "dailyrewards",
    timestamps: true,
  },
);

dailyRewardSchema.index({ email: 1, day: 1, status: 1, isActive: 1 });

const DailyReward =
  mongoose.models.DailyReward ||
  mongoose.model("DailyReward", dailyRewardSchema);

export default DailyReward;
