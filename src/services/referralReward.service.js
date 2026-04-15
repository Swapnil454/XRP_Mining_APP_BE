import ReferralReward from "../models/referralReward.model.js";
import { userService } from "./user.service.js";
import { ApiError } from "../utils/ApiError.js";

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

  throw new ApiError(400, "Unable to resolve user email for referral rewards.");
};

const getReferralHistory = async ({ uid, email }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });

  return ReferralReward.find({ referrer: resolvedEmail }).sort({ createdAt: -1 }).lean();
};

const getReferralSummary = async ({ uid, email }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });

  const summaryData = await ReferralReward.aggregate([
    {
      $match: {
        referrer: resolvedEmail,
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

export const referralRewardService = {
  getReferralHistory,
  getReferralSummary,
};
