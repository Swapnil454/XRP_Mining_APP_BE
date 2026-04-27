import { auth } from "../config/firebaseAdmin.js";
import { userService } from "./user.service.js";
import { ApiError } from "../utils/ApiError.js";

const ACCOUNT_DELETED_CODE = "ACCOUNT_DELETED";
const ACCOUNT_BANNED_CODE = "ACCOUNT_BANNED";
const ACCOUNT_ALREADY_EXISTS_CODE = "ACCOUNT_ALREADY_EXISTS";

const validateIdTokenPayload = (payload) => {
  if (!payload?.idToken || typeof payload.idToken !== "string") {
    throw new ApiError(400, "Firebase idToken is required.");
  }
};

const buildAccountDeletedError = (statusCode = 409) =>
  new ApiError(
    statusCode,
    "Your account is deleted. Do you want to reactivate your account?",
    null,
    ACCOUNT_DELETED_CODE,
    { canReactivate: true },
  );

const buildAccountBannedError = (
  accountState,
  statusCode = 403,
  message = "Your account has been banned.",
) =>
  new ApiError(statusCode, message, null, ACCOUNT_BANNED_CODE, {
    bannedDate: accountState?.bannedDate || null,
    bannedReason: accountState?.bannedReason || "",
    reportOnlyAccess: true,
  });

const buildAccountAlreadyExistsError = (
  statusCode = 409,
  message = "An account with this email already exists. Please sign in instead.",
) =>
  new ApiError(statusCode, message, null, ACCOUNT_ALREADY_EXISTS_CODE);

const resolveStatusFromRawCandidates = (byUid, byEmail) => {
  const candidateByUid = userService.resolveUserAuthState(byUid);
  if (candidateByUid.status !== "active") {
    return candidateByUid;
  }

  const candidateByEmail = userService.resolveUserAuthState(byEmail);
  if (candidateByEmail.status !== "active") {
    return candidateByEmail;
  }

  return candidateByUid.rawUser ? candidateByUid : candidateByEmail;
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
  validateIdTokenPayload(payload);

  const { userRecord } = await getUserRecordFromToken(payload.idToken);
  const resolvedFullName =
    payload.fullName?.trim() || userRecord.displayName?.trim() || "";

  if (!resolvedFullName || resolvedFullName.length < 2) {
    throw new ApiError(400, "Full name must be at least 2 characters long.");
  }

  const existingRawByUid = await userService.getRawUserByUid(userRecord.uid);
  const existingRawByEmail = existingRawByUid
    ? null
    : await userService.getRawUserByEmail(userRecord.email);

  const accountState = resolveStatusFromRawCandidates(
    existingRawByUid,
    existingRawByEmail,
  );

  if (accountState.status === "deleted") {
    throw buildAccountDeletedError(409);
  }

  if (accountState.status === "banned") {
    throw buildAccountBannedError(
      accountState,
      403,
      "Your account is banned and can only submit/view reports.",
    );
  }

  if (accountState.status === "active" && accountState.rawUser) {
    throw buildAccountAlreadyExistsError();
  }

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
    fullName: resolvedFullName,
    displayName: userRecord.displayName,
    referralCode: resolvedReferralCode,
    emailVerified: userRecord.emailVerified,
    photoURL: userRecord.photoURL,
    providerIds: mapProviderIds(userRecord),
    status: "active",
    bannedDate: null,
    bannedReason: "",
    deletedDate: null,
  });
};

const loginUser = async (payload) => {
  validateIdTokenPayload(payload);

  const { userRecord } = await getUserRecordFromToken(payload.idToken);
  const shouldReactivate = payload?.reactivate === true;
  const existingRawByUid = await userService.getRawUserByUid(userRecord.uid);
  const existingRawByEmail = existingRawByUid
    ? null
    : await userService.getRawUserByEmail(userRecord.email);

  const accountState = resolveStatusFromRawCandidates(
    existingRawByUid,
    existingRawByEmail,
  );

  if (accountState.status === "banned") {
    throw buildAccountBannedError(
      accountState,
      403,
      "Your account is banned and can only submit/view reports.",
    );
  }

  if (accountState.status === "deleted" && !shouldReactivate) {
    throw buildAccountDeletedError(409);
  }

  if (accountState.status === "deleted" && shouldReactivate) {
    await userService.reactivateUser({
      uid: userRecord.uid,
      email: userRecord.email,
    });
  }

  return userService.upsertUserProfile({
    uid: userRecord.uid,
    email: userRecord.email,
    displayName: userRecord.displayName,
    emailVerified: userRecord.emailVerified,
    photoURL: userRecord.photoURL,
    providerIds: mapProviderIds(userRecord),
    status: "active",
    bannedDate: null,
    bannedReason: "",
    deletedDate: null,
  });
};

const reactivateUserAccount = async (payload) => {
  validateIdTokenPayload(payload);

  const { userRecord } = await getUserRecordFromToken(payload.idToken);
  const existingRawByUid = await userService.getRawUserByUid(userRecord.uid);
  const existingRawByEmail = existingRawByUid
    ? null
    : await userService.getRawUserByEmail(userRecord.email);

  const accountState = resolveStatusFromRawCandidates(
    existingRawByUid,
    existingRawByEmail,
  );

  if (accountState.status === "banned") {
    throw buildAccountBannedError(
      accountState,
      403,
      "Your account is banned and can only submit/view reports.",
    );
  }

  await userService.reactivateUser({
    uid: userRecord.uid,
    email: userRecord.email,
  });

  return userService.upsertUserProfile({
    uid: userRecord.uid,
    email: userRecord.email,
    displayName: userRecord.displayName,
    emailVerified: userRecord.emailVerified,
    photoURL: userRecord.photoURL,
    providerIds: mapProviderIds(userRecord),
    status: "active",
    bannedDate: null,
    bannedReason: "",
    deletedDate: null,
  });
};

const getAuthenticatedUser = async (uid) => {
  const accountState = await userService.getUserAuthStateByUid(uid);

  if (accountState.status === "deleted") {
    throw buildAccountDeletedError(403);
  }

  if (accountState.status === "banned") {
    throw buildAccountBannedError(
      accountState,
      403,
      "Your account is banned and can only submit/view reports.",
    );
  }

  const userRecord = await auth.getUser(uid);

  return userService.upsertUserProfile({
    uid: userRecord.uid,
    email: userRecord.email,
    displayName: userRecord.displayName,
    emailVerified: userRecord.emailVerified,
    photoURL: userRecord.photoURL,
    providerIds: mapProviderIds(userRecord),
    status: "active",
    bannedDate: null,
    bannedReason: "",
    deletedDate: null,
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

const deleteUser = async ({ uid, email }) => {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";

  if (!normalizedUid) {
    throw new ApiError(400, "uid is required.");
  }

  await userService.softDeleteUser({
    uid: normalizedUid,
    email,
  });
};

export const authService = {
  ACCOUNT_ALREADY_EXISTS_CODE,
  ACCOUNT_BANNED_CODE,
  ACCOUNT_DELETED_CODE,
  applyReferralCode,
  buildAccountAlreadyExistsError,
  buildAccountBannedError,
  buildAccountDeletedError,
  deleteUser,
  getAuthenticatedUser,
  loginUser,
  reactivateUserAccount,
  registerUser,
  updateAuthenticatedUserProfile,
};
