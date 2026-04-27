import DailyReward from "../models/dailyReward.model.js";
import GlobalSetting from "../models/globalSetting.model.js";
import Reward from "../models/reward.model.js";
import { ApiError } from "../utils/ApiError.js";
import { buildPagination, parsePaginationQuery } from "../utils/pagination.js";
import { loadDollarRateConfig } from "./rateConfig.service.js";
import { userService } from "./user.service.js";

const DAILY_REWARD_CONSTANTS_TYPE = "DAILY_REWARD_CONSTANTS";
const DEFAULT_PLAN = "Free";
const XRP_DECIMALS = 10;
const DAILY_REWARD_CYCLE_DAYS = 7;
const ONE_DAY_IN_MS = 24 * 60 * 60 * 1000;
const DAILY_REWARD_HISTORICAL_STATUSES = ["claimed", "withdrawn"];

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

const getUtcDayStartMs = (date) =>
  Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

const toUtcDateKey = (date) => {
  const normalized = toValidDate(date);
  if (!normalized) {
    return null;
  }

  return normalized.toISOString().slice(0, 10);
};

const getNextUtcMidnight = (date) => {
  const normalized = toValidDate(date) || new Date();
  return new Date(getUtcDayStartMs(normalized) + ONE_DAY_IN_MS);
};

const getCurrentUtcDayWindow = (date = new Date()) => {
  const normalized = toValidDate(date) || new Date();
  const startMs = getUtcDayStartMs(normalized);

  return {
    start: new Date(startMs),
    end: new Date(startMs + ONE_DAY_IN_MS),
  };
};

const getUtcDayDiff = (from, to) => {
  const normalizedFrom = toValidDate(from);
  const normalizedTo = toValidDate(to);

  if (!normalizedFrom || !normalizedTo) {
    return 0;
  }

  const fromStart = getUtcDayStartMs(normalizedFrom);
  const toStart = getUtcDayStartMs(normalizedTo);

  return Math.floor((toStart - fromStart) / ONE_DAY_IN_MS);
};

const hasStartedMiningToday = async ({ email, now = new Date() }) => {
  const { start, end } = getCurrentUtcDayWindow(now);

  const existingMiningSession = await Reward.exists({
    email,
    miningStartTime: {
      $gte: start,
      $lt: end,
    },
  });

  return Boolean(existingMiningSession);
};

const assertMiningStartedToday = async ({ email, now = new Date() }) => {
  const startedMiningToday = await hasStartedMiningToday({ email, now });

  if (!startedMiningToday) {
    throw new ApiError(
      403,
      "Start mining today to unlock this daily reward.",
      null,
      "MINING_START_REQUIRED",
      {
        hasStartedMiningToday: false,
        rewardUnlockRequirement: "start_mining_today",
        timezone: "UTC",
      },
    );
  }

  return true;
};

const buildInitialClaimState = () => ({
  currentStreak: 0,
  nextClaimDay: 1,
  lastClaimAt: null,
  claimedDaysInCurrentCycle: [],
  isInCooldownWindow: false,
  canClaimNow: true,
  hasMissedWindow: false,
  completedCycle: false,
  nextClaimAt: null,
  remainingMs: 0,
});

const buildStrictStreakState = ({ claims, cycleDays }) => {
  const normalizedCycleDays =
    Number.isInteger(cycleDays) && cycleDays > 0
      ? cycleDays
      : DAILY_REWARD_CYCLE_DAYS;

  if (!Array.isArray(claims) || claims.length === 0) {
    return {
      currentStreak: 0,
      nextClaimDay: 1,
      claimedDaysInCurrentCycle: [],
      completedCycle: false,
    };
  }

  const latestClaim = claims[0];
  const latestDay = Number(latestClaim?.day);

  if (
    !Number.isInteger(latestDay) ||
    latestDay < 1 ||
    latestDay > normalizedCycleDays
  ) {
    return {
      currentStreak: 0,
      nextClaimDay: 1,
      claimedDaysInCurrentCycle: [],
      completedCycle: false,
    };
  }

  let expectedDay = latestDay;
  const validatedDays = [];
  let previousClaim = null;

  for (const claim of claims) {
    const claimDay = Number(claim?.day);
    const claimedAt = toValidDate(claim?.claimedAt);

    if (
      !Number.isInteger(claimDay) ||
      !claimedAt ||
      claimDay !== expectedDay
    ) {
      break;
    }

    if (previousClaim) {
      const utcDayDiff = getUtcDayDiff(claimedAt, previousClaim.claimedAt);
      if (utcDayDiff !== 1) {
        break;
      }
    }

    validatedDays.unshift(claimDay);
    previousClaim = {
      claimedAt,
      day: claimDay,
    };

    if (expectedDay === 1) {
      break;
    }

    expectedDay -= 1;
  }

  if (validatedDays.length !== latestDay) {
    return {
      currentStreak: 0,
      nextClaimDay: 1,
      claimedDaysInCurrentCycle: [],
      completedCycle: false,
    };
  }

  const currentStreak = validatedDays.length;
  const completedCycle = latestDay === normalizedCycleDays;

  return {
    currentStreak,
    nextClaimDay: completedCycle ? 1 : latestDay + 1,
    claimedDaysInCurrentCycle: validatedDays,
    completedCycle,
  };
};

const buildClaimState = ({ claims, cycleDays, now = new Date() }) => {
  const normalizedNow = toValidDate(now) || new Date();
  const normalizedCycleDays =
    Number.isInteger(cycleDays) && cycleDays > 0 ? cycleDays : DAILY_REWARD_CYCLE_DAYS;
  const latestClaim = Array.isArray(claims) && claims.length > 0 ? claims[0] : null;

  if (!latestClaim) {
    return buildInitialClaimState();
  }

  const claimedAt = toValidDate(latestClaim.claimedAt);

  if (!claimedAt) {
    return buildInitialClaimState();
  }

  const utcDayDiff = getUtcDayDiff(claimedAt, normalizedNow);
  const isInCooldownWindow = utcDayDiff <= 0;
  const canClaimNow = !isInCooldownWindow;
  const hasMissedWindow = utcDayDiff > 1;
  const nextClaimAt = isInCooldownWindow ? getNextUtcMidnight(claimedAt) : null;
  const remainingMs = nextClaimAt
    ? Math.max(0, nextClaimAt.getTime() - normalizedNow.getTime())
    : 0;

  if (hasMissedWindow) {
    return {
      ...buildInitialClaimState(),
      lastClaimAt: claimedAt,
      isInCooldownWindow,
      canClaimNow,
      hasMissedWindow,
      nextClaimAt,
      remainingMs,
    };
  }

  const strictStreakState = buildStrictStreakState({
    claims,
    cycleDays: normalizedCycleDays,
  });

  return {
    currentStreak: strictStreakState.currentStreak,
    nextClaimDay: strictStreakState.nextClaimDay,
    lastClaimAt: claimedAt,
    claimedDaysInCurrentCycle: strictStreakState.claimedDaysInCurrentCycle,
    isInCooldownWindow,
    canClaimNow,
    hasMissedWindow,
    completedCycle: strictStreakState.completedCycle,
    nextClaimAt,
    remainingMs,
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

  await assertMiningStartedToday({ email: resolvedEmail });

  if (parsedDay > rewardInputs.planValues.length) {
    throw new ApiError(
      400,
      `day must be between 1 and ${rewardInputs.planValues.length} for plan ${resolvedPlan}.`,
    );
  }

  const recentClaims = await DailyReward.find({
    email: resolvedEmail,
    status: "claimed",
  })
    .sort({ claimedAt: -1, createdAt: -1 })
    .limit(rewardInputs.planValues.length + 2)
    .lean();

  const claimState = buildClaimState({
    claims: recentClaims,
    cycleDays: rewardInputs.planValues.length,
  });

  if (!claimState.canClaimNow && claimState.lastClaimAt) {
    const nextClaimAt = claimState.nextClaimAt || getNextUtcMidnight(new Date());
    const nextClaimAtIso = nextClaimAt.toISOString();

    throw new ApiError(
      409,
      `Daily reward already claimed for UTC date ${toUtcDateKey(claimState.lastClaimAt)}. Next claim is available after ${nextClaimAtIso}.`,
      {
        nextClaimAt: nextClaimAtIso,
        remainingMs: claimState.remainingMs,
        timezone: "UTC",
        claimRule: "once_per_utc_day",
      },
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
  const match = {
    email: resolvedEmail,
    status: { $in: DAILY_REWARD_HISTORICAL_STATUSES },
    isActive: true,
  };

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
  const startedMiningToday = await hasStartedMiningToday({ email: resolvedEmail });

  const recentClaims = await DailyReward.find({
    email: resolvedEmail,
    status: "claimed",
  })
    .sort({ claimedAt: -1, createdAt: -1 })
    .limit(cycleDays + 2)
    .lean();

  const claimState = buildClaimState({
    claims: recentClaims,
    cycleDays,
  });

  const rewards = rewardInputs.planValues.map((usdAmount, index) => {
    const dayNumber = index + 1;
    const isClaimedInCurrentCycle = claimState.claimedDaysInCurrentCycle.includes(dayNumber);
    const isEligibleByCycle = claimState.canClaimNow && dayNumber === claimState.nextClaimDay;
    const isUnlocked = isEligibleByCycle;

    return {
      day: dayNumber,
      usdAmount,
      xrpAmount: toXrpAmount(usdAmount, rewardInputs.xrpDollarValue),
      isLocked: !isUnlocked,
      isUnlocked,
      isClaimedInCurrentCycle,
      unlockRequirementMet: startedMiningToday,
    };
  });

  return {
    plan: resolvedPlan,
    rateValue: rewardInputs.xrpDollarValue,
    xrpDollarValue: rewardInputs.xrpDollarValue,
    currentStreak: claimState.currentStreak,
    nextClaimDay: claimState.nextClaimDay,
    lastClaimAt: claimState.lastClaimAt,
    nextClaimAt: claimState.nextClaimAt ? claimState.nextClaimAt.toISOString() : null,
    remainingMs: claimState.remainingMs,
    hasStartedMiningToday: startedMiningToday,
    rewardUnlockRequirement: "start_mining_today",
    rewards,
  };
};

export const dailyRewardService = {
  claimDailyReward,
  getMyDailyRewards,
  getDailyRewardConfig,
};
