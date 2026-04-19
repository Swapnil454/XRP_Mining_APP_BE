import DailyReward from "../models/dailyReward.model.js";
import GlobalSetting from "../models/globalSetting.model.js";
import { ApiError } from "../utils/ApiError.js";
import { buildPagination, parsePaginationQuery } from "../utils/pagination.js";
import { loadDollarRateConfig } from "./rateConfig.service.js";
import { userService } from "./user.service.js";

const DAILY_REWARD_CONSTANTS_TYPE = "DAILY_REWARD_CONSTANTS";
const DEFAULT_PLAN = "Free";
const XRP_DECIMALS = 10;
const DAILY_REWARD_CYCLE_DAYS = 7;
const ONE_DAY_IN_MS = 24 * 60 * 60 * 1000;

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
  const [rateConfig, rewardConstants] = await Promise.all([
    loadDollarRateConfig(),
    GlobalSetting.findOne({ type: DAILY_REWARD_CONSTANTS_TYPE }),
  ]);

  if (!rewardConstants) {
    throw new ApiError(404, "DAILY_REWARD_CONSTANTS global setting not found.");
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
    xrpDollarValue: Number(rateConfig.xrpDollarValue),
    planValues: planValues.map((item) => Number(item)),
  };
};

const toXrpAmount = (usdAmount, xrpDollarValue) =>
  Number((usdAmount / xrpDollarValue).toFixed(XRP_DECIMALS));

const toValidDate = (value) => {
  const parsed = value instanceof Date ? value : new Date(value);

  if (!(parsed instanceof Date) || Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed;
};

const buildClaimState = ({ latestClaim, cycleDays, now = new Date() }) => {
  const normalizedNow = toValidDate(now) || new Date();
  const normalizedCycleDays =
    Number.isInteger(cycleDays) && cycleDays > 0 ? cycleDays : DAILY_REWARD_CYCLE_DAYS;

  if (!latestClaim) {
    return {
      currentStreak: 0,
      nextClaimDay: 1,
      lastClaimAt: null,
      claimedDaysInCurrentCycle: [],
      isInCooldownWindow: false,
      canClaimNow: true,
      hasMissedWindow: false,
      completedCycle: false,
    };
  }

  const claimedAt = toValidDate(latestClaim.claimedAt);

  if (!claimedAt) {
    return {
      currentStreak: 0,
      nextClaimDay: 1,
      lastClaimAt: null,
      claimedDaysInCurrentCycle: [],
      isInCooldownWindow: false,
      canClaimNow: true,
      hasMissedWindow: false,
      completedCycle: false,
    };
  }

  const elapsedMs = normalizedNow.getTime() - claimedAt.getTime();
  const elapsedSafe = Math.max(0, elapsedMs);
  const hasMissedWindow = elapsedSafe > ONE_DAY_IN_MS;
  const isInCooldownWindow = elapsedSafe < ONE_DAY_IN_MS;
  const canClaimNow = !isInCooldownWindow;

  if (hasMissedWindow) {
    return {
      currentStreak: 0,
      nextClaimDay: 1,
      lastClaimAt: claimedAt,
      claimedDaysInCurrentCycle: [],
      isInCooldownWindow,
      canClaimNow,
      hasMissedWindow,
      completedCycle: false,
    };
  }

  const latestDay = Number(latestClaim.day);
  const boundedCurrentStreak = Number.isInteger(latestDay)
    ? Math.min(Math.max(latestDay, 1), normalizedCycleDays)
    : 0;
  const completedCycle = boundedCurrentStreak === normalizedCycleDays;
  const nextClaimDay = completedCycle ? 1 : boundedCurrentStreak + 1;
  const claimedDaysInCurrentCycle =
    boundedCurrentStreak > 0 ? Array.from({ length: boundedCurrentStreak }, (_, index) => index + 1) : [];

  return {
    currentStreak: boundedCurrentStreak,
    nextClaimDay,
    lastClaimAt: claimedAt,
    claimedDaysInCurrentCycle,
    isInCooldownWindow,
    canClaimNow,
    hasMissedWindow,
    completedCycle,
  };
};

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

  const latestClaim = await DailyReward.findOne({
    email: resolvedEmail,
    status: "claimed",
  })
    .sort({ claimedAt: -1, createdAt: -1 })
    .lean();

  const claimState = buildClaimState({
    latestClaim,
    cycleDays: rewardInputs.planValues.length,
  });

  if (!claimState.canClaimNow && claimState.lastClaimAt) {
    const nextClaimAt = new Date(claimState.lastClaimAt.getTime() + ONE_DAY_IN_MS);

    throw new ApiError(
      409,
      `Daily reward already claimed in the last 24 hours. Next claim is available after ${nextClaimAt.toISOString()}.`,
    );
  }

  if (parsedDay !== claimState.nextClaimDay) {
    throw new ApiError(
      400,
      `Invalid claim day. Expected day ${claimState.nextClaimDay}, received day ${parsedDay}.`,
    );
  }

  const usdAmount = rewardInputs.planValues[parsedDay - 1];
  const xrpAmount = toXrpAmount(usdAmount, rewardInputs.xrpDollarValue);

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
      rateValue: rewardInputs.xrpDollarValue,
      xrpDollarValue: rewardInputs.xrpDollarValue,
      xrpAmount,
    },
  };
};

const getMyDailyRewards = async ({ uid, email, page, limit }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });
  const paginationInput = parsePaginationQuery({ page, limit });
  const match = { email: resolvedEmail };

  const [totalItems, rewards] = await Promise.all([
    DailyReward.countDocuments(match),
    DailyReward.find(match)
      .sort({ claimedAt: -1 })
      .skip(paginationInput.skip)
      .limit(paginationInput.limit)
      .lean(),
  ]);

  return {
    items: rewards,
    pagination: buildPagination({
      page: paginationInput.page,
      limit: paginationInput.limit,
      totalItems,
    }),
  };
};

const getDailyRewardConfig = async ({ uid, email, plan = DEFAULT_PLAN } = {}) => {
  const resolvedPlan = typeof plan === "string" && plan.trim() ? plan.trim() : DEFAULT_PLAN;
  const rewardInputs = await loadDailyRewardInputs(resolvedPlan);
  const cycleDays = rewardInputs.planValues.length;
  const resolvedEmail = await resolveUserEmail({ uid, email });

  const latestClaim = await DailyReward.findOne({
    email: resolvedEmail,
    status: "claimed",
  })
    .sort({ claimedAt: -1, createdAt: -1 })
    .lean();

  const claimState = buildClaimState({
    latestClaim,
    cycleDays,
  });

  const rewards = rewardInputs.planValues.map((usdAmount, index) => {
    const dayNumber = index + 1;
    const isClaimedInCurrentCycle = claimState.claimedDaysInCurrentCycle.includes(dayNumber);
    const isUnlocked = claimState.canClaimNow && dayNumber === claimState.nextClaimDay;

    return {
      day: dayNumber,
      usdAmount,
      xrpAmount: toXrpAmount(usdAmount, rewardInputs.xrpDollarValue),
      isLocked: !isUnlocked,
      isUnlocked,
      isClaimedInCurrentCycle,
    };
  });

  return {
    plan: resolvedPlan,
    rateValue: rewardInputs.xrpDollarValue,
    xrpDollarValue: rewardInputs.xrpDollarValue,
    currentStreak: claimState.currentStreak,
    nextClaimDay: claimState.nextClaimDay,
    lastClaimAt: claimState.lastClaimAt,
    rewards,
  };
};

export const dailyRewardService = {
  claimDailyReward,
  getMyDailyRewards,
  getDailyRewardConfig,
};
