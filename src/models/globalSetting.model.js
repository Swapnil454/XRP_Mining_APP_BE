import mongoose from "mongoose";

const supportedGlobalSettingTypes = [
  "BASE_DOLLAR_VALUE",
  "XRP_DOLLAR_VALUE",
  "DAILY_REWARD_CONSTANTS",
  "SURPRISE_GIFT_CONFIG",
  "WITHDRAWAL_CONFIG",
  "FAQS",
  "TERMS_AND_CONDITIONS",
  "ABOUT_US",
  "MISSIONS",
  "AD_IDS",
  "REFERRAL_PERCENTAGE",
  "OTHER_APPS",
];

const hasValidDailyRewardValues = (valueMap) =>
  valueMap instanceof Map &&
  valueMap.size > 0 &&
  Array.from(valueMap.values()).every(
    (values) =>
      Array.isArray(values) &&
      values.length > 0 &&
      values.every((item) => Number.isFinite(item)),
  );

const hasValidFaqs = (value) => {
  if (!Array.isArray(value)) return false;
  return value.every(
    (faq) =>
      typeof faq === "object" &&
      typeof faq.id === "string" &&
      typeof faq.category === "string" &&
      typeof faq.question === "string" &&
      typeof faq.answer === "string",
  );
};

const hasValidTermsAndConditions = (value) => {
  if (!Array.isArray(value)) return false;
  return value.every(
    (page) =>
      typeof page === "object" &&
      typeof page.id === "string" &&
      typeof page.label === "string" &&
      typeof page.title === "string" &&
      typeof page.subtitle === "string" &&
      Array.isArray(page.sections) &&
      page.sections.every(
        (section) =>
          typeof section === "object" &&
          typeof section.id === "string" &&
          typeof section.title === "string" &&
          Array.isArray(section.body) &&
          section.body.every((p) => typeof p === "string"),
      ),
  );
};

const hasValidAboutUs = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return (
    typeof value.appName === "string" &&
    typeof value.version === "string" &&
    typeof value.whoWeAre === "string" &&
    typeof value.ourMission === "string" &&
    typeof value.contact === "string"
  );
};

const hasValidMissions = (value) => {
  if (!Array.isArray(value)) return false;
  return value.every(
    (mission) =>
      typeof mission === "object" &&
      typeof mission.platform === "string" &&
      typeof mission.title === "string" &&
      typeof mission.description === "string" &&
      typeof mission.rewardUsd === "number" &&
      mission.rewardUsd >= 0 &&
      typeof mission.deepLink === "string" &&
      typeof mission.iconUri === "string" &&
      typeof mission.isActive === "boolean" &&
      typeof mission.sortOrder === "number"
  );
};

const hasValidAdIds = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return (
    typeof value.platform === "string" &&
    Array.isArray(value.bannerAds) &&
    Array.isArray(value.rewardedAds) &&
    Array.isArray(value.interstitialAds)
  );
};

const hasValidOtherApps = (value) => {
  if (!Array.isArray(value)) return false;
  return value.every(
    (app) =>
      typeof app === "object" &&
      typeof app.id === "string" &&
      typeof app.name === "string" &&
      typeof app.tagline === "string" &&
      typeof app.description === "string" &&
      typeof app.link === "string" &&
      typeof app.icon === "string" &&
      Array.isArray(app.gradient) &&
      app.gradient.length === 2 &&
      typeof app.gradient[0] === "string" &&
      typeof app.gradient[1] === "string" &&
      typeof app.accentColor === "string" &&
      typeof app.badge === "string" &&
      typeof app.comingSoon === "boolean" &&
      typeof app.isActive === "boolean"
  );
};

const hasValidSurpriseGiftConfig = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const usdValue = Number(
    value.usdValue !== undefined && value.usdValue !== null
      ? value.usdValue
      : value.amount,
  );
  const cooldownSeconds = Number(value.cooldownSeconds);

  return (
    Number.isFinite(usdValue) &&
    usdValue > 0 &&
    Number.isInteger(cooldownSeconds) &&
    cooldownSeconds >= 0
  );
};

const hasValidWithdrawalConfig = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const minWithdrawXrp = Number(value.minWithdrawXrp);
  const cooldownDays = Number(value.cooldownDays);

  return (
    Number.isFinite(minWithdrawXrp) &&
    minWithdrawXrp > 0 &&
    Number.isInteger(cooldownDays) &&
    cooldownDays >= 1
  );
};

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
      validate: {
        validator(value) {
          if (
            this.type === "BASE_DOLLAR_VALUE" ||
            this.type === "XRP_DOLLAR_VALUE" ||
            this.type === "REFERRAL_PERCENTAGE"
          ) {
            if (this.type === "REFERRAL_PERCENTAGE") {
              return Number.isFinite(value) && value >= 0 && value <= 100;
            }
            return Number.isFinite(value);
          }

          return value === null || value === undefined;
        },
        message:
          "value is required only for BASE_DOLLAR_VALUE, XRP_DOLLAR_VALUE, and REFERRAL_PERCENTAGE (0 to 100).",
      },
    },
    title: {
      type: String,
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
    surpriseGiftConfig: {
      type: mongoose.Schema.Types.Mixed,
      validate: {
        validator(value) {
          if (this.type === "SURPRISE_GIFT_CONFIG") {
            return hasValidSurpriseGiftConfig(value);
          }

          return value === null || value === undefined;
        },
        message:
          "surpriseGiftConfig is required only for SURPRISE_GIFT_CONFIG and must contain { usdValue > 0, cooldownSeconds >= 0 } (legacy amount is still accepted).",
      },
    },
    withdrawalConfig: {
      type: mongoose.Schema.Types.Mixed,
      validate: {
        validator(value) {
          if (this.type === "WITHDRAWAL_CONFIG") {
            return hasValidWithdrawalConfig(value);
          }

          return value === null || value === undefined;
        },
        message:
          "withdrawalConfig is required only for WITHDRAWAL_CONFIG and must contain { minWithdrawXrp > 0, cooldownDays >= 1 }.",
      },
    },
    faqs: {
      type: mongoose.Schema.Types.Mixed,
      validate: {
        validator(value) {
          if (this.type === "FAQS") {
            return hasValidFaqs(value);
          }

          return value === null || value === undefined;
        },
        message:
          "faqs is required only for FAQS and must be an array of objects with id, category, question, and answer strings.",
      },
    },
    termsAndConditions: {
      type: mongoose.Schema.Types.Mixed,
      validate: {
        validator(value) {
          if (this.type === "TERMS_AND_CONDITIONS") {
            return hasValidTermsAndConditions(value);
          }

          return value === null || value === undefined;
        },
        message:
          "termsAndConditions is required only for TERMS_AND_CONDITIONS and must be an array of page objects with id, label, title, subtitle, and sections.",
      },
    },
    aboutUs: {
      type: mongoose.Schema.Types.Mixed,
      validate: {
        validator(value) {
          if (this.type === "ABOUT_US") {
            return hasValidAboutUs(value);
          }

          return value === null || value === undefined;
        },
        message:
          "aboutUs is required only for ABOUT_US and must contain appName, version, whoWeAre, ourMission, and contact strings.",
      },
    },
    missions: {
      type: mongoose.Schema.Types.Mixed,
      validate: {
        validator(value) {
          if (this.type === "MISSIONS") {
            return hasValidMissions(value);
          }

          return value === null || value === undefined;
        },
        message:
          "missions is required only for MISSIONS and must be an array of valid mission objects with rewardUsd.",
      },
    },
    adIds: {
      type: mongoose.Schema.Types.Mixed,
      validate: {
        validator(value) {
          if (this.type === "AD_IDS") {
            return hasValidAdIds(value);
          }

          return value === null || value === undefined;
        },
        message:
          "adIds is required only for AD_IDS and must contain platform, bannerAds, rewardedAds, interstitialAds arrays.",
      },
    },
    otherApps: {
      type: mongoose.Schema.Types.Mixed,
      validate: {
        validator(value) {
          if (this.type === "OTHER_APPS") {
            return hasValidOtherApps(value);
          }

          return value === null || value === undefined;
        },
        message: "otherApps is required only for OTHER_APPS and must follow the correct schema.",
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
