import mongoose from "mongoose";

import env from "../config/env.js";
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
const SNAPSHOT_SYNC_INTERVAL_SECONDS = 15;
const TIMESTAMP_DRIFT_MS = 1000;
const SYNC_EPSILON = 1 / 10 ** XRP_DECIMALS;
const REWARD_TIMELINE_MODES = {
  STRICT: "strict",
  RELAXED: "relaxed",
};
const REWARD_HISTORICAL_STATUSES = ["claimed", "withdrawn"];

const roundToXrpPrecision = (value) =>
  Number(Number(value).toFixed(XRP_DECIMALS));
const formatXrpHourlyRate = (value) =>
  `${roundToXrpPrecision(value).toFixed(XRP_DECIMALS)} XRP/hour`;
const buildWalletAddress = (uid) => `xrp-${String(uid || "").slice(0, 12)}`;
const isValidDate = (value) =>
  value instanceof Date && !Number.isNaN(value.getTime());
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

const resolveRewardTimelineMode = () => {
  if (env.nodeEnv === "production") {
    return REWARD_TIMELINE_MODES.STRICT;
  }

  return env.rewardTimelineMode === REWARD_TIMELINE_MODES.RELAXED
    ? REWARD_TIMELINE_MODES.RELAXED
    : REWARD_TIMELINE_MODES.STRICT;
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
    const month = String(selectedMiningPower.month || "")
      .trim()
      .toLowerCase();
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

const calculatePointsForDuration = ({
  durationSeconds,
  baseRate,
  multiplier,
}) =>
  roundToXrpPrecision(
    durationSeconds * calculateRatePerSecond({ baseRate, multiplier }),
  );

const calculateExpectedPoints = ({ durationSeconds, baseRate, multiplier }) => {
  return calculatePointsForDuration({
    durationSeconds,
    baseRate,
    multiplier,
  });
};

const getSessionWindowEnd = (reward) =>
  new Date(
    reward.miningStartTime.getTime() +
      reward.selectedHour * SECONDS_PER_HOUR * 1000,
  );

const getRemainingWindowSeconds = ({ reward, now }) => {
  const sessionWindowEnd = getSessionWindowEnd(reward);
  return toSeconds(now, sessionWindowEnd);
};

const assertRewardTimelineIntegrity = (reward, now = new Date()) => {
  if (!reward) {
    throw new ApiError(404, "No active mining session found.");
  }

  const safeNow = isValidDate(now) ? now : new Date();
  const nowWithDrift = safeNow.getTime() + TIMESTAMP_DRIFT_MS;

  if (!isValidDate(reward.miningStartTime)) {
    throw new ApiError(
      409,
      "Mining session is corrupted: invalid miningStartTime.",
    );
  }

  if (!isValidDate(reward.currentMultiplierStartTime)) {
    throw new ApiError(
      409,
      "Mining session is corrupted: invalid currentMultiplierStartTime.",
    );
  }

  if (reward.miningStartTime.getTime() > nowWithDrift) {
    throw new ApiError(
      409,
      "Mining session is corrupted: miningStartTime is in the future.",
    );
  }

  if (reward.currentMultiplierStartTime.getTime() > nowWithDrift) {
    throw new ApiError(
      409,
      "Mining session is corrupted: currentMultiplierStartTime is in the future.",
    );
  }

  if (
    reward.currentMultiplierStartTime.getTime() + TIMESTAMP_DRIFT_MS <
    reward.miningStartTime.getTime()
  ) {
    throw new ApiError(
      409,
      "Mining session is corrupted: currentMultiplierStartTime is before miningStartTime.",
    );
  }

  if (
    !Array.isArray(reward.multiplierHistory) ||
    reward.multiplierHistory.length === 0
  ) {
    throw new ApiError(
      409,
      "Mining session is corrupted: multiplierHistory is missing.",
    );
  }

  const firstEntryStartTime = reward.multiplierHistory[0]?.startTime;
  if (!isValidDate(firstEntryStartTime)) {
    throw new ApiError(
      409,
      "Mining session is corrupted: first multiplier history entry has invalid start time.",
    );
  }

  if (
    Math.abs(firstEntryStartTime.getTime() - reward.miningStartTime.getTime()) >
    TIMESTAMP_DRIFT_MS
  ) {
    throw new ApiError(
      409,
      "Mining session is corrupted: miningStartTime does not match multiplier history start.",
    );
  }

  if (isValidDate(reward.createdDate)) {
    if (
      reward.miningStartTime.getTime() + TIMESTAMP_DRIFT_MS <
      reward.createdDate.getTime()
    ) {
      throw new ApiError(
        409,
        "Mining session is corrupted: miningStartTime is earlier than createdDate.",
      );
    }
  }

  let openEntries = 0;
  let previousStartTime = null;
  let previousEndTime = null;

  reward.multiplierHistory.forEach((entry, index) => {
    if (!isValidDate(entry.startTime)) {
      throw new ApiError(
        409,
        `Mining session is corrupted: invalid startTime at multiplier history index ${index}.`,
      );
    }

    if (
      entry.startTime.getTime() + TIMESTAMP_DRIFT_MS <
      reward.miningStartTime.getTime()
    ) {
      throw new ApiError(
        409,
        `Mining session is corrupted: history startTime before miningStartTime at index ${index}.`,
      );
    }

    if (entry.startTime.getTime() > nowWithDrift) {
      throw new ApiError(
        409,
        `Mining session is corrupted: future history startTime at index ${index}.`,
      );
    }

    if (
      previousStartTime &&
      entry.startTime.getTime() + TIMESTAMP_DRIFT_MS <
        previousStartTime.getTime()
    ) {
      throw new ApiError(
        409,
        `Mining session is corrupted: non-monotonic history startTime at index ${index}.`,
      );
    }

    if (
      previousEndTime &&
      entry.startTime.getTime() + TIMESTAMP_DRIFT_MS < previousEndTime.getTime()
    ) {
      throw new ApiError(
        409,
        `Mining session is corrupted: overlapping multiplier history at index ${index}.`,
      );
    }

    if (entry.endTime === null) {
      openEntries += 1;
    } else {
      if (!isValidDate(entry.endTime)) {
        throw new ApiError(
          409,
          `Mining session is corrupted: invalid endTime at multiplier history index ${index}.`,
        );
      }

      if (
        entry.endTime.getTime() + TIMESTAMP_DRIFT_MS <
        entry.startTime.getTime()
      ) {
        throw new ApiError(
          409,
          `Mining session is corrupted: history endTime before startTime at index ${index}.`,
        );
      }
      previousEndTime = entry.endTime;
    }

    previousStartTime = entry.startTime;
  });

  if (openEntries > 1) {
    throw new ApiError(
      409,
      "Mining session is corrupted: multiple open multiplier entries.",
    );
  }

  if (reward.status === "mining" && reward.isActive) {
    if (openEntries !== 1) {
      throw new ApiError(
        409,
        "Mining session is corrupted: active session must have one open entry.",
      );
    }

    const openHistoryIndex = getOpenHistoryIndex(reward);
    const openEntry = reward.multiplierHistory[openHistoryIndex];
    if (
      !openEntry ||
      !isValidDate(openEntry.startTime) ||
      Math.abs(
        openEntry.startTime.getTime() -
          reward.currentMultiplierStartTime.getTime(),
      ) > TIMESTAMP_DRIFT_MS
    ) {
      throw new ApiError(
        409,
        "Mining session is corrupted: currentMultiplierStartTime does not match open history entry.",
      );
    }
  }

  if (reward.status === "claimed" && openEntries !== 0) {
    throw new ApiError(
      409,
      "Mining session is corrupted: claimed session has an open multiplier entry.",
    );
  }
};

const assertRewardCoreIntegrity = (reward, now = new Date()) => {
  if (!reward) {
    throw new ApiError(404, "No active mining session found.");
  }

  const safeNow = isValidDate(now) ? now : new Date();
  const nowWithDrift = safeNow.getTime() + TIMESTAMP_DRIFT_MS;

  if (!isValidDate(reward.miningStartTime)) {
    throw new ApiError(
      409,
      "Mining session is corrupted: invalid miningStartTime.",
    );
  }

  if (reward.miningStartTime.getTime() > nowWithDrift) {
    throw new ApiError(
      409,
      "Mining session is corrupted: miningStartTime is in the future.",
    );
  }

  const selectedHour = Number(reward.selectedHour);
  if (!ALLOWED_SELECTED_HOURS.includes(selectedHour)) {
    throw new ApiError(
      409,
      "Mining session is corrupted: selectedHour must be either 1 or 12.",
    );
  }

  const baseRate = Number(reward.baseRate);
  if (!Number.isFinite(baseRate) || baseRate < 0) {
    throw new ApiError(409, "Mining session is corrupted: invalid baseRate.");
  }

  const multiplier = Number(reward.multiplier);
  if (!ALLOWED_MULTIPLIERS.includes(multiplier)) {
    throw new ApiError(
      409,
      `Mining session is corrupted: invalid multiplier ${reward.multiplier}.`,
    );
  }

  return {
    baseRate,
    multiplier,
    selectedHour,
  };
};

const assertRewardRelaxedTimelineIntegrity = (reward, now = new Date()) => {
  const coreState = assertRewardCoreIntegrity(reward, now);
  const safeNow = isValidDate(now) ? now : new Date();
  const nowWithDrift = safeNow.getTime() + TIMESTAMP_DRIFT_MS;

  if (!isValidDate(reward.currentMultiplierStartTime)) {
    throw new ApiError(
      409,
      "Mining session is corrupted: invalid currentMultiplierStartTime.",
    );
  }

  if (reward.currentMultiplierStartTime.getTime() > nowWithDrift) {
    throw new ApiError(
      409,
      "Mining session is corrupted: currentMultiplierStartTime is in the future.",
    );
  }

  if (
    reward.currentMultiplierStartTime.getTime() + TIMESTAMP_DRIFT_MS <
    reward.miningStartTime.getTime()
  ) {
    throw new ApiError(
      409,
      "Mining session is corrupted: currentMultiplierStartTime is before miningStartTime.",
    );
  }

  const maxDeltaSeconds = coreState.selectedHour * SECONDS_PER_HOUR;
  const multiplierDeltaSeconds = toSeconds(
    reward.miningStartTime,
    reward.currentMultiplierStartTime,
  );

  if (multiplierDeltaSeconds > maxDeltaSeconds) {
    throw new ApiError(
      409,
      "Mining session is corrupted: currentMultiplierStartTime exceeds the selected mining window.",
    );
  }

  return coreState;
};

const shouldSyncSnapshotToStorage = ({ reward, snapshot, now }) => {
  const storedCurrentPoints = Number(reward.currentMiningPoints || 0);
  const storedTotalEarned = Number(reward.totalEarned || 0);

  if (Math.abs(storedCurrentPoints - snapshot.totalEarned) > SYNC_EPSILON) {
    return true;
  }

  if (Math.abs(storedTotalEarned - snapshot.totalEarned) > SYNC_EPSILON) {
    return true;
  }

  if (!isValidDate(reward.lastUpdated)) {
    return true;
  }

  return toSeconds(reward.lastUpdated, now) >= SNAPSHOT_SYNC_INTERVAL_SECONDS;
};

const getEffectiveDurationSeconds = ({ startTime, endTime, windowEnd }) => {
  if (
    !(startTime instanceof Date) ||
    !(endTime instanceof Date) ||
    !(windowEnd instanceof Date)
  ) {
    return 0;
  }

  const effectiveEnd =
    endTime.getTime() > windowEnd.getTime() ? windowEnd : endTime;

  if (effectiveEnd.getTime() <= startTime.getTime()) {
    return 0;
  }

  return toSeconds(startTime, effectiveEnd);
};

const getOpenHistoryIndex = (reward) => {
  if (!Array.isArray(reward?.multiplierHistory)) {
    return -1;
  }

  return reward.multiplierHistory.findIndex((history) => history.endTime === null);
};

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
    closedAt.getTime() > sessionWindowEnd.getTime()
      ? sessionWindowEnd
      : closedAt;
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
  if (!Array.isArray(reward?.multiplierHistory)) {
    return 0;
  }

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

const buildStrictRewardSnapshot = (reward, now = new Date()) => {
  assertRewardTimelineIntegrity(reward, now);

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

const buildRelaxedRewardSnapshot = (reward, now = new Date()) => {
  const { selectedHour, baseRate, multiplier } =
    assertRewardRelaxedTimelineIntegrity(reward, now);

  const elapsedSeconds = toSeconds(reward.miningStartTime, now);
  const requiredSeconds = selectedHour * SECONDS_PER_HOUR;
  const remainingSeconds = Math.max(0, requiredSeconds - elapsedSeconds);
  const effectiveElapsed = Math.min(elapsedSeconds, requiredSeconds);
  const totalEarned = calculatePointsForDuration({
    durationSeconds: effectiveElapsed,
    baseRate,
    multiplier,
  });

  return {
    claimable: remainingSeconds <= 0,
    windowEnded: remainingSeconds <= 0,
    elapsedSeconds: roundToXrpPrecision(elapsedSeconds),
    remainingSeconds: roundToXrpPrecision(remainingSeconds),
    totalEarned,
  };
};

const buildRewardSnapshotWithMode = (reward, now = new Date(), mode) => {
  if (mode === REWARD_TIMELINE_MODES.RELAXED) {
    return buildRelaxedRewardSnapshot(reward, now);
  }

  return buildStrictRewardSnapshot(reward, now);
};

const setUserMiningRate = async ({ hourlyRate }) => {
  return formatXrpHourlyRate(hourlyRate);
};

const creditWalletForClaim = async ({ uid, miningRatePerHour }) => {
  return buildWalletView({
    uid,
    hourlyRate: miningRatePerHour,
  });
};

const creditReferrerWalletForReferral = async ({}) => {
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

  const referralRewardAmount = roundToXrpPrecision(
    claimedAmount * REFERRAL_REWARD_PERCENTAGE,
  );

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

  try {
    await referralRewardDoc.save({ session });
  } catch (error) {
    if (error?.code === 11000) {
      const duplicateReferralRewardQuery = ReferralReward.findOne({
        invitee: inviteeEmail,
        miningStartTime: rewardSession.miningStartTime,
      });
      duplicateReferralRewardQuery.session(session);
      const duplicateReferralReward = await duplicateReferralRewardQuery;

      if (duplicateReferralReward) {
        return duplicateReferralReward.toObject();
      }
    }

    throw error;
  }

  await creditReferrerWalletForReferral({
    session,
    referrerEmail,
    referralRewardAmount,
  });

  return referralRewardDoc.toObject();
};

const startMining = async ({
  uid,
  email,
  selectedHour,
  selectedMiningPower,
}) => {
  const [resolvedEmail, baseRate] = await Promise.all([
    resolveUserEmail({ uid, email }),
    getBaseRate(),
  ]);

  const parsedSelectedHour = validateSelectedHour(selectedHour);

  if (!isFreePlanSelection(selectedMiningPower)) {
    throw new ApiError(
      400,
      "Only Free plan mining is supported in this version.",
    );
  }

  const existingActiveReward = await getActiveRewardByEmail(resolvedEmail);
  if (existingActiveReward) {
    throw new ApiError(
      409,
      `An active mining session already exists for ${resolvedEmail}.`,
    );
  }

  const now = new Date();
  const initialMultiplier = 1;
  const miningRatePerHour = roundToXrpPrecision(baseRate * initialMultiplier);

  const session = await mongoose.startSession();
  let createdReward = null;

  try {
    await session.withTransaction(async () => {
      const sessionExistingReward = await getActiveRewardByEmail(
        resolvedEmail,
        {
          session,
        },
      );
      if (sessionExistingReward) {
        throw new ApiError(
          409,
          `An active mining session already exists for ${resolvedEmail}.`,
        );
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
              durationSeconds: parsedSelectedHour * SECONDS_PER_HOUR,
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
      throw new ApiError(
        409,
        `An active mining session already exists for ${resolvedEmail}.`,
      );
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

  const now = new Date();
  const timelineMode = resolveRewardTimelineMode();
  const snapshot = buildRewardSnapshotWithMode(activeReward, now, timelineMode);

  if (shouldSyncSnapshotToStorage({ reward: activeReward, snapshot, now })) {
    await Reward.updateOne(
      {
        _id: activeReward._id,
        email: resolvedEmail,
        isActive: true,
        status: "mining",
      },
      {
        $set: {
          currentMiningPoints: snapshot.totalEarned,
          totalEarned: snapshot.totalEarned,
          lastUpdated: now,
        },
      },
    );
  }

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
  const timelineMode = resolveRewardTimelineMode();
  const now = new Date();

  const session = await mongoose.startSession();
  let updatedReward = null;

  try {
    await session.withTransaction(async () => {
      const activeReward = await getActiveRewardByEmail(resolvedEmail, {
        session,
      });

      if (!activeReward) {
        throw new ApiError(404, "No active mining session found.");
      }

      if (timelineMode === REWARD_TIMELINE_MODES.STRICT) {
        assertRewardTimelineIntegrity(activeReward, now);
      } else {
        assertRewardRelaxedTimelineIntegrity(activeReward, now);
      }

      const snapshot = buildRewardSnapshotWithMode(
        activeReward,
        now,
        timelineMode,
      );
      if (snapshot.claimable) {
        throw new ApiError(
          400,
          "Mining session window has ended. Please claim the reward before starting a new session.",
        );
      }

      if (activeReward.multiplier === parsedMultiplier) {
        throw new ApiError(
          400,
          `Mining multiplier is already set to ${parsedMultiplier}x.`,
        );
      }

      const remainingSeconds = getRemainingWindowSeconds({
        reward: activeReward,
        now,
      });
      if (remainingSeconds <= 0) {
        throw new ApiError(
          400,
          "Mining session window has ended. Please claim the reward before starting a new session.",
        );
      }

      let canWriteHistory =
        timelineMode === REWARD_TIMELINE_MODES.STRICT;
      if (timelineMode === REWARD_TIMELINE_MODES.RELAXED) {
        try {
          assertRewardTimelineIntegrity(activeReward, now);
          canWriteHistory = true;
        } catch {
          canWriteHistory = false;
        }
      }

      activeReward.multiplier = parsedMultiplier;
      activeReward.currentMultiplierStartTime = now;

      if (canWriteHistory) {
        closeOpenHistoryEntry({ reward: activeReward, closedAt: now });
        activeReward.multiplierHistory.push({
          multiplier: parsedMultiplier,
          startTime: now,
          endTime: null,
          earnedPoints: 0,
          expectedPoints: calculateExpectedPoints({
            durationSeconds: remainingSeconds,
            baseRate: activeReward.baseRate,
            multiplier: parsedMultiplier,
          }),
          duration: 0,
          adWatched: true,
        });
      }

      activeReward.adsWatchedCount =
        Number(activeReward.adsWatchedCount || 0) + 1;
      activeReward.totalEarned = canWriteHistory
        ? roundToXrpPrecision(sumClosedHistoryPoints(activeReward))
        : snapshot.totalEarned;
      activeReward.currentMiningPoints = activeReward.totalEarned;
      activeReward.lastUpdated = now;

      await activeReward.save({ session });
      await setUserMiningRate({
        uid,
        email: resolvedEmail,
        hourlyRate: roundToXrpPrecision(
          activeReward.baseRate * parsedMultiplier,
        ),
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
  const timelineMode = resolveRewardTimelineMode();

  const session = await mongoose.startSession();
  let responsePayload = null;

  try {
    await session.withTransaction(async () => {
      const activeReward = await getActiveRewardByEmail(resolvedEmail, {
        session,
      });

      if (!activeReward) {
        throw new ApiError(404, "No active mining session found.");
      }

      const now = new Date();
      if (timelineMode === REWARD_TIMELINE_MODES.STRICT) {
        assertRewardTimelineIntegrity(activeReward, now);
      }
      const snapshot = buildRewardSnapshotWithMode(
        activeReward,
        now,
        timelineMode,
      );

      if (!snapshot.claimable) {
        throw new ApiError(
          400,
          `Mining session is not claimable yet. ${snapshot.remainingSeconds} seconds remaining.`,
        );
      }

      let claimedAmount = snapshot.totalEarned;
      if (timelineMode === REWARD_TIMELINE_MODES.STRICT) {
        closeOpenHistoryEntry({ reward: activeReward, closedAt: now });
        claimedAmount = roundToXrpPrecision(sumClosedHistoryPoints(activeReward));
      }
      const miningRatePerHour = roundToXrpPrecision(
        activeReward.baseRate * activeReward.multiplier,
      );

      activeReward.status = "claimed";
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
  const match = {
    email: resolvedEmail,
    status: { $in: REWARD_HISTORICAL_STATUSES },
    isActive: true,
  };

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
