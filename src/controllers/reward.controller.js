import { rewardService } from "../services/reward.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const start = asyncHandler(async (req, res) => {
  const { selectedHour, selectedMiningPower, adWatched } = req.body;

  const reward = await rewardService.startMining({
    uid: req.user?.uid,
    email: req.user?.email,
    selectedHour,
    selectedMiningPower,
    adWatched: adWatched === true,
  });

  res.status(201).json({
    success: true,
    message: "Mining session started successfully.",
    data: {
      reward,
    },
  });
});

const status = asyncHandler(async (req, res) => {
  const result = await rewardService.getMiningStatus({
    uid: req.user?.uid,
    email: req.user?.email,
  });

  res.status(200).json({
    success: true,
    message: "Mining status fetched successfully.",
    data: result,
  });
});

const boost = asyncHandler(async (req, res) => {
  const { multiplier } = req.body;

  const reward = await rewardService.boostMining({
    uid: req.user?.uid,
    email: req.user?.email,
    multiplier,
  });

  res.status(200).json({
    success: true,
    message: "Mining multiplier updated successfully.",
    data: {
      reward,
    },
  });
});

const claim = asyncHandler(async (req, res) => {
  const result = await rewardService.claimMining({
    uid: req.user?.uid,
    email: req.user?.email,
  });

  res.status(200).json({
    success: true,
    message: "Mining reward claimed successfully.",
    data: result,
  });
});

const history = asyncHandler(async (req, res) => {
  const result = await rewardService.getRewardHistory({
    uid: req.user?.uid,
    email: req.user?.email,
    page: req.query.page,
    limit: req.query.limit,
  });

  res.status(200).json({
    success: true,
    message: "Reward history fetched successfully.",
    data: {
      rewards: result.items,
      pagination: result.pagination,
    },
  });
});

export const rewardController = {
  boost,
  claim,
  history,
  start,
  status,
};
