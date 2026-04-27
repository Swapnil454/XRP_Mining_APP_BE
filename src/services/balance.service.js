import DailyReward from "../models/dailyReward.model.js";
import ReferralReward from "../models/referralReward.model.js";
import Reward from "../models/reward.model.js";
import SurpriseGift from "../models/surpriseGift.model.js";
import { ApiError } from "../utils/ApiError.js";
import { userService } from "./user.service.js";

const XRP_DECIMALS = 10;
const WITHDRAWN_AND_CLAIMED_STATUSES = ["claimed", "withdrawn"];

const roundToXrpPrecision = (value) =>
  Number(Number(value || 0).toFixed(XRP_DECIMALS));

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
  getLifetimeBalance,
};
