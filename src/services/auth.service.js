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

const registerUser = async (payload) => {
  validateIdTokenPayload(payload, { requireFullName: true });

  const { userRecord } = await getUserRecordFromToken(payload.idToken);

  return userService.upsertUserProfile({
    uid: userRecord.uid,
    email: userRecord.email,
    fullName: payload.fullName?.trim(),
    displayName: userRecord.displayName,
    referralCode: payload.referralCode?.trim() || "",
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

const updateAuthenticatedUserProfile = async ({ uid, name, imageFile, imageUrl }) => {
  return userService.updateProfile({
    uid,
    name,
    imageFile,
    imageUrl,
  });
};

const deleteUser = async (uid) => {
  try {
    await auth.deleteUser(uid);
  } catch (error) {
    if (error.code !== 'auth/user-not-found') {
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
  deleteUser,
};
