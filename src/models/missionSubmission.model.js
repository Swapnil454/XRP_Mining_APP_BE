import mongoose from "mongoose";

const ALLOWED_STATUSES = ["inprocess", "verified", "withdrawn"];

const proofDataSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      default: null,
      trim: true,
    },
    proofLink: {
      type: String,
      default: null,
      trim: true,
    },
    imageUrls: {
      type: [String],
      default: [],
    },
  },
  { _id: false },
);

const missionSubmissionSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    missionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MissionCatalogue",
      required: true,
    },
    platform: {
      type: String,
      required: true,
      trim: true,
    },
    rewardXrp: {
      type: Number,
      required: true,
      min: 0,
    },
    proofData: {
      type: proofDataSchema,
      required: true,
    },
    status: {
      type: String,
      enum: ALLOWED_STATUSES,
      default: "inprocess",
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    withdrawalDate: {
      type: Date,
      default: null,
    },
    withdrawId: {
      type: String,
      default: null,
      trim: true,
    },
  },
  {
    collection: "missionsubmissions",
    timestamps: true,
  },
);

// Prevent duplicate active submissions for the same user+mission
missionSubmissionSchema.index(
  { email: 1, missionId: 1 },
  {
    name: "uniq_active_mission_submission",
    unique: true,
    partialFilterExpression: { isActive: true },
  },
);

missionSubmissionSchema.index({ email: 1, createdAt: -1 });
missionSubmissionSchema.index({ email: 1, status: 1, isActive: 1 });

const MissionSubmission =
  mongoose.models.MissionSubmission ||
  mongoose.model("MissionSubmission", missionSubmissionSchema);

export default MissionSubmission;
