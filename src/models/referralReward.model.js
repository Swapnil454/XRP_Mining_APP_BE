import mongoose from "mongoose";

const referralRewardSchema = new mongoose.Schema(
  {
    claimDate: {
      type: Date,
      required: true,
    },
    referrer: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    invitee: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    reward: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      default: "claimed",
      enum: ["claimed", "withdrawn"],
      required: true,
    },
    selectedHour: {
      type: Number,
      required: true,
      enum: [1, 12],
    },
    multiplier: {
      type: Number,
      required: true,
    },
    miningStartTime: {
      type: Date,
      required: true,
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
    wallet: {
      type: String,
      default: null,
    },
    withdrawId: {
      type: String,
      default: null,
      trim: true,
    },
  },
  {
    collection: "referralrewards",
    timestamps: true,
  },
);

referralRewardSchema.index({ invitee: 1, miningStartTime: 1 }, { unique: true });
referralRewardSchema.index({ referrer: 1, createdAt: -1 });

const ReferralReward =
  mongoose.models.ReferralReward ||
  mongoose.model("ReferralReward", referralRewardSchema);

export default ReferralReward;
