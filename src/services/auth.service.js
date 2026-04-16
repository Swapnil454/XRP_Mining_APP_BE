import bcrypt from "bcrypt";

import { auth } from "../config/firebaseAdmin.js";
import { userService } from "./user.service.js";
import { ApiError } from "../utils/ApiError.js";

const PASSWORD_MIN_LENGTH = 6;
const BCRYPT_COST_FACTOR = 12;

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

const validatePasswordPayload = (password, { required = false } = {}) => {
  if (!required && (password === undefined || password === null)) {
    return null;
  }

  if (typeof password !== "string" || password.length < PASSWORD_MIN_LENGTH) {
    throw new ApiError(
      400,
      `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`,
    );
  }

  return password;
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

const isEmailPasswordProvider = ({ providerIds, credentialUser }) => {
  const normalizedProviderIds = Array.isArray(providerIds) ? providerIds : [];
  const hasEmailProvider = normalizedProviderIds.includes("password");
  const dbAccountType = String(credentialUser?.accountType || "").trim().toLowerCase();

  return hasEmailProvider || dbAccountType === "email";
};

const registerUser = async (payload) => {
  validateIdTokenPayload(payload, { requireFullName: true });

  const { userRecord } = await getUserRecordFromToken(payload.idToken);
  const providerIds = mapProviderIds(userRecord);
  const requiresPassword = providerIds.includes("password");
  const password = validatePasswordPayload(payload.password, {
    required: requiresPassword,
  });

  const user = await userService.upsertUserProfile({
    uid: userRecord.uid,
    email: userRecord.email,
    fullName: payload.fullName?.trim(),
    displayName: userRecord.displayName,
    referralCode: payload.referralCode?.trim() || "",
    emailVerified: userRecord.emailVerified,
    photoURL: userRecord.photoURL,
    providerIds,
  });

  if (requiresPassword && password) {
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST_FACTOR);
    await userService.setPasswordHashByUid({
      uid: userRecord.uid,
      passwordHash,
    });
  }

  return user;
};

const loginUser = async (payload) => {
  validateIdTokenPayload(payload);

  const { userRecord } = await getUserRecordFromToken(payload.idToken);
  const providerIds = mapProviderIds(userRecord);
  const credentialUser = await userService.getAuthCredentialUser({
    uid: userRecord.uid,
    email: userRecord.email,
  });
  const requiresPassword = isEmailPasswordProvider({
    providerIds,
    credentialUser,
  });
  const password = validatePasswordPayload(payload.password, {
    required: requiresPassword,
  });

  const storedPasswordHash =
    typeof credentialUser?.passwordHash === "string"
      ? credentialUser.passwordHash.trim()
      : "";

  if (requiresPassword && storedPasswordHash) {
    const isPasswordValid = await bcrypt.compare(password, storedPasswordHash);

    if (!isPasswordValid) {
      throw new ApiError(401, "Invalid email or password.");
    }
  }

  const user = await userService.upsertUserProfile({
    uid: userRecord.uid,
    email: userRecord.email,
    displayName: userRecord.displayName,
    emailVerified: userRecord.emailVerified,
    photoURL: userRecord.photoURL,
    providerIds,
  });

  if (requiresPassword && !storedPasswordHash && password) {
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST_FACTOR);
    await userService.setPasswordHashByUid({
      uid: userRecord.uid,
      passwordHash,
    });
  }

  return user;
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

const updateAuthenticatedUserProfile = async ({ uid, name, imageFile }) => {
  return userService.updateProfile({
    uid,
    name,
    imageFile,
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
