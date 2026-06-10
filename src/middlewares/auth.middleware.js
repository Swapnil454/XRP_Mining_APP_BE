import { auth } from "../config/firebaseAdmin.js";
import { authService } from "../services/auth.service.js";
import { userService } from "../services/user.service.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const verifyTokenAndLoadAuthState = async (authorizationHeader) => {
  if (!authorizationHeader?.startsWith("Bearer ")) {
    throw new ApiError(401, "Authorization token is required.");
  }

  const idToken = authorizationHeader.split("Bearer ")[1]?.trim();

  if (!idToken) {
    throw new ApiError(401, "Authorization token is required.");
  }

  const decodedToken = await auth.verifyIdToken(idToken);
  const accountState = await userService.getUserAuthStateByUid(decodedToken.uid);

  return { accountState, decodedToken };
  
};

export const authenticateNormal = asyncHandler(async (req, _res, next) => {
  const authorizationHeader = req.headers.authorization;

  try {
    const { decodedToken, accountState } =
      await verifyTokenAndLoadAuthState(authorizationHeader);

    if (accountState.status === "deleted") {
      throw authService.buildAccountDeletedError(403);
    }

    if (accountState.status === "banned") {
      throw authService.buildAccountBannedError(
        accountState,
        403,
        "Your account is banned and can only submit/view reports.",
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

export const authenticateReportAccess = asyncHandler(async (req, _res, next) => {
  const authorizationHeader = req.headers.authorization;

  try {
    const { decodedToken, accountState } =
      await verifyTokenAndLoadAuthState(authorizationHeader);

    if (accountState.status === "deleted") {
      throw authService.buildAccountDeletedError(403);
    }

    req.user = decodedToken;
    req.accountState = accountState;
    next();
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    throw new ApiError(401, "Invalid or expired authorization token.");
  }
});

export const authenticate = authenticateNormal;
