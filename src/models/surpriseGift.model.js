import mongoose from "mongoose";

const surpriseGiftSchema = new mongoose.Schema(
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
    collection: "surprisegifts",
    timestamps: true,
  },
);

surpriseGiftSchema.index({ email: 1, claimedAt: -1 });

const SurpriseGift =
  mongoose.models.SurpriseGift ||
  mongoose.model("SurpriseGift", surpriseGiftSchema);

export default SurpriseGift;
