import mongoose from "mongoose";

const multiplierHistorySchema = new mongoose.Schema(
  {
    multiplier: {
      type: Number,
      required: true,
    },
    startTime: {
      type: Date,
      required: true,
    },
    endTime: {
      type: Date,
      default: null,
    },
    earnedPoints: {
      type: Number,
      default: 0,
      required: true,
    },
    expectedPoints: {
      type: Number,
      default: 0,
      required: true,
    },
    duration: {
      type: Number,
      default: 0,
      required: true,
    },
    adWatched: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  {
    _id: true,
  },
);

const rewardSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    multiplier: {
      type: Number,
      default: 1,
      required: true,
    },
    status: {
      type: String,
      enum: ["mining", "claimed"],
      default: "mining",
      required: true,
    },
    miningStartTime: {
      type: Date,
      required: true,
    },
    currentMultiplierStartTime: {
      type: Date,
      required: true,
    },
    totalEarned: {
      type: Number,
      default: 0,
      required: true,
    },
    currentMiningPoints: {
      type: Number,
      default: 0,
      required: true,
    },
    selectedHour: {
      type: Number,
      required: true,
      enum: [1, 12],
    },
    selectedMiningPower: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    speed: {
      type: String,
      default: "1 KH/s",
      required: true,
      trim: true,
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
    baseRate: {
      type: Number,
      required: true,
    },
    adsWatchedCount: {
      type: Number,
      default: 0,
      required: true,
    },
    isPaidPlan: {
      type: Boolean,
      default: false,
      required: true,
    },
    dollarPlanPerSec: {
      type: Number,
      default: 0,
      required: true,
    },
    multiplierHistory: {
      type: [multiplierHistorySchema],
      default: [],
    },
    lastUpdated: {
      type: Date,
      default: Date.now,
      required: true,
    },
    claimDate: {
      type: Date,
      default: null,
    },
    createdDate: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    collection: "rewards",
    timestamps: true,
  },
);

rewardSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: { isActive: true },
  },
);
rewardSchema.index({ email: 1, createdAt: -1 });

const Reward = mongoose.models.Reward || mongoose.model("Reward", rewardSchema);

export default Reward;
