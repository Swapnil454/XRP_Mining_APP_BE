import { balanceService } from "../services/balance.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const summary = asyncHandler(async (req, res) => {
  const summaryData = await balanceService.getBalanceSummary({
    uid: req.user?.uid,
    email: req.user?.email,
  });

  res.status(200).json({
    success: true,
    message: "Balance summary fetched successfully.",
    data: summaryData,
  });
});

const lifetime = asyncHandler(async (req, res) => {
  const lifetimeData = await balanceService.getLifetimeBalance({
    uid: req.user?.uid,
    email: req.user?.email,
  });

  res.status(200).json({
    success: true,
    message: "Lifetime balance fetched successfully.",
    data: lifetimeData,
  });
});

const history = asyncHandler(async (req, res) => {
  const historyData = await balanceService.getBalanceHistory({
    uid: req.user?.uid,
    email: req.user?.email,
    range: req.query?.range,
  });

  res.status(200).json({
    success: true,
    message: "Balance history fetched successfully.",
    data: historyData,
  });
});

export const balanceController = {
  history,
  lifetime,
  summary,
};
