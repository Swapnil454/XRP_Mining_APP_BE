import mongoose from "mongoose";

const ALLOWED_MULTIPLIERS = [1, 2, 4, 8, 10, 15, 20, 25];
const TIMESTAMP_DRIFT_MS = 1000;
const nowWithDrift = () => Date.now() + TIMESTAMP_DRIFT_MS;

const multiplierHistorySchema = new mongoose.Schema(
  {
    multiplier: {
      type: Number,
      required: true,
      enum: ALLOWED_MULTIPLIERS,
    },
    startTime: {
      type: Date,
      required: true,
    },
    endTime: {
      type: Date,
      default: null,
      validate: {
        validator(value) {
          if (value === null || value === undefined) {
            return true;
          }

          if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
            return false;
          }

          if (
            !(this.startTime instanceof Date) ||
            Number.isNaN(this.startTime.getTime())
          ) {
            return false;
          }

          return (
            value.getTime() + TIMESTAMP_DRIFT_MS >= this.startTime.getTime()
          );
        },
        message:
          "multiplierHistory.endTime must be greater than or equal to startTime.",
      },
    },
    earnedPoints: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
    },
    expectedPoints: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
    },
    duration: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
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
    },
    multiplier: {
      type: Number,
      default: 1,
      required: true,
      enum: ALLOWED_MULTIPLIERS,
    },
    status: {
      type: String,
      enum: ["mining", "claimed", "withdrawn"],
      default: "mining",
      required: true,
    },
    miningStartTime: {
      type: Date,
      required: true,
      validate: {
        validator(value) {
          if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
            return false;
          }

          return value.getTime() <= nowWithDrift();
        },
        message: "miningStartTime cannot be in the future.",
      },
    },
    currentMultiplierStartTime: {
      type: Date,
      required: true,
      validate: {
        validator(value) {
          if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
            return false;
          }

          if (value.getTime() > nowWithDrift()) {
            return false;
          }

          if (
            this.miningStartTime instanceof Date &&
            !Number.isNaN(this.miningStartTime.getTime())
          ) {
            return (
              value.getTime() + TIMESTAMP_DRIFT_MS >=
              this.miningStartTime.getTime()
            );
          }

          return true;
        },
        message:
          "currentMultiplierStartTime must be >= miningStartTime and cannot be in the future.",
      },
    },
    totalEarned: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
    },
    currentMiningPoints: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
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

rewardSchema.pre("validate", function validateRewardTimeline(next) {
  const miningStartTime = this.miningStartTime;
  const currentMultiplierStartTime = this.currentMultiplierStartTime;

  if (
    !(miningStartTime instanceof Date) ||
    Number.isNaN(miningStartTime.getTime())
  ) {
    return next();
  }

  if (
    !(currentMultiplierStartTime instanceof Date) ||
    Number.isNaN(currentMultiplierStartTime.getTime())
  ) {
    return next();
  }

  const miningStartMs = miningStartTime.getTime();
  const currentMultiplierMs = currentMultiplierStartTime.getTime();

  if (currentMultiplierMs + TIMESTAMP_DRIFT_MS < miningStartMs) {
    this.invalidate(
      "currentMultiplierStartTime",
      "currentMultiplierStartTime must be greater than or equal to miningStartTime.",
    );
  }

  const history = Array.isArray(this.multiplierHistory)
    ? this.multiplierHistory
    : [];
  if (history.length === 0) {
    this.invalidate(
      "multiplierHistory",
      "multiplierHistory must contain at least one entry.",
    );
    return next();
  }

  const firstStartTime = history[0]?.startTime;
  if (
    firstStartTime instanceof Date &&
    !Number.isNaN(firstStartTime.getTime())
  ) {
    if (
      Math.abs(firstStartTime.getTime() - miningStartMs) > TIMESTAMP_DRIFT_MS
    ) {
      this.invalidate(
        "miningStartTime",
        "miningStartTime must match the first multiplier history startTime.",
      );
    }
  }

  let openEntryCount = 0;
  let previousStartMs = null;
  let previousEndMs = null;

  history.forEach((entry, index) => {
    const startTime = entry?.startTime;
    const endTime = entry?.endTime;

    if (!(startTime instanceof Date) || Number.isNaN(startTime.getTime())) {
      this.invalidate(
        `multiplierHistory.${index}.startTime`,
        "multiplierHistory entry must have a valid startTime.",
      );
      return;
    }

    const startMs = startTime.getTime();
    if (startMs + TIMESTAMP_DRIFT_MS < miningStartMs) {
      this.invalidate(
        `multiplierHistory.${index}.startTime`,
        "multiplierHistory startTime cannot be before miningStartTime.",
      );
    }

    if (startMs > nowWithDrift()) {
      this.invalidate(
        `multiplierHistory.${index}.startTime`,
        "multiplierHistory startTime cannot be in the future.",
      );
    }

    if (
      previousStartMs !== null &&
      startMs + TIMESTAMP_DRIFT_MS < previousStartMs
    ) {
      this.invalidate(
        `multiplierHistory.${index}.startTime`,
        "multiplierHistory startTime must be monotonic.",
      );
    }

    if (
      previousEndMs !== null &&
      startMs + TIMESTAMP_DRIFT_MS < previousEndMs
    ) {
      this.invalidate(
        `multiplierHistory.${index}.startTime`,
        "multiplierHistory entries cannot overlap.",
      );
    }

    if (endTime === null || endTime === undefined) {
      openEntryCount += 1;
    } else if (!(endTime instanceof Date) || Number.isNaN(endTime.getTime())) {
      this.invalidate(
        `multiplierHistory.${index}.endTime`,
        "multiplierHistory endTime must be a valid date.",
      );
    } else {
      previousEndMs = endTime.getTime();
    }

    previousStartMs = startMs;
  });

  if (openEntryCount > 1) {
    this.invalidate(
      "multiplierHistory",
      "Only one multiplierHistory entry can remain open.",
    );
  }

  if (this.status === "mining" && this.isActive && openEntryCount !== 1) {
    this.invalidate(
      "multiplierHistory",
      "Active mining session must have exactly one open multiplierHistory entry.",
    );
  }

  if (this.status === "claimed" && openEntryCount !== 0) {
    this.invalidate(
      "multiplierHistory",
      "Claimed mining session cannot contain an open multiplierHistory entry.",
    );
  }

  next();
});

const Reward = mongoose.models.Reward || mongoose.model("Reward", rewardSchema);

export default Reward;
