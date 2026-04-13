import { auth } from "../config/firebaseAdmin.js";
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
    req.user = decodedToken;
    next();
  } catch {
    throw new ApiError(401, "Invalid or expired authorization token.");
  }
});
