import GlobalSetting from "../models/globalSetting.model.js";
import { FAQ_ITEMS, TERMS_AND_CONDITIONS_DATA } from "./termsAndFaqsData.js";
import { ABOUT_US_DATA } from "./aboutUsData.js";
import { MISSIONS_DATA } from "./missionsData.js";
import { OTHER_APPS_DATA } from "./otherAppsData.js";

const DEFAULT_GLOBAL_SETTING_CREATED_AT = new Date("2025-10-17T00:00:00.000Z");
const DEFAULT_BASE_DOLLAR_VALUE = 0.002;
const DEFAULT_XRP_DOLLAR_VALUE = 1.36;
const DEFAULT_REFERRAL_PERCENTAGE = 5;
const DEFAULT_SURPRISE_GIFT_USD_VALUE = 0.000034;
const DEFAULT_SURPRISE_GIFT_COOLDOWN_SECONDS = 60;
const DEFAULT_MIN_WITHDRAW_XRP = 1;
const DEFAULT_WITHDRAWAL_COOLDOWN_DAYS = 7;

const defaultDailyRewardValues = {
  Free: [0.0012, 0.001533, 0.0018667, 0.002, 0.0025333, 0.0030667, 0.0032],
};
const defaultSurpriseGiftConfig = {
  usdValue: DEFAULT_SURPRISE_GIFT_USD_VALUE,
  cooldownSeconds: DEFAULT_SURPRISE_GIFT_COOLDOWN_SECONDS,
};
const defaultWithdrawalConfig = {
  minWithdrawXrp: DEFAULT_MIN_WITHDRAW_XRP,
  cooldownDays: DEFAULT_WITHDRAWAL_COOLDOWN_DAYS,
};

const defaultAdIds = {
  platform: "android",
  bannerAds: ["ca-app-pub-6853173736846507/6788049051"],
  rewardedAds: ["ca-app-pub-6853173736846507/1717661562"],
  interstitialAds: ["ca-app-pub-6853173736846507/9338190774"],
};

const seedGlobalSettings = async () => {
  await GlobalSetting.findOneAndUpdate(
    { type: "BASE_DOLLAR_VALUE" },
    {
      $set: {
        type: "BASE_DOLLAR_VALUE",
        value: DEFAULT_BASE_DOLLAR_VALUE,
      },
      $setOnInsert: {
        createdAt: DEFAULT_GLOBAL_SETTING_CREATED_AT,
      },
      $unset: {
        title: 1,
        dailyRewardValues: 1,
        surpriseGiftConfig: 1,
        withdrawalConfig: 1,
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    },
  );

  await GlobalSetting.findOneAndUpdate(
    { type: "XRP_DOLLAR_VALUE" },
    {
      $set: {
        type: "XRP_DOLLAR_VALUE",
        value: DEFAULT_XRP_DOLLAR_VALUE,
      },
      $setOnInsert: {
        createdAt: DEFAULT_GLOBAL_SETTING_CREATED_AT,
      },
      $unset: {
        title: 1,
        dailyRewardValues: 1,
        surpriseGiftConfig: 1,
        withdrawalConfig: 1,
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    },
  );

  await GlobalSetting.findOneAndUpdate(
    { type: "REFERRAL_PERCENTAGE" },
    {
      $set: {
        type: "REFERRAL_PERCENTAGE",
        value: DEFAULT_REFERRAL_PERCENTAGE,
      },
      $setOnInsert: {
        createdAt: DEFAULT_GLOBAL_SETTING_CREATED_AT,
      },
      $unset: {
        title: 1,
        dailyRewardValues: 1,
        surpriseGiftConfig: 1,
        withdrawalConfig: 1,
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    },
  );

  await GlobalSetting.findOneAndUpdate(
    { type: "DAILY_REWARD_CONSTANTS" },
    {
      $set: {
        type: "DAILY_REWARD_CONSTANTS",
        title: "DailyRewardsConstantValues",
        dailyRewardValues: defaultDailyRewardValues,
      },
      $setOnInsert: {
        createdAt: DEFAULT_GLOBAL_SETTING_CREATED_AT,
      },
      $unset: {
        value: 1,
        surpriseGiftConfig: 1,
        withdrawalConfig: 1,
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    },
  );

  await GlobalSetting.findOneAndUpdate(
    { type: "SURPRISE_GIFT_CONFIG" },
    {
      $set: {
        type: "SURPRISE_GIFT_CONFIG",
        surpriseGiftConfig: defaultSurpriseGiftConfig,
      },
      $setOnInsert: {
        createdAt: DEFAULT_GLOBAL_SETTING_CREATED_AT,
      },
      $unset: {
        value: 1,
        title: 1,
        dailyRewardValues: 1,
        withdrawalConfig: 1,
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    },
  );

  await GlobalSetting.findOneAndUpdate(
    { type: "WITHDRAWAL_CONFIG" },
    {
      $set: {
        type: "WITHDRAWAL_CONFIG",
        withdrawalConfig: defaultWithdrawalConfig,
      },
      $setOnInsert: {
        createdAt: DEFAULT_GLOBAL_SETTING_CREATED_AT,
      },
      $unset: {
        value: 1,
        title: 1,
        dailyRewardValues: 1,
        surpriseGiftConfig: 1,
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    },
  );

  await GlobalSetting.deleteOne({ type: "RATE_VALUE" });

  let faqSetting = await GlobalSetting.findOne({ type: "FAQS" });
  if (!faqSetting) {
    faqSetting = new GlobalSetting({ type: "FAQS" });
  }
  faqSetting.faqs = FAQ_ITEMS;
  await faqSetting.save();

  let termsSetting = await GlobalSetting.findOne({ type: "TERMS_AND_CONDITIONS" });
  if (!termsSetting) {
    termsSetting = new GlobalSetting({ type: "TERMS_AND_CONDITIONS" });
  }
  termsSetting.termsAndConditions = TERMS_AND_CONDITIONS_DATA;
  await termsSetting.save();

  let aboutUsSetting = await GlobalSetting.findOne({ type: "ABOUT_US" });
  if (!aboutUsSetting) {
    aboutUsSetting = new GlobalSetting({ type: "ABOUT_US" });
  }
  aboutUsSetting.aboutUs = ABOUT_US_DATA;
  await aboutUsSetting.save();

  let missionsSetting = await GlobalSetting.findOne({ type: "MISSIONS" });
  if (!missionsSetting) {
    missionsSetting = new GlobalSetting({ type: "MISSIONS" });
  }
  missionsSetting.missions = MISSIONS_DATA;
  await missionsSetting.save();

  let adIdsSetting = await GlobalSetting.findOne({ type: "AD_IDS" });
  if (!adIdsSetting) {
    adIdsSetting = new GlobalSetting({ type: "AD_IDS" });
  }
  adIdsSetting.adIds = defaultAdIds;
  await adIdsSetting.save();

  let otherAppsSetting = await GlobalSetting.findOne({ type: "OTHER_APPS" });
  if (!otherAppsSetting) {
    otherAppsSetting = new GlobalSetting({ type: "OTHER_APPS" });
  }
  otherAppsSetting.otherApps = OTHER_APPS_DATA;
  await otherAppsSetting.save();
};

export const globalSettingsService = {
  seedGlobalSettings,
};
