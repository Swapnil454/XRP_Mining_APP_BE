import DailyReward from "../models/dailyReward.model.js";
import ReferralReward from "../models/referralReward.model.js";
import Reward from "../models/reward.model.js";
import SurpriseGift from "../models/surpriseGift.model.js";
import { ApiError } from "../utils/ApiError.js";
import { userService } from "./user.service.js";

const XRP_DECIMALS = 10;
const WITHDRAWN_AND_CLAIMED_STATUSES = ["claimed", "withdrawn"];
const BALANCE_HISTORY_RANGES = {
  "10m": { maxPoints: 120, windowMs: 10 * 60 * 1000 },
  "4H": { maxPoints: 160, windowMs: 4 * 60 * 60 * 1000 },
  "1D": { maxPoints: 180, windowMs: 24 * 60 * 60 * 1000 },
  "1W": { maxPoints: 220, windowMs: 7 * 24 * 60 * 60 * 1000 },
  "1M": { maxPoints: 240, windowMs: 30 * 24 * 60 * 60 * 1000 },
  "1Y": { maxPoints: 260, windowMs: 365 * 24 * 60 * 60 * 1000 },
};
const DEFAULT_BALANCE_HISTORY_RANGE = "1D";

const roundToXrpPrecision = (value) =>
  Number(Number(value || 0).toFixed(XRP_DECIMALS));

const normalizeBalanceHistoryRange = (range) => {
  const normalizedRange =
    typeof range === "string" ? range.trim().toUpperCase() : "";

  if (BALANCE_HISTORY_RANGES[normalizedRange]) {
    return normalizedRange;
  }

  return DEFAULT_BALANCE_HISTORY_RANGE;
};

const parseTimestamp = (value) => {
  if (!value) {
    return null;
  }

  const parsedDate = new Date(value);
  const timestamp = parsedDate.getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
};

const pushBalanceDelta = ({
  amount,
  bucket,
  kind,
  timestamp,
}) => {
  if (!Number.isFinite(timestamp)) {
    return;
  }

  const normalizedAmount = roundToXrpPrecision(amount);
  if (!normalizedAmount) {
    return;
  }

  bucket.push({
    delta: kind === "decrease" ? -normalizedAmount : normalizedAmount,
    timestamp,
  });
};

const buildHistoryPoints = ({
  events,
  endTimestamp,
  maxPoints,
  startTimestamp,
}) => {
  const groupedEvents = [];
  const sortedEvents = [...events].sort(
    (left, right) => left.timestamp - right.timestamp,
  );

  for (const event of sortedEvents) {
    const lastEvent = groupedEvents[groupedEvents.length - 1];

    if (lastEvent && lastEvent.timestamp === event.timestamp) {
      lastEvent.delta = roundToXrpPrecision(lastEvent.delta + event.delta);
      continue;
    }

    groupedEvents.push({ ...event });
  }

  let openingBalance = 0;
  const inRangeEvents = [];

  for (const event of groupedEvents) {
    if (event.timestamp < startTimestamp) {
      openingBalance = roundToXrpPrecision(openingBalance + event.delta);
      continue;
    }

    if (event.timestamp <= endTimestamp) {
      inRangeEvents.push(event);
    }
  }

  let runningBalance = openingBalance;
  const points = [
    {
      balance: openingBalance,
      timestamp: new Date(startTimestamp).toISOString(),
    },
  ];

  for (const event of inRangeEvents) {
    runningBalance = roundToXrpPrecision(runningBalance + event.delta);
    points.push({
      balance: runningBalance,
      timestamp: new Date(event.timestamp).toISOString(),
    });
  }

  const endTimestampIso = new Date(endTimestamp).toISOString();
  const lastPoint = points[points.length - 1];

  if (!lastPoint || lastPoint.timestamp !== endTimestampIso) {
    points.push({
      balance: runningBalance,
      timestamp: endTimestampIso,
    });
  }

  if (points.length > maxPoints) {
    const compressed = [points[0]];
    const innerPoints = points.slice(1, -1);
    const targetInnerPoints = Math.max(0, maxPoints - 2);

    for (let index = 0; index < targetInnerPoints; index += 1) {
      const pointIndex = Math.round(
        (index * (innerPoints.length - 1)) /
          Math.max(targetInnerPoints - 1, 1),
      );
      const candidatePoint = innerPoints[pointIndex];

      if (!candidatePoint) {
        continue;
      }

      const previousPoint = compressed[compressed.length - 1];
      if (previousPoint?.timestamp === candidatePoint.timestamp) {
        continue;
      }

      compressed.push(candidatePoint);
    }

    const finalPoint = points[points.length - 1];
    if (compressed[compressed.length - 1]?.timestamp !== finalPoint.timestamp) {
      compressed.push(finalPoint);
    }

    return {
      changeAmount: roundToXrpPrecision(runningBalance - openingBalance),
      changePct:
        openingBalance <= 0
          ? runningBalance > 0
            ? 100
            : 0
          : Number(
              (
                ((runningBalance - openingBalance) / openingBalance) *
                100
              ).toFixed(2),
            ),
      endBalance: runningBalance,
      points: compressed,
      startBalance: openingBalance,
    };
  }

  return {
    changeAmount: roundToXrpPrecision(runningBalance - openingBalance),
    changePct:
      openingBalance <= 0
        ? runningBalance > 0
          ? 100
          : 0
        : Number(
            (
              ((runningBalance - openingBalance) / openingBalance) *
              100
            ).toFixed(2),
          ),
    endBalance: runningBalance,
    points,
    startBalance: openingBalance,
  };
};

const loadHistorySourceDocuments = async ({ endDate, resolvedEmail }) => {
  const commonQuery = {
    isActive: true,
    status: { $in: WITHDRAWN_AND_CLAIMED_STATUSES },
  };

  return Promise.all([
    DailyReward.find(
      {
        ...commonQuery,
        email: resolvedEmail,
        $or: [
          { claimedAt: { $lte: endDate } },
          { withdrawalDate: { $ne: null, $lte: endDate } },
        ],
      },
      {
        amount: 1,
        claimedAt: 1,
        createdAt: 1,
        status: 1,
        withdrawalDate: 1,
      },
    ).lean(),
    Reward.find(
      {
        ...commonQuery,
        email: resolvedEmail,
        $or: [
          { claimDate: { $lte: endDate } },
          { createdAt: { $lte: endDate } },
          { withdrawalDate: { $ne: null, $lte: endDate } },
        ],
      },
      {
        claimDate: 1,
        createdAt: 1,
        status: 1,
        totalEarned: 1,
        withdrawalDate: 1,
      },
    ).lean(),
    ReferralReward.find(
      {
        ...commonQuery,
        referrer: resolvedEmail,
        $or: [
          { claimDate: { $lte: endDate } },
          { createdAt: { $lte: endDate } },
          { withdrawalDate: { $ne: null, $lte: endDate } },
        ],
      },
      {
        claimDate: 1,
        createdAt: 1,
        reward: 1,
        status: 1,
        withdrawalDate: 1,
      },
    ).lean(),
    SurpriseGift.find(
      {
        ...commonQuery,
        email: resolvedEmail,
        $or: [
          { claimedAt: { $lte: endDate } },
          { withdrawalDate: { $ne: null, $lte: endDate } },
        ],
      },
      {
        amount: 1,
        claimedAt: 1,
        createdAt: 1,
        status: 1,
        withdrawalDate: 1,
      },
    ).lean(),
  ]);
};

const getBalanceHistory = async ({ uid, email, range }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });
  const normalizedRange = normalizeBalanceHistoryRange(range);
  const rangeConfig = BALANCE_HISTORY_RANGES[normalizedRange];
  const endTimestamp = Date.now();
  const startTimestamp = endTimestamp - rangeConfig.windowMs;
  const endDate = new Date(endTimestamp);
  const [dailyRewards, miningRewards, referralRewards, surpriseGifts] =
    await loadHistorySourceDocuments({
      endDate,
      resolvedEmail,
    });

  const balanceEvents = [];

  dailyRewards.forEach((reward) => {
    const claimTimestamp = parseTimestamp(reward.claimedAt || reward.createdAt);
    pushBalanceDelta({
      amount: reward.amount,
      bucket: balanceEvents,
      kind: "increase",
      timestamp: claimTimestamp,
    });

    if (reward.status === "withdrawn") {
      pushBalanceDelta({
        amount: reward.amount,
        bucket: balanceEvents,
        kind: "decrease",
        timestamp: parseTimestamp(reward.withdrawalDate),
      });
    }
  });

  miningRewards.forEach((reward) => {
    const claimTimestamp = parseTimestamp(reward.claimDate || reward.createdAt);
    pushBalanceDelta({
      amount: reward.totalEarned,
      bucket: balanceEvents,
      kind: "increase",
      timestamp: claimTimestamp,
    });

    if (reward.status === "withdrawn") {
      pushBalanceDelta({
        amount: reward.totalEarned,
        bucket: balanceEvents,
        kind: "decrease",
        timestamp: parseTimestamp(reward.withdrawalDate),
      });
    }
  });

  referralRewards.forEach((reward) => {
    const claimTimestamp = parseTimestamp(reward.claimDate || reward.createdAt);
    pushBalanceDelta({
      amount: reward.reward,
      bucket: balanceEvents,
      kind: "increase",
      timestamp: claimTimestamp,
    });

    if (reward.status === "withdrawn") {
      pushBalanceDelta({
        amount: reward.reward,
        bucket: balanceEvents,
        kind: "decrease",
        timestamp: parseTimestamp(reward.withdrawalDate),
      });
    }
  });

  surpriseGifts.forEach((reward) => {
    const claimTimestamp = parseTimestamp(reward.claimedAt || reward.createdAt);
    pushBalanceDelta({
      amount: reward.amount,
      bucket: balanceEvents,
      kind: "increase",
      timestamp: claimTimestamp,
    });

    if (reward.status === "withdrawn") {
      pushBalanceDelta({
        amount: reward.amount,
        bucket: balanceEvents,
        kind: "decrease",
        timestamp: parseTimestamp(reward.withdrawalDate),
      });
    }
  });

  const history = buildHistoryPoints({
    endTimestamp,
    events: balanceEvents,
    maxPoints: rangeConfig.maxPoints,
    startTimestamp,
  });

  return {
    ...history,
    endAt: endDate.toISOString(),
    range: normalizedRange,
    startAt: new Date(startTimestamp).toISOString(),
  };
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

  throw new ApiError(400, "Unable to resolve user email for balance summary.");
};

const aggregateTotal = async (model, match, amountField) => {
  const rows = await model.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        total: { $sum: `$${amountField}` },
      },
    },
  ]);

  const rawTotal = rows?.[0]?.total ?? 0;
  return roundToXrpPrecision(rawTotal);
};

const getBalanceSummary = async ({ uid, email }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });

  const [
    dailyRewardBalance,
    referralRewardsBalance,
    miningBalance,
    surpriseGiftBalance,
  ] = await Promise.all([
    aggregateTotal(
      DailyReward,
      { email: resolvedEmail, status: "claimed", isActive: true },
      "amount",
    ),
    aggregateTotal(
      ReferralReward,
      { referrer: resolvedEmail, status: "claimed", isActive: true },
      "reward",
    ),
    aggregateTotal(
      Reward,
      { email: resolvedEmail, status: "claimed", isActive: true },
      "totalEarned",
    ),
    aggregateTotal(
      SurpriseGift,
      { email: resolvedEmail, status: "claimed", isActive: true },
      "amount",
    ),
  ]);

  const totalBalance = roundToXrpPrecision(
    dailyRewardBalance +
      referralRewardsBalance +
      miningBalance +
      surpriseGiftBalance,
  );

  return {
    dailyRewardBalance,
    referralRewardsBalance,
    miningBalance,
    surpriseGiftBalance,
    totalBalance,
  };
};

const getLifetimeBalance = async ({ uid, email }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });

  const [
    dailyRewardBalance,
    referralRewardsBalance,
    miningBalance,
    surpriseGiftBalance,
  ] = await Promise.all([
    aggregateTotal(
      DailyReward,
      {
        email: resolvedEmail,
        status: { $in: WITHDRAWN_AND_CLAIMED_STATUSES },
        isActive: true,
      },
      "amount",
    ),
    aggregateTotal(
      ReferralReward,
      {
        referrer: resolvedEmail,
        status: { $in: WITHDRAWN_AND_CLAIMED_STATUSES },
        isActive: true,
      },
      "reward",
    ),
    aggregateTotal(
      Reward,
      {
        email: resolvedEmail,
        status: { $in: WITHDRAWN_AND_CLAIMED_STATUSES },
        isActive: true,
      },
      "totalEarned",
    ),
    aggregateTotal(
      SurpriseGift,
      {
        email: resolvedEmail,
        status: { $in: WITHDRAWN_AND_CLAIMED_STATUSES },
        isActive: true,
      },
      "amount",
    ),
  ]);

  const totalBalance = roundToXrpPrecision(
    dailyRewardBalance +
      referralRewardsBalance +
      miningBalance +
      surpriseGiftBalance,
  );

  return {
    dailyRewardBalance,
    referralRewardsBalance,
    miningBalance,
    surpriseGiftBalance,
    totalBalance,
  };
};

export const balanceService = {
  getBalanceSummary,
  getBalanceHistory,
  getLifetimeBalance,
};
