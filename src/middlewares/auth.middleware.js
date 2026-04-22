import { auth } from "../config/firebaseAdmin.js";
import { userService } from "../services/user.service.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const authenticate = asyncHandler(async (req, _res, next) => {
  const authorizationHeader = req.headers.authorization;

  if (!authorizationHeader?.startsWith("Bearer ")) {
    throw new ApiError(401, "Authorization token is required.");
  }

  const idToken = authorizationHeader.split("Bearer ")[1]?.trim();

  if (!idToken) {
    throw new ApiError(401, "Authorization token is required.");
  }

  try {
    const decodedToken = await auth.verifyIdToken(idToken);
    const rawUser = await userService.getRawUserByUid(decodedToken.uid);

    if (rawUser?.status === "deleted") {
      throw new ApiError(
        403,
        "Your account is deleted. Please reactivate your account to continue.",
        null,
        "ACCOUNT_DELETED",
        { canReactivate: true },
      );
    }

    req.user = decodedToken;
    next();
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    throw new ApiError(401, "Invalid or expired authorization token.");
  }
});
