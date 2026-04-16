import { leaderboardService } from "../services/leaderboard.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const xrpLeaderboard = asyncHandler(async (req, res) => {
  const leaderboard = await leaderboardService.getXrpLeaderboard({
    uid: req.user?.uid,
    email: req.user?.email,
    page: req.query.page,
    limit: req.query.limit,
  });

  res.status(200).json({
    success: true,
    message: "XRP leaderboard fetched successfully.",
    data: leaderboard,
  });
});

const referralLeaderboard = asyncHandler(async (req, res) => {
  const leaderboard = await leaderboardService.getReferralLeaderboard({
    uid: req.user?.uid,
    email: req.user?.email,
    page: req.query.page,
    limit: req.query.limit,
  });

  res.status(200).json({
    success: true,
    message: "Referral leaderboard fetched successfully.",
    data: leaderboard,
  });
});

export const leaderboardController = {
  xrpLeaderboard,
  referralLeaderboard,
};
