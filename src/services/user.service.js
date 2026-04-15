import { randomUUID } from "crypto";

import env from "../config/env.js";
import { db } from "../config/firebaseAdmin.js";
import User from "../models/user.model.js";

const usersCollection = db.collection(env.firestoreUsersCollection);

const DEFAULT_WALLET_BALANCE = "0.0000000000 XRP";
const DEFAULT_MINING_RATE = "0.0032 XRP/hour";

const normalizeEmail = (email) =>
  typeof email === "string" && email.trim()
    ? email.trim().toLowerCase()
    : null;

const toIsoString = (value) => {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
};

const buildDefaultActivity = () => [
  {
    id: "welcome-bonus",
    title: "Welcome Bonus",
    timeLabel: "Just now",
    amount: "+0.0000000000 XRP",
  },
];

const resolveAccountType = ({ providerIds, existingAccountType }) => {
  const providers = Array.isArray(providerIds) ? providerIds : [];

  if (providers.includes("google.com")) {
    return "google";
  }

  if (providers.includes("apple.com")) {
    return "apple";
  }

  if (providers.includes("phone")) {
    return "phone";
  }

  if (providers.includes("password")) {
    return "email";
  }

  if (providers.length > 0) {
    return providers[0].replace(".com", "");
  }

  return existingAccountType || "email";
};

const resolveUserName = ({ fullName, displayName, existingName, email }) =>
  fullName ||
  displayName ||
  existingName ||
  (email ? email.split("@")[0] : "") ||
  "Mining Account";

const buildWalletAddress = (uid) => `xrp-${String(uid || "").slice(0, 12)}`;

const buildWalletView = ({ uid, miningRate = DEFAULT_MINING_RATE }) => ({
  address: buildWalletAddress(uid),
  balance: DEFAULT_WALLET_BALANCE,
  miningRate,
  totalEarnings: DEFAULT_WALLET_BALANCE,
});

const buildUserProfilePayload = ({
  existingUser,
  uid,
  email,
  name,
  walletId,
  referralCode,
  photoURL,
  providerIds,
}) => {
  const normalizedEmail = normalizeEmail(email) || normalizeEmail(existingUser?.email);
  const normalizedReferredBy =
    referralCode !== undefined
      ? normalizeEmail(referralCode)
      : normalizeEmail(existingUser?.referredBy);

  return {
    uid,
    email: normalizedEmail,
    name,
    walletId,
    accountType: resolveAccountType({
      providerIds,
      existingAccountType: existingUser?.accountType,
    }),
    referredBy: normalizedReferredBy,
    status: existingUser?.status || "active",
    bannedDate: existingUser?.bannedDate || null,
    bannedReason: existingUser?.bannedReason || "",
    deletedDate: existingUser?.deletedDate || null,
    createdDate: existingUser?.createdDate || new Date(),
    imageUrl: photoURL || existingUser?.imageUrl || null,
    devices: Array.isArray(existingUser?.devices) ? existingUser.devices : [],
  };
};

const buildFirestoreUserPayload = (userProfile) => ({
  uid: userProfile.uid,
  email: userProfile.email,
  name: userProfile.name,
  walletId: userProfile.walletId,
  accountType: userProfile.accountType,
  referredBy: userProfile.referredBy,
  status: userProfile.status,
  bannedDate: userProfile.bannedDate || null,
  bannedReason: userProfile.bannedReason || "",
  deletedDate: userProfile.deletedDate || null,
  createdDate: userProfile.createdDate,
  imageUrl: userProfile.imageUrl,
  devices: userProfile.devices || [],
});

const mapUserProfileResponse = ({
  user,
  fullName = null,
  displayName = null,
  photoURL = null,
  providerIds = null,
  emailVerified = false,
}) => {
  const resolvedName =
    fullName ||
    displayName ||
    user?.name ||
    (user?.email ? user.email.split("@")[0] : "") ||
    "Mining Account";
  const createdAt = toIsoString(user?.createdAt) || new Date().toISOString();
  const updatedAt = toIsoString(user?.updatedAt) || createdAt;
  const normalizedProviderIds =
    Array.isArray(providerIds) && providerIds.length > 0
      ? providerIds
      : user?.accountType === "google"
        ? ["google.com"]
        : ["password"];
  const resolvedPhoto = photoURL || user?.imageUrl || null;

  return {
    uid: user?.uid || null,
    email: user?.email || null,
    activity: buildDefaultActivity(),
    createdAt,
    updatedAt,
    lastLoginAt: new Date().toISOString(),
    displayName: resolvedName,
    emailVerified: Boolean(emailVerified),
    fullName: resolvedName,
    photoURL: resolvedPhoto,
    providerIds: normalizedProviderIds,
    referralCode: user?.referredBy || null,
    wallet: buildWalletView({ uid: user?.uid }),
  };
};

const getMongoUserByUid = async (uid, { lean = true } = {}) => {
  if (!uid) {
    return null;
  }

  const query = User.findOne({ uid });
  return lean ? query.lean() : query;
};

const getMongoUserByEmail = async (email, { lean = true } = {}) => {
  if (!email) {
    return null;
  }

  const query = User.findOne({ email });
  return lean ? query.lean() : query;
};

const getFirestoreUserByUid = async (uid) => {
  if (!uid) {
    return null;
  }

  try {
    const documentSnapshot = await usersCollection.doc(uid).get();

    if (!documentSnapshot.exists) {
      return null;
    }

    return documentSnapshot.data();
  } catch {
    return null;
  }
};

const getUserByUid = async (uid) => {
  if (!uid) {
    return null;
  }

  const mongoUser = await getMongoUserByUid(uid, { lean: true });
  if (mongoUser) {
    return mapUserProfileResponse({ user: mongoUser });
  }

  const firestoreUser = await getFirestoreUserByUid(uid);
  if (!firestoreUser) {
    return null;
  }

  return mapUserProfileResponse({ user: firestoreUser });
};

const upsertUserProfile = async (userInput) => {
  const normalizedEmail = normalizeEmail(userInput.email);
  const uid = userInput.uid;

  if (!normalizedEmail) {
    throw new Error("Email is required to upsert user profile.");
  }

  if (!uid || typeof uid !== "string") {
    throw new Error("uid is required to upsert user profile.");
  }

  const existingUser =
    (await getMongoUserByUid(uid, { lean: true })) ||
    (await getMongoUserByEmail(normalizedEmail, { lean: true })) ||
    (await getFirestoreUserByUid(uid));

  const resolvedName = resolveUserName({
    fullName: userInput.fullName?.trim(),
    displayName: userInput.displayName?.trim(),
    existingName: existingUser?.name,
    email: normalizedEmail,
  });
  const resolvedWalletId =
    existingUser?.walletId && String(existingUser.walletId).trim()
      ? String(existingUser.walletId).trim()
      : randomUUID();

  const userProfile = buildUserProfilePayload({
    existingUser,
    uid,
    email: normalizedEmail,
    name: resolvedName,
    walletId: resolvedWalletId,
    referralCode: userInput.referralCode,
    photoURL: userInput.photoURL,
    providerIds: userInput.providerIds,
  });

  const firestorePayload = buildFirestoreUserPayload(userProfile);
  let mongoUser = null;

  try {
    mongoUser = await User.findOneAndUpdate(
      { uid },
      { $set: userProfile },
      {
        new: true,
        runValidators: true,
        upsert: true,
        setDefaultsOnInsert: true,
      },
    );
  } catch {
    // Firestore remains as a fallback persistence layer if MongoDB is unavailable.
  }

  try {
    await usersCollection.doc(uid).set(firestorePayload, { merge: true });
  } catch {
    return mapUserProfileResponse({
      user: mongoUser || userProfile,
      fullName: userInput.fullName,
      displayName: userInput.displayName,
      photoURL: userInput.photoURL,
      providerIds: userInput.providerIds,
      emailVerified: userInput.emailVerified,
    });
  }

  return mapUserProfileResponse({
    user: mongoUser || userProfile,
    fullName: userInput.fullName,
    displayName: userInput.displayName,
    photoURL: userInput.photoURL,
    providerIds: userInput.providerIds,
    emailVerified: userInput.emailVerified,
  });
};

const deleteUserRecord = async (uid) => {
  try {
    await User.findOneAndDelete({ uid });
  } catch {
    // Silent fail for MongoDB
  }

  try {
    await usersCollection.doc(uid).delete();
  } catch {
    // Silent fail for Firestore
  }
};

export const userService = {
  deleteUserRecord,
  getUserByUid,
  upsertUserProfile,
};
