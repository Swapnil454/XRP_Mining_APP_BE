import mongoose from "mongoose";

const withdrawSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    wallet: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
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
      default: Date.now,
      required: true,
    },
    _lastDashboardEdit: {
      type: Date,
      default: null,
    },
  },
  {
    collection: "withdrawhistory",
    timestamps: true,
  },
);

withdrawSchema.index({ email: 1, withdrawalDate: -1 });

const Withdraw =
  mongoose.models.Withdraw || mongoose.model("Withdraw", withdrawSchema);

export default Withdraw;
