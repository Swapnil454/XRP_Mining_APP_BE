import { adminUserService } from "../services/adminUser.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const banUser = asyncHandler(async (req, res) => {
  const status = await adminUserService.banUserByUid({
    uid: req.params.uid,
    reason: req.body?.reason,
  });

  res.status(200).json({
    success: true,
    message: "User banned successfully.",
    data: {
      uid: req.params.uid,
      status: status.status,
      bannedDate: status.bannedDate,
      bannedReason: status.bannedReason,
      reportOnlyAccess: true,
    },
  });
});

const unbanUser = asyncHandler(async (req, res) => {
  const status = await adminUserService.unbanUserByUid({
    uid: req.params.uid,
  });

  res.status(200).json({
    success: true,
    message: "User unbanned successfully.",
    data: {
      uid: req.params.uid,
      status: status.status,
      bannedDate: status.bannedDate,
      bannedReason: status.bannedReason,
      reportOnlyAccess: false,
    },
  });
});

const getBanStatus = asyncHandler(async (req, res) => {
  const status = await adminUserService.getBanStatusByUid({
    uid: req.params.uid,
  });

  res.status(200).json({
    success: true,
    message: "User ban status fetched successfully.",
    data: {
      uid: req.params.uid,
      ...status,
    },
  });
});

export const adminUserController = {
  banUser,
  getBanStatus,
  unbanUser,
};
