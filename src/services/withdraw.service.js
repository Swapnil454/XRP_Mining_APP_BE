import mongoose from "mongoose";

import DailyReward from "../models/dailyReward.model.js";
import GlobalSetting from "../models/globalSetting.model.js";
import MissionSubmission from "../models/missionSubmission.model.js";
import ReferralReward from "../models/referralReward.model.js";
import Reward from "../models/reward.model.js";
import SurpriseGift from "../models/surpriseGift.model.js";
import User from "../models/user.model.js";
import Withdraw from "../models/withdraw.model.js";
import { ApiError } from "../utils/ApiError.js";
import { buildPagination, parsePaginationQuery } from "../utils/pagination.js";
import { userService } from "./user.service.js";

const WITHDRAWAL_CONFIG_TYPE = "WITHDRAWAL_CONFIG";
const WITHDRAW_PENDING_STATUS = "pending";
const WITHDRAW_PAID_STATUS = "approved";
const XRP_DECIMALS = 10;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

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

  throw new ApiError(400, "Unable to resolve user email for withdrawal.");
};

const loadWithdrawalConfig = async () => {
  const setting = await GlobalSetting.findOne({
    type: WITHDRAWAL_CONFIG_TYPE,
  }).lean();

  if (!setting) {
    throw new ApiError(404, "WITHDRAWAL_CONFIG global setting not found.");
  }

  const minWithdrawXrp = Number(setting.withdrawalConfig?.minWithdrawXrp);
  const cooldownDays = Number(setting.withdrawalConfig?.cooldownDays);

  if (!Number.isFinite(minWithdrawXrp) || minWithdrawXrp <= 0) {
    throw new ApiError(
      400,
      "WITHDRAWAL_CONFIG.minWithdrawXrp must be a number greater than zero.",
    );
  }

  if (!Number.isInteger(cooldownDays) || cooldownDays < 1) {
    throw new ApiError(
      400,
      "WITHDRAWAL_CONFIG.cooldownDays must be an integer greater than or equal to 1.",
    );
  }

  return {
    minWithdrawXrp: roundToXrpPrecision(minWithdrawXrp),
    cooldownDays,
  };
};

const aggregateTotal = async ({ model, match, amountField, session }) => {
  const aggregateQuery = model.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        total: { $sum: `$${amountField}` },
      },
    },
  ]);

  if (session) {
    aggregateQuery.session(session);
  }

  const rows = await aggregateQuery;
  const rawTotal = rows?.[0]?.total ?? 0;
  return roundToXrpPrecision(rawTotal);
};

const getClaimedBalances = async ({ email, session }) => {
  const [
    dailyRewardBalance,
    referralRewardsBalance,
    miningBalance,
    surpriseGiftBalance,
    missionBalance,
  ] = await Promise.all([
    aggregateTotal({
      model: DailyReward,
      match: { email, status: "claimed", isActive: true },
      amountField: "amount",
      session,
    }),
    aggregateTotal({
      model: ReferralReward,
      match: { referrer: email, status: "claimed", isActive: true },
      amountField: "reward",
      session,
    }),
    aggregateTotal({
      model: Reward,
      match: { email, status: "claimed", isActive: true },
      amountField: "totalEarned",
      session,
    }),
    aggregateTotal({
      model: SurpriseGift,
      match: { email, status: "claimed", isActive: true },
      amountField: "amount",
      session,
    }),
    aggregateTotal({
      model: MissionSubmission,
      match: { email, status: "verified", isActive: true },
      amountField: "rewardXrp",
      session,
    }),
  ]);

  const totalBalance = roundToXrpPrecision(
    dailyRewardBalance +
      referralRewardsBalance +
      miningBalance +
      surpriseGiftBalance +
      missionBalance,
  );

  return {
    dailyRewardBalance,
    referralRewardsBalance,
    miningBalance,
    surpriseGiftBalance,
    missionBalance,
    totalBalance,
  };
};

const validateWalletAddress = (wallet) => {
  const normalizedWallet = typeof wallet === "string" ? wallet.trim() : "";

  if (!normalizedWallet) {
    throw new ApiError(400, "wallet is required.");
  }

  return normalizedWallet;
};

const getLatestWithdraw = async ({ email, session }) => {
  const latestWithdrawQuery = Withdraw.findOne({
    email,
    isActive: true,
  }).sort({ withdrawalDate: -1, createdAt: -1 });

  if (session) {
    latestWithdrawQuery.session(session);
  }

  return latestWithdrawQuery;
};

const buildEligibilityState = ({
  claimedBalances,
  config,
  latestWithdraw,
  now = new Date(),
}) => {
  const reasons = [];
  const totalBalance = Number(claimedBalances?.totalBalance || 0);
  const minWithdrawXrp = Number(config?.minWithdrawXrp || 0);

  if (totalBalance < minWithdrawXrp) {
    reasons.push("INSUFFICIENT_BALANCE");
  }

  const lastWithdrawalDate = latestWithdraw?.withdrawalDate
    ? new Date(latestWithdraw.withdrawalDate)
    : null;
  const nextEligibleAt = lastWithdrawalDate
    ? new Date(lastWithdrawalDate.getTime() + config.cooldownDays * DAY_IN_MS)
    : null;
  const remainingSeconds =
    nextEligibleAt && nextEligibleAt.getTime() > now.getTime()
      ? Math.ceil((nextEligibleAt.getTime() - now.getTime()) / 1000)
      : 0;

  if (remainingSeconds > 0) {
    reasons.push("COOLDOWN_ACTIVE");
  }

  return {
    canWithdraw: reasons.length === 0,
    reasons,
    balances: claimedBalances,
    config,
    lastWithdrawalDate,
    nextEligibleAt: remainingSeconds > 0 ? nextEligibleAt : null,
    remainingSeconds,
  };
};

const syncUserWalletId = async ({ uid, email, walletId, session }) => {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const normalizedWalletId = typeof walletId === "string" ? walletId.trim() : "";

  if (!normalizedWalletId) {
    throw new ApiError(400, "wallet is required.");
  }

  const match = normalizedUid ? { uid: normalizedUid } : { email: normalizedEmail };
  let updateResult = await User.updateOne(
    match,
    {
      $set: {
        walletId: normalizedWalletId,
      },
    },
    { session },
  );

  if (normalizedUid && updateResult.matchedCount === 0 && normalizedEmail) {
    updateResult = await User.updateOne(
      { email: normalizedEmail },
      {
        $set: {
          walletId: normalizedWalletId,
        },
      },
      { session },
    );
  }

  if (updateResult.matchedCount === 0) {
    throw new ApiError(404, "User profile not found for wallet update.");
  }
};

const getWithdrawEligibility = async ({ uid, email }) => {
  const [resolvedEmail, withdrawalConfig] = await Promise.all([
    resolveUserEmail({ uid, email }),
    loadWithdrawalConfig(),
  ]);

  const [claimedBalances, latestWithdraw] = await Promise.all([
    getClaimedBalances({ email: resolvedEmail }),
    getLatestWithdraw({ email: resolvedEmail }),
  ]);

  return buildEligibilityState({
    claimedBalances,
    config: withdrawalConfig,
    latestWithdraw,
  });
};

const getTransactionsByStatus = async ({ uid, email, status, page, limit }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });
  const paginationInput = parsePaginationQuery({ page, limit });
  const match = {
    email: resolvedEmail,
    status,
    isActive: true,
  };

  const [totalItems, transactions] = await Promise.all([
    Withdraw.countDocuments(match),
    Withdraw.find(match)
      .sort({ withdrawalDate: -1, createdAt: -1 })
      .skip(paginationInput.skip)
      .limit(paginationInput.limit)
      .lean(),
  ]);

  return {
    items: transactions,
    pagination: buildPagination({
      page: paginationInput.page,
      limit: paginationInput.limit,
      totalItems,
    }),
  };
};

const getPendingTransactions = async ({ uid, email, page, limit }) =>
  getTransactionsByStatus({
    uid,
    email,
    status: WITHDRAW_PENDING_STATUS,
    page,
    limit,
  });

const getPaidTransactions = async ({ uid, email, page, limit }) =>
  getTransactionsByStatus({
    uid,
    email,
    status: WITHDRAW_PAID_STATUS,
    page,
    limit,
  });

const requestWithdraw = async ({ uid, email, wallet }) => {
  const normalizedWallet = validateWalletAddress(wallet);
  const [resolvedEmail, withdrawalConfig] = await Promise.all([
    resolveUserEmail({ uid, email }),
    loadWithdrawalConfig(),
  ]);

  const session = await mongoose.startSession();
  let responsePayload = null;

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const [claimedBalances, latestWithdraw] = await Promise.all([
        getClaimedBalances({
          email: resolvedEmail,
          session,
        }),
        getLatestWithdraw({ email: resolvedEmail, session }),
      ]);
      const eligibility = buildEligibilityState({
        claimedBalances,
        config: withdrawalConfig,
        latestWithdraw,
        now,
      });

      if (!eligibility.canWithdraw) {
        if (eligibility.reasons.includes("COOLDOWN_ACTIVE")) {
          throw new ApiError(
            409,
            `Withdrawal is on cooldown. Next withdrawal is allowed after ${eligibility.nextEligibleAt?.toISOString()}.`,
          );
        }

        throw new ApiError(
          409,
          `Minimum withdraw amount is ${withdrawalConfig.minWithdrawXrp.toFixed(2)} XRP.`,
        );
      }

      const [withdrawDoc] = await Withdraw.create(
        [
          {
            email: resolvedEmail,
            amount: claimedBalances.totalBalance,
            wallet: normalizedWallet,
            status: "pending",
            isActive: true,
            withdrawalDate: now,
          },
        ],
        { session },
      );

      const withdrawId = String(withdrawDoc._id);

      await syncUserWalletId({
        uid,
        email: resolvedEmail,
        walletId: normalizedWallet,
        session,
      });

      await Promise.all([
        DailyReward.updateMany(
          { email: resolvedEmail, status: "claimed", isActive: true },
          {
            $set: {
              status: "withdrawn",
              withdrawalDate: now,
            },
          },
          { session },
        ),
        Reward.updateMany(
          { email: resolvedEmail, status: "claimed", isActive: true },
          {
            $set: {
              status: "withdrawn",
              withdrawalDate: now,
              wallet: normalizedWallet,
              withdrawId,
            },
          },
          { session },
        ),
        SurpriseGift.updateMany(
          { email: resolvedEmail, status: "claimed", isActive: true },
          {
            $set: {
              status: "withdrawn",
              withdrawalDate: now,
            },
          },
          { session },
        ),
        MissionSubmission.updateMany(
          { email: resolvedEmail, status: "verified", isActive: true },
          {
            $set: {
              status: "withdrawn",
              withdrawalDate: now,
              withdrawId,
            },
          },
          { session },
        ),
        ReferralReward.updateMany(
          { referrer: resolvedEmail, status: "claimed", isActive: true },
          {
            $set: {
              status: "withdrawn",
              withdrawalDate: now,
              wallet: normalizedWallet,
              withdrawId,
            },
          },
          { session },
        ),
      ]);

      responsePayload = {
        withdraw: withdrawDoc.toObject(),
        balancesBeforeWithdrawal: claimedBalances,
        balancesAfterWithdrawal: {
          dailyRewardBalance: 0,
          referralRewardsBalance: 0,
          miningBalance: 0,
          surpriseGiftBalance: 0,
          missionBalance: 0,
          totalBalance: 0,
        },
        config: withdrawalConfig,
      };
    });

    return responsePayload;
  } finally {
    await session.endSession();
  }
};

export const withdrawService = {
  getPaidTransactions,
  getPendingTransactions,
  getWithdrawEligibility,
  requestWithdraw,
};
