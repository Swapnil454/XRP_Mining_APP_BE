import { dailyRewardService } from "../services/dailyReward.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const claim = asyncHandler(async (req, res) => {
  const { day, plan } = req.body;

  const result = await dailyRewardService.claimDailyReward({
    uid: req.user?.uid,
    email: req.user?.email,
    day,
    plan,
  });

  res.status(201).json({
    success: true,
    message: "Daily reward claimed successfully.",
    data: result,
  });
});

const mine = asyncHandler(async (req, res) => {
  const rewards = await dailyRewardService.getMyDailyRewards({
    uid: req.user?.uid,
    email: req.user?.email,
  });

  res.status(200).json({
    success: true,
    message: "Daily rewards fetched successfully.",
    data: {
      rewards,
    },
  });
});

const config = asyncHandler(async (req, res) => {
  const rewardConfig = await dailyRewardService.getDailyRewardConfig({
    plan: req.query.plan,
  });

  res.status(200).json({
    success: true,
    message: "Daily reward configuration fetched successfully.",
    data: {
      rewardConfig,
    },
  });
});

export const dailyRewardController = {
  claim,
  mine,
  config,
};
