import env from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const ADMIN_SECRET_HEADER = "x-admin-internal-secret";

export const requireAdminInternalSecret = asyncHandler(
  async (req, _res, next) => {
    if (!env.adminInternalSecret) {
      throw new ApiError(
        500,
        "ADMIN_INTERNAL_SECRET is not configured on the server.",
      );
    }

    const incomingSecret = req.headers[ADMIN_SECRET_HEADER];
    const normalizedIncomingSecret = Array.isArray(incomingSecret)
      ? incomingSecret[0]
      : incomingSecret;

    if (
      typeof normalizedIncomingSecret !== "string" ||
      normalizedIncomingSecret.trim() !== env.adminInternalSecret
    ) {
      throw new ApiError(401, "Unauthorized admin request.");
    }

    next();
  },
);
