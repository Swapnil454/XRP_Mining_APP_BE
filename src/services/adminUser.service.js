import { auth } from "../config/firebaseAdmin.js";
import { userService } from "./user.service.js";
import { ApiError } from "../utils/ApiError.js";

const normalizeUid = (uid) => (typeof uid === "string" ? uid.trim() : "");

const banUserByUid = async ({ uid, reason }) => {
  const normalizedUid = normalizeUid(uid);
  const normalizedReason = typeof reason === "string" ? reason.trim() : "";

  if (!normalizedUid) {
    throw new ApiError(400, "uid is required.");
  }

  if (!normalizedReason) {
    throw new ApiError(400, "reason is required.");
  }

  const accountState = await userService.banUser({
    uid: normalizedUid,
    reason: normalizedReason,
  });

  try {
    await auth.revokeRefreshTokens(normalizedUid);
  } catch (error) {
    throw new ApiError(
      500,
      "User was marked as banned but Firebase token revocation failed.",
      { cause: error?.message || "unknown" },
    );
  }

  return accountState;
};

const unbanUserByUid = async ({ uid }) => {
  const normalizedUid = normalizeUid(uid);

  if (!normalizedUid) {
    throw new ApiError(400, "uid is required.");
  }

  return userService.unbanUser({ uid: normalizedUid });
};

const getBanStatusByUid = async ({ uid }) => {
  const normalizedUid = normalizeUid(uid);

  if (!normalizedUid) {
    throw new ApiError(400, "uid is required.");
  }

  const accountState = await userService.getUserAuthStateByUid(normalizedUid);
  return {
    status: accountState.status,
    bannedDate: accountState.bannedDate,
    bannedReason: accountState.bannedReason,
    reportOnlyAccess: accountState.status === "banned",
  };
};

export const adminUserService = {
  banUserByUid,
  getBanStatusByUid,
  unbanUserByUid,
};
