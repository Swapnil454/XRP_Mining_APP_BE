import User from "../models/user.model.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * POST /api/notifications/update-fcm-token
 * Body: { fcmToken: string }
 * Saves or updates the FCM token for the authenticated user.
 */
export const updateFcmToken = asyncHandler(async (req, res) => {
  const { fcmToken } = req.body;

  if (!fcmToken || typeof fcmToken !== "string" || !fcmToken.trim()) {
    throw new ApiError(400, "A valid fcmToken string is required.");
  }

  const uid = req.user?.uid;

  if (!uid) {
    throw new ApiError(401, "Unauthorized.");
  }

  const updatedUser = await User.findOneAndUpdate(
    { uid },
    { $set: { fcmToken: fcmToken.trim() } },
    { new: true, select: "fcmToken" }
  );

  if (!updatedUser) {
    throw new ApiError(404, "User not found.");
  }

  return res.status(200).json({
    success: true,
    message: "FCM token updated successfully.",
    data: {
      fcmToken: updatedUser.fcmToken
    }
  });
});
