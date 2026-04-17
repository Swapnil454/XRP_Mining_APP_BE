import mongoose from "mongoose";

import ReferralReward from "../models/referralReward.model.js";
import Reward from "../models/reward.model.js";
import User from "../models/user.model.js";
import { ApiError } from "../utils/ApiError.js";
import { buildPagination, parsePaginationQuery } from "../utils/pagination.js";
import { loadDollarRateConfig } from "./rateConfig.service.js";
import { userService } from "./user.service.js";

const ALLOWED_MULTIPLIERS = [1, 2, 4, 8, 10, 15, 20, 25];
const ALLOWED_SELECTED_HOURS = [1, 12];
const XRP_DECIMALS = 10;
const FREE_SPEED = "1 KH/s";
const SECONDS_PER_HOUR = 3600;
const REFERRAL_REWARD_PERCENTAGE = 0.05;
const DEFAULT_WALLET_BALANCE = "0.0000000000 XRP";
const DEFAULT_MINING_RATE = "0.0032 XRP/hour";

const roundToXrpPrecision = (value) => Number(Number(value).toFixed(XRP_DECIMALS));
const formatXrpHourlyRate = (value) =>
  `${roundToXrpPrecision(value).toFixed(XRP_DECIMALS)} XRP/hour`;
const buildWalletAddress = (uid) => `xrp-${String(uid || "").slice(0, 12)}`;
const buildWalletView = ({ uid, hourlyRate = null }) => ({
  address: buildWalletAddress(uid),
  balance: DEFAULT_WALLET_BALANCE,
  miningRate:
    typeof hourlyRate === "number" && Number.isFinite(hourlyRate)
      ? formatXrpHourlyRate(hourlyRate)
      : DEFAULT_MINING_RATE,
  totalEarnings: DEFAULT_WALLET_BALANCE,
});

const toSeconds = (fromTime, toTime) =>
  Math.max(0, (toTime.getTime() - fromTime.getTime()) / 1000);

const resolveUserEmail = async ({ uid, email }) => {
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

  if (normalizedEmail) {
    return normalizedEmail;
  }

  if (uid) {
    const userProfile = await userService.getUserByUid(uid);
    const profileEmail =
      typeof userProfile?.email === "string" ? userProfile.email.trim().toLowerCase() : "";

    if (profileEmail) {
      return profileEmail;
    }
  }

  throw new ApiError(400, "Unable to resolve user email for rewards.");
};

const isFreePlanSelection = (selectedMiningPower) => {
  if (typeof selectedMiningPower === "string") {
    const compact = selectedMiningPower.replace(/\s+/g, "").toLowerCase();
    return compact === "1kh/s-free" || compact === "0-0";
  }

  if (
    selectedMiningPower &&
    typeof selectedMiningPower === "object" &&
    !Array.isArray(selectedMiningPower)
  ) {
    const month = String(selectedMiningPower.month || "").trim().toLowerCase();
    const priceString = String(selectedMiningPower.price ?? "").trim();
    const normalizedPrice = Number(priceString);
    const isZeroPrice =
      priceString === "0" || priceString === "0000" || normalizedPrice === 0;

    return month === "free" || isZeroPrice;
  }

  return false;
};

const resolveSpeed = (selectedMiningPower) => {
  if (typeof selectedMiningPower === "string") {
    const [rawSpeed] = selectedMiningPower.split("-");
    const speed = rawSpeed?.trim();

    if (speed && speed !== "0") {
      return speed;
    }
  }

  if (
    selectedMiningPower &&
    typeof selectedMiningPower === "object" &&
    !Array.isArray(selectedMiningPower) &&
    typeof selectedMiningPower.speed === "string"
  ) {
    const objectSpeed = selectedMiningPower.speed.trim();

    if (objectSpeed) {
      return objectSpeed;
    }
  }

  return FREE_SPEED;
};

const getBaseRate = async () => {
  const { derivedRatePerHour } = await loadDollarRateConfig();

  return roundToXrpPrecision(derivedRatePerHour);
};

const validateSelectedHour = (selectedHour) => {
  const parsedSelectedHour = Number(selectedHour);

  if (!ALLOWED_SELECTED_HOURS.includes(parsedSelectedHour)) {
    throw new ApiError(400, "selectedHour must be either 1 or 12.");
  }

  return parsedSelectedHour;
};

const validateMultiplier = (multiplier) => {
  const parsedMultiplier = Number(multiplier);

  if (!ALLOWED_MULTIPLIERS.includes(parsedMultiplier)) {
    throw new ApiError(
      400,
      `multiplier must be one of: ${ALLOWED_MULTIPLIERS.join(", ")}.`,
    );
  }

  return parsedMultiplier;
};

const calculateRatePerSecond = ({ baseRate, multiplier }) =>
  (baseRate * multiplier) / SECONDS_PER_HOUR;

const calculatePointsForDuration = ({ durationSeconds, baseRate, multiplier }) =>
  roundToXrpPrecision(durationSeconds * calculateRatePerSecond({ baseRate, multiplier }));

const calculateExpectedPoints = ({ selectedHour, baseRate, multiplier }) => {
  const fullDurationSeconds = selectedHour * SECONDS_PER_HOUR;
  return calculatePointsForDuration({
    durationSeconds: fullDurationSeconds,
    baseRate,
    multiplier,
  });
};

const getSessionWindowEnd = (reward) =>
  new Date(reward.miningStartTime.getTime() + reward.selectedHour * SECONDS_PER_HOUR * 1000);

const getEffectiveDurationSeconds = ({ startTime, endTime, windowEnd }) => {
  if (!(startTime instanceof Date) || !(endTime instanceof Date) || !(windowEnd instanceof Date)) {
    return 0;
  }

  const effectiveEnd = endTime.getTime() > windowEnd.getTime() ? windowEnd : endTime;

  if (effectiveEnd.getTime() <= startTime.getTime()) {
    return 0;
  }

  return toSeconds(startTime, effectiveEnd);
};

const getOpenHistoryIndex = (reward) =>
  reward.multiplierHistory.findIndex((history) => history.endTime === null);

const closeOpenHistoryEntry = ({ reward, closedAt }) => {
  const openHistoryIndex = getOpenHistoryIndex(reward);

  if (openHistoryIndex < 0) {
    return 0;
  }

  const sessionWindowEnd = getSessionWindowEnd(reward);
  const openEntry = reward.multiplierHistory[openHistoryIndex];
  const entryStart = openEntry.startTime || reward.currentMultiplierStartTime;
  const durationSeconds = getEffectiveDurationSeconds({
    startTime: entryStart,
    endTime: closedAt,
    windowEnd: sessionWindowEnd,
  });
  const effectiveEnd =
    closedAt.getTime() > sessionWindowEnd.getTime() ? sessionWindowEnd : closedAt;
  const earnedPoints = calculatePointsForDuration({
    durationSeconds,
    baseRate: reward.baseRate,
    multiplier: openEntry.multiplier,
  });

  openEntry.endTime = effectiveEnd;
  openEntry.duration = roundToXrpPrecision(durationSeconds);
  openEntry.earnedPoints = earnedPoints;

  return earnedPoints;
};

const sumClosedHistoryPoints = (reward) => {
  const sessionWindowEnd = getSessionWindowEnd(reward);

  return reward.multiplierHistory.reduce((sum, entry) => {
    if (entry.endTime === null) {
      return sum;
    }

    const durationSeconds = getEffectiveDurationSeconds({
      startTime: entry.startTime,
      endTime: entry.endTime,
      windowEnd: sessionWindowEnd,
    });

    return (
      sum +
      calculatePointsForDuration({
        durationSeconds,
        baseRate: reward.baseRate,
        multiplier: entry.multiplier,
      })
    );
  }, 0);
};

const getActiveRewardByEmail = async (email, { session = null } = {}) => {
  const query = Reward.findOne({ email, isActive: true, status: "mining" });

  if (session) {
    query.session(session);
  }

  return query;
};

const buildRewardSnapshot = (reward, now = new Date()) => {
  const sessionWindowEnd = getSessionWindowEnd(reward);
  const cappedNow =
    now.getTime() > sessionWindowEnd.getTime() ? sessionWindowEnd : now;
  const elapsedSeconds = toSeconds(reward.miningStartTime, now);
  const requiredSeconds = reward.selectedHour * SECONDS_PER_HOUR;
  const remainingSeconds = Math.max(0, requiredSeconds - elapsedSeconds);
  const closedPoints = sumClosedHistoryPoints(reward);

  let activePoints = 0;
  const openHistoryIndex = getOpenHistoryIndex(reward);
  if (openHistoryIndex >= 0) {
    const openEntry = reward.multiplierHistory[openHistoryIndex];
    const startTime = openEntry.startTime || reward.currentMultiplierStartTime;
    const activeDurationSeconds = getEffectiveDurationSeconds({
      startTime,
      endTime: cappedNow,
      windowEnd: sessionWindowEnd,
    });
    activePoints = calculatePointsForDuration({
      durationSeconds: activeDurationSeconds,
      baseRate: reward.baseRate,
      multiplier: openEntry.multiplier,
    });
  }

  const totalEarned = roundToXrpPrecision(closedPoints + activePoints);

  return {
    claimable: remainingSeconds <= 0,
    windowEnded: remainingSeconds <= 0,
    elapsedSeconds: roundToXrpPrecision(elapsedSeconds),
    remainingSeconds: roundToXrpPrecision(remainingSeconds),
    totalEarned,
  };
};

const setUserMiningRate = async ({ hourlyRate }) => {
  return formatXrpHourlyRate(hourlyRate);
};

const creditWalletForClaim = async ({
  uid,
  miningRatePerHour,
}) => {
  return buildWalletView({
    uid,
    hourlyRate: miningRatePerHour,
  });
};

const creditReferrerWalletForReferral = async ({
}) => {
  return null;
};

const createReferralRewardForInviteeClaim = async ({
  session,
  inviteeEmail,
  claimedAmount,
  rewardSession,
  claimDate,
}) => {
  const inviteeUserQuery = User.findOne({ email: inviteeEmail });
  inviteeUserQuery.session(session);
  const inviteeUser = await inviteeUserQuery;

  const referrerEmail =
    typeof inviteeUser?.referredBy === "string"
      ? inviteeUser.referredBy.trim().toLowerCase()
      : "";

  if (!referrerEmail || referrerEmail === inviteeEmail) {
    return null;
  }

  const referrerUserQuery = User.findOne({ email: referrerEmail });
  referrerUserQuery.session(session);
  const referrerUser = await referrerUserQuery;

  if (!referrerUser) {
    return null;
  }

  const existingReferralRewardQuery = ReferralReward.findOne({
    invitee: inviteeEmail,
    miningStartTime: rewardSession.miningStartTime,
  });
  existingReferralRewardQuery.session(session);
  const existingReferralReward = await existingReferralRewardQuery;

  if (existingReferralReward) {
    return existingReferralReward.toObject();
  }

  const referralRewardAmount = roundToXrpPrecision(claimedAmount * REFERRAL_REWARD_PERCENTAGE);

  if (referralRewardAmount <= 0) {
    return null;
  }

  const referralRewardDoc = new ReferralReward({
    claimDate,
    referrer: referrerEmail,
    invitee: inviteeEmail,
    reward: referralRewardAmount,
    status: "claimed",
    selectedHour: rewardSession.selectedHour,
    multiplier: rewardSession.multiplier,
    miningStartTime: rewardSession.miningStartTime,
    isActive: true,
    withdrawalDate: null,
    wallet: null,
    withdrawId: null,
  });

  await referralRewardDoc.save({ session });

  await creditReferrerWalletForReferral({
    session,
    referrerEmail,
    referralRewardAmount,
  });

  return referralRewardDoc.toObject();
};

const startMining = async ({ uid, email, selectedHour, selectedMiningPower }) => {
  const [resolvedEmail, baseRate] = await Promise.all([
    resolveUserEmail({ uid, email }),
    getBaseRate(),
  ]);

  const parsedSelectedHour = validateSelectedHour(selectedHour);

  if (!isFreePlanSelection(selectedMiningPower)) {
    throw new ApiError(400, "Only Free plan mining is supported in this version.");
  }

  const existingActiveReward = await getActiveRewardByEmail(resolvedEmail);
  if (existingActiveReward) {
    throw new ApiError(409, `An active mining session already exists for ${resolvedEmail}.`);
  }

  const now = new Date();
  const initialMultiplier = 1;
  const miningRatePerHour = roundToXrpPrecision(baseRate * initialMultiplier);

  const session = await mongoose.startSession();
  let createdReward = null;

  try {
    await session.withTransaction(async () => {
      const sessionExistingReward = await getActiveRewardByEmail(resolvedEmail, {
        session,
      });
      if (sessionExistingReward) {
        throw new ApiError(409, `An active mining session already exists for ${resolvedEmail}.`);
      }

      const reward = new Reward({
        email: resolvedEmail,
        multiplier: initialMultiplier,
        status: "mining",
        miningStartTime: now,
        currentMultiplierStartTime: now,
        totalEarned: 0,
        currentMiningPoints: 0,
        selectedHour: parsedSelectedHour,
        selectedMiningPower,
        isActive: true,
        speed: resolveSpeed(selectedMiningPower),
        withdrawalDate: null,
        wallet: null,
        withdrawId: null,
        baseRate,
        adsWatchedCount: 0,
        isPaidPlan: false,
        dollarPlanPerSec: 0,
        multiplierHistory: [
          {
            multiplier: initialMultiplier,
            startTime: now,
            endTime: null,
            earnedPoints: 0,
            expectedPoints: calculateExpectedPoints({
              selectedHour: parsedSelectedHour,
              baseRate,
              multiplier: initialMultiplier,
            }),
            duration: 0,
            adWatched: false,
          },
        ],
        lastUpdated: now,
        claimDate: null,
        createdDate: now,
      });

      await reward.save({ session });
      await setUserMiningRate({
        uid,
        email: resolvedEmail,
        hourlyRate: miningRatePerHour,
        session,
      });

      createdReward = reward;
    });

    return createdReward;
  } catch (error) {
    if (error?.code === 11000) {
      throw new ApiError(409, `An active mining session already exists for ${resolvedEmail}.`);
    }

    throw error;
  } finally {
    await session.endSession();
  }
};

const getMiningStatus = async ({ uid, email }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });
  const activeReward = await getActiveRewardByEmail(resolvedEmail);

  if (!activeReward) {
    throw new ApiError(404, "No active mining session found.");
  }

  const snapshot = buildRewardSnapshot(activeReward, new Date());
  const rewardData = activeReward.toObject();

  rewardData.currentMiningPoints = snapshot.totalEarned;
  rewardData.totalEarned = snapshot.totalEarned;

  return {
    reward: rewardData,
    live: snapshot,
  };
};

const boostMining = async ({ uid, email, multiplier }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });
  const parsedMultiplier = validateMultiplier(multiplier);
  const now = new Date();

  const session = await mongoose.startSession();
  let updatedReward = null;

  try {
    await session.withTransaction(async () => {
      const activeReward = await getActiveRewardByEmail(resolvedEmail, { session });

      if (!activeReward) {
        throw new ApiError(404, "No active mining session found.");
      }

      const snapshot = buildRewardSnapshot(activeReward, now);
      if (snapshot.claimable) {
        throw new ApiError(
          400,
          "Mining session window has ended. Please claim the reward before starting a new session.",
        );
      }

      if (activeReward.multiplier === parsedMultiplier) {
        throw new ApiError(400, `Mining multiplier is already set to ${parsedMultiplier}x.`);
      }

      closeOpenHistoryEntry({ reward: activeReward, closedAt: now });

      activeReward.multiplier = parsedMultiplier;
      activeReward.currentMultiplierStartTime = now;
      activeReward.multiplierHistory.push({
        multiplier: parsedMultiplier,
        startTime: now,
        endTime: null,
        earnedPoints: 0,
        expectedPoints: calculateExpectedPoints({
          selectedHour: activeReward.selectedHour,
          baseRate: activeReward.baseRate,
          multiplier: parsedMultiplier,
        }),
        duration: 0,
        adWatched: true,
      });
      activeReward.adsWatchedCount = Number(activeReward.adsWatchedCount || 0) + 1;
      activeReward.totalEarned = roundToXrpPrecision(sumClosedHistoryPoints(activeReward));
      activeReward.currentMiningPoints = activeReward.totalEarned;
      activeReward.lastUpdated = now;

      await activeReward.save({ session });
      await setUserMiningRate({
        uid,
        email: resolvedEmail,
        hourlyRate: roundToXrpPrecision(activeReward.baseRate * parsedMultiplier),
        session,
      });

      updatedReward = activeReward;
    });

    return updatedReward;
  } finally {
    await session.endSession();
  }
};

const claimMining = async ({ uid, email }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });

  const session = await mongoose.startSession();
  let responsePayload = null;

  try {
    await session.withTransaction(async () => {
      const activeReward = await getActiveRewardByEmail(resolvedEmail, { session });

      if (!activeReward) {
        throw new ApiError(404, "No active mining session found.");
      }

      const now = new Date();
      const snapshot = buildRewardSnapshot(activeReward, now);

      if (!snapshot.claimable) {
        throw new ApiError(
          400,
          `Mining session is not claimable yet. ${snapshot.remainingSeconds} seconds remaining.`,
        );
      }

      closeOpenHistoryEntry({ reward: activeReward, closedAt: now });
      const claimedAmount = roundToXrpPrecision(sumClosedHistoryPoints(activeReward));
      const miningRatePerHour = roundToXrpPrecision(
        activeReward.baseRate * activeReward.multiplier,
      );

      activeReward.status = "claimed";
      activeReward.isActive = false;
      activeReward.totalEarned = claimedAmount;
      activeReward.currentMiningPoints = claimedAmount;
      activeReward.claimDate = now;
      activeReward.lastUpdated = now;

      await activeReward.save({ session });

      const wallet = await creditWalletForClaim({
        session,
        uid,
        email: resolvedEmail,
        claimedAmount,
        miningRatePerHour,
      });
      const referralReward = await createReferralRewardForInviteeClaim({
        session,
        inviteeEmail: resolvedEmail,
        claimedAmount,
        rewardSession: activeReward,
        claimDate: now,
      });

      responsePayload = {
        claimedAmount,
        referralReward,
        reward: activeReward.toObject(),
        wallet,
      };
    });

    return responsePayload;
  } finally {
    await session.endSession();
  }
};

const getRewardHistory = async ({ uid, email, page, limit }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });
  const paginationInput = parsePaginationQuery({ page, limit });
  const match = { email: resolvedEmail };

  const [totalItems, rewards] = await Promise.all([
    Reward.countDocuments(match),
    Reward.find(match)
      .sort({ createdAt: -1 })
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

export const rewardService = {
  boostMining,
  claimMining,
  getMiningStatus,
  getRewardHistory,
  startMining,
};
