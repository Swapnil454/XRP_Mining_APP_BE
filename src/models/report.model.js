import mongoose from "mongoose";

const reportSchema = new mongoose.Schema(
  {
    ticketId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    issueType: {
      type: String,
      required: true,
      enum: ["bug", "payment", "account", "abuse", "other"],
      trim: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    priority: {
      type: String,
      enum: ["low", "medium", "high"],
      default: "medium",
    },
    status: {
      type: String,
      enum: ["pending", "in_review", "resolved"],
      default: "pending",
    },
    allowContact: {
      type: Boolean,
      default: false,
    },
    contactEmail: {
      type: String,
      default: null,
      trim: true,
      lowercase: true,
    },
    contactPhone: {
      type: String,
      default: null,
      trim: true,
    },
    evidenceUrls: {
      type: [String],
      default: [],
    },
    contextType: {
      type: String,
      enum: ["general", "ban_appeal"],
      default: "general",
    },
    banSnapshot: {
      bannedDate: {
        type: Date,
        default: null,
      },
      bannedReason: {
        type: String,
        default: "",
        trim: true,
      },
    },
  },
  {
    collection: "reports",
    timestamps: true,
    versionKey: false,
  },
);

const Report =
  mongoose.models.Report || mongoose.model("Report", reportSchema);

export default Report;
