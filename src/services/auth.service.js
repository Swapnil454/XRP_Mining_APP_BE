import { auth } from "../config/firebaseAdmin.js";
import { userService } from "./user.service.js";
import { ApiError } from "../utils/ApiError.js";

const validateIdTokenPayload = (payload, { requireFullName = false } = {}) => {
  if (!payload?.idToken || typeof payload.idToken !== "string") {
    throw new ApiError(400, "Firebase idToken is required.");
  }

  if (requireFullName) {
    const fullName = payload.fullName?.trim();

    if (!fullName || fullName.length < 2) {
      throw new ApiError(400, "Full name must be at least 2 characters long.");
    }
  }
};

const getUserRecordFromToken = async (idToken) => {
  try {
    const decodedToken = await auth.verifyIdToken(idToken);
    const userRecord = await auth.getUser(decodedToken.uid);

    return { decodedToken, userRecord };
  } catch {
    throw new ApiError(401, "Invalid or expired Firebase token.");
  }
};

const mapProviderIds = (userRecord) =>
  userRecord.providerData
    .map((provider) => provider.providerId)
    .filter(Boolean);

const normalizeReferralCode = (referralCode) => {
  if (typeof referralCode !== "string") {
    return "";
  }

  const normalizedReferralCode = referralCode.trim().toLowerCase();
  return normalizedReferralCode;
};

const validateReferralAssignment = async ({
  userEmail,
  referralCode,
  existingReferralCode,
}) => {
  const normalizedReferralCode = normalizeReferralCode(referralCode);
  const normalizedUserEmail = normalizeReferralCode(userEmail);
  const normalizedExistingReferralCode =
    normalizeReferralCode(existingReferralCode);

  if (!normalizedReferralCode) {
    return {
      isIdempotent: false,
      normalizedReferralCode: "",
    };
  }

  if (normalizedExistingReferralCode) {
    if (normalizedExistingReferralCode === normalizedReferralCode) {
      return {
        isIdempotent: true,
        normalizedReferralCode,
      };
    }

    throw new ApiError(
      409,
      "Referral code is already set and cannot be changed.",
    );
  }

  if (!normalizedUserEmail) {
    throw new ApiError(
      400,
      "Unable to resolve user email for referral assignment.",
    );
  }

  if (normalizedUserEmail === normalizedReferralCode) {
    throw new ApiError(400, "You cannot apply your own referral code.");
  }

  const referrerUser = await userService.getMongoUserByEmail(
    normalizedReferralCode,
  );
  if (!referrerUser) {
    throw new ApiError(404, "Referral code does not exist.");
  }

  const normalizedReferrerReferral = normalizeReferralCode(
    referrerUser.referredBy,
  );
  if (
    normalizedReferrerReferral &&
    normalizedReferrerReferral === normalizedUserEmail
  ) {
    throw new ApiError(400, "Circular referral relationship is not allowed.");
  }

  return {
    isIdempotent: false,
    normalizedReferralCode,
  };
};

const registerUser = async (payload) => {
  validateIdTokenPayload(payload, { requireFullName: true });

  const { userRecord } = await getUserRecordFromToken(payload.idToken);
  const currentUserProfile = await userService.getUserByUid(userRecord.uid);
  const validationResult = await validateReferralAssignment({
    userEmail: userRecord.email,
    referralCode: payload.referralCode,
    existingReferralCode: currentUserProfile?.referralCode,
  });

  const resolvedReferralCode =
    validationResult.normalizedReferralCode || undefined;

  return userService.upsertUserProfile({
    uid: userRecord.uid,
    email: userRecord.email,
    fullName: payload.fullName?.trim(),
    displayName: userRecord.displayName,
    referralCode: resolvedReferralCode,
    emailVerified: userRecord.emailVerified,
    photoURL: userRecord.photoURL,
    providerIds: mapProviderIds(userRecord),
  });
};

const loginUser = async (payload) => {
  validateIdTokenPayload(payload);

  const { userRecord } = await getUserRecordFromToken(payload.idToken);

  return userService.upsertUserProfile({
    uid: userRecord.uid,
    email: userRecord.email,
    displayName: userRecord.displayName,
    emailVerified: userRecord.emailVerified,
    photoURL: userRecord.photoURL,
    providerIds: mapProviderIds(userRecord),
  });
};

const getAuthenticatedUser = async (uid) => {
  const userRecord = await auth.getUser(uid);

  return userService.upsertUserProfile({
    uid: userRecord.uid,
    email: userRecord.email,
    displayName: userRecord.displayName,
    emailVerified: userRecord.emailVerified,
    photoURL: userRecord.photoURL,
    providerIds: mapProviderIds(userRecord),
  });
};

const updateAuthenticatedUserProfile = async ({
  uid,
  name,
  imageFile,
  imageUrl,
}) => {
  return userService.updateProfile({
    uid,
    name,
    imageFile,
    imageUrl,
  });
};

const applyReferralCode = async ({ uid, referralCode }) => {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";

  if (!normalizedUid) {
    throw new ApiError(400, "uid is required.");
  }

  const currentUserProfile = await userService.getUserByUid(normalizedUid);
  if (!currentUserProfile) {
    throw new ApiError(404, "User profile not found.");
  }

  const validationResult = await validateReferralAssignment({
    userEmail: currentUserProfile.email,
    referralCode,
    existingReferralCode: currentUserProfile.referralCode,
  });

  if (validationResult.isIdempotent) {
    return currentUserProfile;
  }

  if (!validationResult.normalizedReferralCode) {
    throw new ApiError(400, "referralCode is required.");
  }

  return userService.updateReferralCode({
    uid: normalizedUid,
    referralCode: validationResult.normalizedReferralCode,
  });
};

const deleteUser = async (uid) => {
  try {
    await auth.deleteUser(uid);
  } catch (error) {
    if (error.code !== "auth/user-not-found") {
      throw new ApiError(500, "Failed to delete user from Firebase Auth.");
    }
  }

  await userService.deleteUserRecord(uid);
};

export const authService = {
  registerUser,
  loginUser,
  getAuthenticatedUser,
  updateAuthenticatedUserProfile,
  applyReferralCode,
  deleteUser,
};
