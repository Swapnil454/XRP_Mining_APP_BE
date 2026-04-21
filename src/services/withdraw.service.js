import mongoose from "mongoose";

import DailyReward from "../models/dailyReward.model.js";
import GlobalSetting from "../models/globalSetting.model.js";
import ReferralReward from "../models/referralReward.model.js";
import Reward from "../models/reward.model.js";
import SurpriseGift from "../models/surpriseGift.model.js";
import Withdraw from "../models/withdraw.model.js";
import { ApiError } from "../utils/ApiError.js";
import { userService } from "./user.service.js";

const WITHDRAWAL_CONFIG_TYPE = "WITHDRAWAL_CONFIG";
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
      match: { email, status: "claimed" },
      amountField: "totalEarned",
      session,
    }),
    aggregateTotal({
      model: SurpriseGift,
      match: { email, status: "claimed", isActive: true },
      amountField: "amount",
      session,
    }),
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

const validateWalletAddress = (wallet) => {
  const normalizedWallet = typeof wallet === "string" ? wallet.trim() : "";

  if (!normalizedWallet) {
    throw new ApiError(400, "wallet is required.");
  }

  return normalizedWallet;
};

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
      const latestWithdraw = await Withdraw.findOne({
        email: resolvedEmail,
        isActive: true,
      })
        .sort({ withdrawalDate: -1, createdAt: -1 })
        .session(session);

      if (latestWithdraw?.withdrawalDate) {
        const nextAllowedAt = new Date(
          new Date(latestWithdraw.withdrawalDate).getTime() +
            withdrawalConfig.cooldownDays * DAY_IN_MS,
        );

        if (now.getTime() < nextAllowedAt.getTime()) {
          throw new ApiError(
            409,
            `Withdrawal is on cooldown. Next withdrawal is allowed after ${nextAllowedAt.toISOString()}.`,
          );
        }
      }

      const claimedBalances = await getClaimedBalances({
        email: resolvedEmail,
        session,
      });

      if (claimedBalances.totalBalance < withdrawalConfig.minWithdrawXrp) {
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
          { email: resolvedEmail, status: "claimed" },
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
  requestWithdraw,
};
