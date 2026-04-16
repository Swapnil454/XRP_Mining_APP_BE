import { surpriseGiftService } from "../services/surpriseGift.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const claim = asyncHandler(async (req, res) => {
  const result = await surpriseGiftService.claimSurpriseGift({
    uid: req.user?.uid,
    email: req.user?.email,
  });

  res.status(201).json({
    success: true,
    message: "Surprise gift claimed successfully.",
    data: result,
  });
});

const status = asyncHandler(async (req, res) => {
  const surpriseGiftStatus = await surpriseGiftService.getSurpriseGiftStatus({
    uid: req.user?.uid,
    email: req.user?.email,
  });

  res.status(200).json({
    success: true,
    message: "Surprise gift status fetched successfully.",
    data: {
      surpriseGiftStatus,
    },
  });
});

const mine = asyncHandler(async (req, res) => {
  const result = await surpriseGiftService.getMySurpriseGifts({
    uid: req.user?.uid,
    email: req.user?.email,
    page: req.query.page,
    limit: req.query.limit,
  });

  res.status(200).json({
    success: true,
    message: "Surprise gift history fetched successfully.",
    data: {
      surpriseGifts: result.items,
      pagination: result.pagination,
    },
  });
});

export const surpriseGiftController = {
  claim,
  mine,
  status,
};
