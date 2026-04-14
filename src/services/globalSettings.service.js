import GlobalSetting from "../models/globalSetting.model.js";

const defaultDailyRewardValues = {
  Free: [0.0012, 0.001533, 0.0018667, 0.002, 0.0025333, 0.0030667, 0.0032],
};

const seedGlobalSettings = async () => {
  await GlobalSetting.findOneAndUpdate(
    { type: "RATE_VALUE" },
    {
      $set: {
        type: "RATE_VALUE",
        value: 1.35,
      },
      $unset: {
        title: 1,
        dailyRewardValues: 1,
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
      $unset: {
        value: 1,
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    },
  );
};

export const globalSettingsService = {
  seedGlobalSettings,
};
