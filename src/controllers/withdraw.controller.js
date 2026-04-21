import { withdrawService } from "../services/withdraw.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const eligibility = asyncHandler(async (req, res) => {
  const result = await withdrawService.getWithdrawEligibility({
    uid: req.user?.uid,
    email: req.user?.email,
  });

  res.status(200).json({
    success: true,
    message: "Withdrawal eligibility fetched successfully.",
    data: result,
  });
});

const pendingTransactions = asyncHandler(async (req, res) => {
  const result = await withdrawService.getPendingTransactions({
    uid: req.user?.uid,
    email: req.user?.email,
    page: req.query.page,
    limit: req.query.limit,
  });

  res.status(200).json({
    success: true,
    message: "Pending withdrawal transactions fetched successfully.",
    data: {
      transactions: result.items,
      pagination: result.pagination,
    },
  });
});

const paidTransactions = asyncHandler(async (req, res) => {
  const result = await withdrawService.getPaidTransactions({
    uid: req.user?.uid,
    email: req.user?.email,
    page: req.query.page,
    limit: req.query.limit,
  });

  res.status(200).json({
    success: true,
    message: "Paid withdrawal transactions fetched successfully.",
    data: {
      transactions: result.items,
      pagination: result.pagination,
    },
  });
});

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
  eligibility,
  paidTransactions,
  pendingTransactions,
  request,
};
