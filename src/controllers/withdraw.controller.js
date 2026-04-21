import { withdrawService } from "../services/withdraw.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const request = asyncHandler(async (req, res) => {
  const result = await withdrawService.requestWithdraw({
    uid: req.user?.uid,
    email: req.user?.email,
    wallet: req.body?.wallet,
  });

  res.status(201).json({
    success: true,
    message: "Withdrawal request created successfully.",
    data: result,
  });
});

export const withdrawController = {
  request,
};
