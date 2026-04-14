import mongoose from "mongoose";

const supportedGlobalSettingTypes = ["RATE_VALUE", "DAILY_REWARD_CONSTANTS"];

const hasValidDailyRewardValues = (valueMap) =>
  valueMap instanceof Map &&
  valueMap.size > 0 &&
  Array.from(valueMap.values()).every(
    (values) =>
      Array.isArray(values) &&
      values.length > 0 &&
      values.every((item) => Number.isFinite(item)),
  );

const globalSettingSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
      unique: true,
      enum: supportedGlobalSettingTypes,
      trim: true,
      uppercase: true,
    },
    value: {
      type: Number,
      default: null,
      validate: {
        validator(value) {
          if (this.type === "RATE_VALUE") {
            return Number.isFinite(value);
          }

          return value === null || value === undefined;
        },
        message:
          "value is required only for RATE_VALUE and must be a valid number.",
      },
    },
    title: {
      type: String,
      default: null,
      trim: true,
      validate: {
        validator(value) {
          if (this.type === "DAILY_REWARD_CONSTANTS") {
            return typeof value === "string" && value.trim().length > 0;
          }

          return value === null || value === undefined;
        },
        message:
          "title is required only for DAILY_REWARD_CONSTANTS and must be non-empty.",
      },
    },
    dailyRewardValues: {
      type: Map,
      of: [Number],
      default: null,
      validate: {
        validator(valueMap) {
          if (this.type === "DAILY_REWARD_CONSTANTS") {
            return hasValidDailyRewardValues(valueMap);
          }

          return valueMap === null || valueMap === undefined;
        },
        message:
          "dailyRewardValues is required only for DAILY_REWARD_CONSTANTS and must contain numeric plan arrays.",
      },
    },
  },
  {
    collection: "globalSettings",
    timestamps: true,
    versionKey: false,
  },
);

const GlobalSetting =
  mongoose.models.GlobalSetting ||
  mongoose.model("GlobalSetting", globalSettingSchema);

export default GlobalSetting;
