import mongoose from "mongoose";

const ALLOWED_PLATFORMS = ["X", "TELEGRAM", "YOUTUBE", "PLAYSTORE"];

const missionCatalogueSchema = new mongoose.Schema(
  {
    platform: {
      type: String,
      required: true,
      enum: ALLOWED_PLATFORMS,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    rewardXrp: {
      type: Number,
      required: true,
      min: 0,
    },
    deepLink: {
      type: String,
      required: true,
      trim: true,
    },
    iconUri: {
      type: String,
      required: true,
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
  },
  {
    collection: "missioncatalogue",
    timestamps: true,
  },
);

missionCatalogueSchema.index({ platform: 1, isActive: 1 });
missionCatalogueSchema.index({ isActive: 1, sortOrder: 1 });

const MissionCatalogue =
  mongoose.models.MissionCatalogue ||
  mongoose.model("MissionCatalogue", missionCatalogueSchema);

export default MissionCatalogue;
