import GlobalSetting from "../models/globalSetting.model.js";
import SurpriseGift from "../models/surpriseGift.model.js";
import { ApiError } from "../utils/ApiError.js";
import { buildPagination, parsePaginationQuery } from "../utils/pagination.js";
import { loadXrpDollarValue } from "./rateConfig.service.js";
import { userService } from "./user.service.js";

const SURPRISE_GIFT_CONFIG_TYPE = "SURPRISE_GIFT_CONFIG";
const XRP_DECIMALS = 10;
const SURPRISE_GIFT_HISTORICAL_STATUSES = ["claimed", "withdrawn"];

const roundToXrpPrecision = (value) =>
  Number(Number(value).toFixed(XRP_DECIMALS));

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
    "Email is required to claim or fetch surprise gift details for this user.",
  );
};

const loadSurpriseGiftConfig = async () => {
  const setting = await GlobalSetting.findOne({ type: SURPRISE_GIFT_CONFIG_TYPE }).lean();

  if (!setting) {
    throw new ApiError(404, "SURPRISE_GIFT_CONFIG global setting not found.");
  }

  const config = setting.surpriseGiftConfig;
  const usdValue = Number(
    config?.usdValue !== undefined && config?.usdValue !== null
      ? config.usdValue
      : config?.amount,
  );
  const cooldownSeconds = Number(config?.cooldownSeconds);

  if (!Number.isFinite(usdValue) || usdValue <= 0) {
    throw new ApiError(
      400,
      "SURPRISE_GIFT_CONFIG.usdValue must be a number greater than zero (legacy amount is accepted).",
    );
  }

  if (!Number.isInteger(cooldownSeconds) || cooldownSeconds < 0) {
    throw new ApiError(
      400,
      "SURPRISE_GIFT_CONFIG.cooldownSeconds must be an integer greater than or equal to zero.",
    );
  }

  return {
    usdValue,
    cooldownSeconds,
  };
};

const resolveSurpriseGiftXrpAmount = async () => {
  const [{ usdValue, cooldownSeconds }, xrpDollarValue] = await Promise.all([
    loadSurpriseGiftConfig(),
    loadXrpDollarValue(),
  ]);

  const xrpAmount = roundToXrpPrecision(usdValue / xrpDollarValue);

  if (!Number.isFinite(xrpAmount) || xrpAmount <= 0) {
    throw new ApiError(
      400,
      "Derived surprise gift XRP amount must be greater than zero.",
    );
  }

  return {
    amount: xrpAmount,
    cooldownSeconds,
  };
};

const getLatestClaimForEmail = async (email) =>
  SurpriseGift.findOne({ email, status: "claimed", isActive: true }).sort({
    claimedAt: -1,
    createdAt: -1,
  });

const buildStatusPayload = ({
  latestClaim,
  cooldownSeconds,
  amount,
  now = new Date(),
}) => {
  if (!latestClaim) {
    return {
      amount,
      claimable: true,
      cooldownSeconds,
      lastClaimAt: null,
      nextClaimAt: null,
      remainingSeconds: 0,
    };
  }

  const lastClaimAt = new Date(latestClaim.claimedAt);
  const nextClaimAt = new Date(lastClaimAt.getTime() + cooldownSeconds * 1000);
  const remainingSeconds = Math.max(
    0,
    Math.ceil((nextClaimAt.getTime() - now.getTime()) / 1000),
  );

  return {
    amount,
    claimable: remainingSeconds === 0,
    cooldownSeconds,
    lastClaimAt,
    nextClaimAt: remainingSeconds === 0 ? null : nextClaimAt,
    remainingSeconds,
  };
};

const claimSurpriseGift = async ({ uid, email }) => {
  const [resolvedEmail, config] = await Promise.all([
    resolveUserEmail({ uid, email }),
    resolveSurpriseGiftXrpAmount(),
  ]);

  const latestClaim = await getLatestClaimForEmail(resolvedEmail);
  const status = buildStatusPayload({
    latestClaim,
    cooldownSeconds: config.cooldownSeconds,
    amount: config.amount,
  });

  if (!status.claimable) {
    throw new ApiError(
      429,
      `Surprise gift cooldown active. ${status.remainingSeconds} seconds remaining.`,
      {
        cooldownSeconds: status.cooldownSeconds,
        nextClaimAt: status.nextClaimAt,
        remainingSeconds: status.remainingSeconds,
      },
    );
  }

  const surpriseGift = await SurpriseGift.create({
    email: resolvedEmail,
    amount: config.amount,
    claimedAt: new Date(),
    status: "claimed",
    isActive: true,
    withdrawalDate: null,
  });

  const postClaimStatus = buildStatusPayload({
    latestClaim: surpriseGift,
    cooldownSeconds: config.cooldownSeconds,
    amount: config.amount,
    now: surpriseGift.claimedAt,
  });

  return {
    surpriseGift,
    status: postClaimStatus,
  };
};

const getSurpriseGiftStatus = async ({ uid, email }) => {
  const [resolvedEmail, config] = await Promise.all([
    resolveUserEmail({ uid, email }),
    resolveSurpriseGiftXrpAmount(),
  ]);

  const latestClaim = await getLatestClaimForEmail(resolvedEmail);
  return buildStatusPayload({
    latestClaim,
    cooldownSeconds: config.cooldownSeconds,
    amount: config.amount,
  });
};

const getMySurpriseGifts = async ({ uid, email, page, limit }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });
  const paginationInput = parsePaginationQuery({ page, limit });
  const match = {
    email: resolvedEmail,
    status: { $in: SURPRISE_GIFT_HISTORICAL_STATUSES },
    isActive: true,
  };

  const [totalItems, surpriseGifts] = await Promise.all([
    SurpriseGift.countDocuments(match),
    SurpriseGift.find(match)
      .sort({ claimedAt: -1 })
      .skip(paginationInput.skip)
      .limit(paginationInput.limit)
      .lean(),
  ]);

  return {
    items: surpriseGifts,
    pagination: buildPagination({
      page: paginationInput.page,
      limit: paginationInput.limit,
      totalItems,
    }),
  };
};

export const surpriseGiftService = {
  claimSurpriseGift,
  getMySurpriseGifts,
  getSurpriseGiftStatus,
};
