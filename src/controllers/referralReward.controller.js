import { referralRewardService } from "../services/referralReward.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const history = asyncHandler(async (req, res) => {
  const result = await referralRewardService.getReferralHistory({
    uid: req.user?.uid,
    email: req.user?.email,
    page: req.query.page,
    limit: req.query.limit,
  });

  res.status(200).json({
    success: true,
    message: "Referral reward history fetched successfully.",
    data: {
      rewards: result.items,
      pagination: result.pagination,
    },
  });
});

const summary = asyncHandler(async (req, res) => {
  const summaryData = await referralRewardService.getReferralSummary({
    uid: req.user?.uid,
    email: req.user?.email,
  });

  res.status(200).json({
    success: true,
    message: "Referral reward summary fetched successfully.",
    data: {
      summary: summaryData,
    },
  });
});

export const referralRewardController = {
  history,
  summary,
};
