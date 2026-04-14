import DailyReward from "../models/dailyReward.model.js";
import GlobalSetting from "../models/globalSetting.model.js";
import { userService } from "./user.service.js";
import { ApiError } from "../utils/ApiError.js";

const RATE_VALUE_TYPE = "RATE_VALUE";
const DAILY_REWARD_CONSTANTS_TYPE = "DAILY_REWARD_CONSTANTS";
const DEFAULT_PLAN = "Free";
const XRP_DECIMALS = 10;

const normalizePlanValues = (dailyRewardValues, plan) => {
  if (!dailyRewardValues) {
    return null;
  }

  if (dailyRewardValues instanceof Map) {
    return dailyRewardValues.get(plan) || null;
  }

  if (typeof dailyRewardValues === "object") {
    return dailyRewardValues[plan] || null;
  }

  return null;
};

const resolveUserEmail = async ({ uid, email }) => {
  const normalizedEmail =
    typeof email === "string" ? email.trim().toLowerCase() : "";

  if (normalizedEmail) {
    return normalizedEmail;
  }

  if (uid) {
    const userProfile = await userService.getUserByUid(uid);
    const profileEmail =
      typeof userProfile?.email === "string"
        ? userProfile.email.trim().toLowerCase()
        : "";

    if (profileEmail) {
      return profileEmail;
    }
  }

  throw new ApiError(
    400,
    "Email is required to create a daily reward claim for this user.",
  );
};

const loadDailyRewardInputs = async (plan) => {
  const [rateSetting, rewardConstants] = await Promise.all([
    GlobalSetting.findOne({ type: RATE_VALUE_TYPE }),
    GlobalSetting.findOne({ type: DAILY_REWARD_CONSTANTS_TYPE }),
  ]);

  if (!rateSetting) {
    throw new ApiError(404, "RATE_VALUE global setting not found.");
  }

  if (!rewardConstants) {
    throw new ApiError(404, "DAILY_REWARD_CONSTANTS global setting not found.");
  }

  const rateValue = Number(rateSetting.value);

  if (!Number.isFinite(rateValue) || rateValue <= 0) {
    throw new ApiError(400, "RATE_VALUE must be a valid number greater than zero.");
  }

  const planValues = normalizePlanValues(rewardConstants.dailyRewardValues, plan);

  if (!Array.isArray(planValues) || planValues.length === 0) {
    throw new ApiError(
      404,
      `Daily reward constants not configured for plan: ${plan}.`,
    );
  }

  if (!planValues.every((item) => Number.isFinite(Number(item)))) {
    throw new ApiError(400, `Invalid daily reward values configured for plan: ${plan}.`);
  }

  return {
    rateValue,
    planValues: planValues.map((item) => Number(item)),
  };
};

const toXrpAmount = (usdAmount, rateValue) =>
  Number((usdAmount / rateValue).toFixed(XRP_DECIMALS));

const claimDailyReward = async ({ uid, email, day, plan = DEFAULT_PLAN }) => {
  const parsedDay = Number(day);

  if (!Number.isInteger(parsedDay) || parsedDay < 1) {
    throw new ApiError(400, "day must be a positive integer.");
  }

  const resolvedPlan = typeof plan === "string" && plan.trim() ? plan.trim() : DEFAULT_PLAN;
  const [resolvedEmail, rewardInputs] = await Promise.all([
    resolveUserEmail({ uid, email }),
    loadDailyRewardInputs(resolvedPlan),
  ]);

  if (parsedDay > rewardInputs.planValues.length) {
    throw new ApiError(
      400,
      `day must be between 1 and ${rewardInputs.planValues.length} for plan ${resolvedPlan}.`,
    );
  }

  const activeClaim = await DailyReward.findOne({
    email: resolvedEmail,
    day: parsedDay,
    status: "claimed",
    isActive: true,
  });

  if (activeClaim) {
    throw new ApiError(
      409,
      `Daily reward for day ${parsedDay} is already claimed and active for ${resolvedEmail}.`,
    );
  }

  const usdAmount = rewardInputs.planValues[parsedDay - 1];
  const xrpAmount = toXrpAmount(usdAmount, rewardInputs.rateValue);

  const dailyReward = await DailyReward.create({
    email: resolvedEmail,
    day: parsedDay,
    amount: xrpAmount,
    status: "claimed",
    isActive: true,
    withdrawalDate: null,
  });

  return {
    dailyReward,
    calculation: {
      plan: resolvedPlan,
      day: parsedDay,
      usdAmount,
      rateValue: rewardInputs.rateValue,
      xrpAmount,
    },
  };
};

const getMyDailyRewards = async ({ uid, email }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });

  return DailyReward.find({ email: resolvedEmail }).sort({ claimedAt: -1 }).lean();
};

const getDailyRewardConfig = async ({ plan = DEFAULT_PLAN } = {}) => {
  const resolvedPlan = typeof plan === "string" && plan.trim() ? plan.trim() : DEFAULT_PLAN;
  const rewardInputs = await loadDailyRewardInputs(resolvedPlan);

  const rewards = rewardInputs.planValues.map((usdAmount, index) => ({
    day: index + 1,
    usdAmount,
    xrpAmount: toXrpAmount(usdAmount, rewardInputs.rateValue),
  }));

  return {
    plan: resolvedPlan,
    rateValue: rewardInputs.rateValue,
    rewards,
  };
};

export const dailyRewardService = {
  claimDailyReward,
  getMyDailyRewards,
  getDailyRewardConfig,
};
