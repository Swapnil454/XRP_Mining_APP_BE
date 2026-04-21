import ReferralReward from "../models/referralReward.model.js";
import User from "../models/user.model.js";
import { userService } from "./user.service.js";
import { ApiError } from "../utils/ApiError.js";
import { buildPagination, parsePaginationQuery } from "../utils/pagination.js";

const REFERRAL_REWARD_HISTORICAL_STATUSES = ["claimed", "withdrawn"];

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

  throw new ApiError(400, "Unable to resolve user email for referral rewards.");
};

const getReferralHistory = async ({ uid, email, page, limit }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });
  const paginationInput = parsePaginationQuery({ page, limit });
  const match = {
    referrer: resolvedEmail,
    status: { $in: REFERRAL_REWARD_HISTORICAL_STATUSES },
    isActive: true,
  };

  const [totalItems, rewards] = await Promise.all([
    ReferralReward.countDocuments(match),
    ReferralReward.find(match)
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

const getReferralSummary = async ({ uid, email }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });

  const summaryData = await ReferralReward.aggregate([
    {
      $match: {
        referrer: resolvedEmail,
        status: { $in: REFERRAL_REWARD_HISTORICAL_STATUSES },
        isActive: true,
      },
    },
    {
      $group: {
        _id: "$referrer",
        latestClaimAt: { $max: "$claimDate" },
        totalReferralClaims: { $sum: 1 },
        totalRewards: { $sum: "$reward" },
        uniqueInviteesSet: { $addToSet: "$invitee" },
      },
    },
    {
      $project: {
        _id: 0,
        latestClaimAt: 1,
        totalReferralClaims: 1,
        totalRewards: 1,
        uniqueInvitees: { $size: "$uniqueInviteesSet" },
      },
    },
  ]);

  if (!summaryData.length) {
    return {
      latestClaimAt: null,
      totalReferralClaims: 0,
      totalRewards: 0,
      uniqueInvitees: 0,
    };
  }

  return summaryData[0];
};

const getMyInvitees = async ({ uid, email, page, limit }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });
  const paginationInput = parsePaginationQuery({ page, limit });
  const match = {
    referredBy: resolvedEmail,
  };

  const [totalItems, invitees] = await Promise.all([
    User.countDocuments(match),
    User.find(match)
      .sort({ createdDate: -1, createdAt: -1 })
      .skip(paginationInput.skip)
      .limit(paginationInput.limit)
      .select({
        uid: 1,
        email: 1,
        name: 1,
        imageUrl: 1,
        status: 1,
        createdDate: 1,
      })
      .lean(),
  ]);

  return {
    items: invitees,
    pagination: buildPagination({
      page: paginationInput.page,
      limit: paginationInput.limit,
      totalItems,
    }),
  };
};

export const referralRewardService = {
  getReferralHistory,
  getMyInvitees,
  getReferralSummary,
};
