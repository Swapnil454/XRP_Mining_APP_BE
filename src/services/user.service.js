import { randomUUID } from "crypto";

import cloudinary from "../config/cloudinary.js";
import env from "../config/env.js";
import { db } from "../config/firebaseAdmin.js";
import User from "../models/user.model.js";
import { ApiError } from "../utils/ApiError.js";

const usersCollection = db.collection(env.firestoreUsersCollection);

const DEFAULT_WALLET_BALANCE = "0.0000000000 XRP";
const DEFAULT_MINING_RATE = "0.0032 XRP/hour";

const normalizeEmail = (email) =>
  typeof email === "string" && email.trim() ? email.trim().toLowerCase() : null;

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

const resolveUserName = ({ fullName, displayName, existingName, email }) => {
  const normalizedFullName =
    typeof fullName === "string" && fullName.trim() ? fullName.trim() : "";
  const normalizedExistingName =
    typeof existingName === "string" && existingName.trim()
      ? existingName.trim()
      : "";
  const normalizedDisplayName =
    typeof displayName === "string" && displayName.trim()
      ? displayName.trim()
      : "";

  return (
    normalizedFullName ||
    normalizedExistingName ||
    normalizedDisplayName ||
    (email ? email.split("@")[0] : "") ||
    "Mining Account"
  );
};

const buildWalletAddress = (uid) => `xrp-${String(uid || "").slice(0, 12)}`;

const buildWalletView = ({ uid, miningRate = DEFAULT_MINING_RATE }) => ({
  address: buildWalletAddress(uid),
  balance: DEFAULT_WALLET_BALANCE,
  miningRate,
  totalEarnings: DEFAULT_WALLET_BALANCE,
});

const resolveUploadedImageUrl = (imageFile) => {
  if (!imageFile || typeof imageFile !== "object") {
    return null;
  }

  const fileUrlCandidates = [
    imageFile.path,
    imageFile.secure_url,
    imageFile.url,
  ];

  for (const candidate of fileUrlCandidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }

  return null;
};

const getCloudinaryPublicIdFromUrl = (imageUrl) => {
  if (typeof imageUrl !== "string" || !imageUrl.trim()) {
    return null;
  }

  let parsedUrl;

  try {
    parsedUrl = new URL(imageUrl);
  } catch {
    return null;
  }

  if (!parsedUrl.hostname.includes("res.cloudinary.com")) {
    return null;
  }

  const uploadMarker = "/upload/";
  const uploadIndex = parsedUrl.pathname.indexOf(uploadMarker);

  if (uploadIndex < 0) {
    return null;
  }

  const postUploadPath = parsedUrl.pathname.slice(
    uploadIndex + uploadMarker.length,
  );
  const rawSegments = postUploadPath.split("/").filter(Boolean);

  if (!rawSegments.length) {
    return null;
  }

  const versionIndex = rawSegments.findIndex((segment) =>
    /^v\d+$/.test(segment),
  );
  const relevantSegments =
    versionIndex >= 0 ? rawSegments.slice(versionIndex + 1) : rawSegments;

  if (!relevantSegments.length) {
    return null;
  }

  const lastSegment = relevantSegments[relevantSegments.length - 1];
  const extensionIndex = lastSegment.lastIndexOf(".");
  const normalizedLastSegment =
    extensionIndex > 0 ? lastSegment.slice(0, extensionIndex) : lastSegment;

  relevantSegments[relevantSegments.length - 1] = normalizedLastSegment;

  return decodeURIComponent(relevantSegments.join("/"));
};

const deleteCloudinaryAssetBestEffort = async (imageUrl) => {
  const publicId = getCloudinaryPublicIdFromUrl(imageUrl);

  if (!publicId) {
    return;
  }

  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.error(
      "Failed to delete previous profile image from Cloudinary:",
      error,
    );
  }
};

const buildUserProfilePayload = ({
  existingUser,
  uid,
  email,
  name,
  walletId,
  referralCode,
  photoURL,
  providerIds,
  status,
  bannedDate,
  bannedReason,
  deletedDate,
}) => {
  const normalizedEmail =
    normalizeEmail(email) || normalizeEmail(existingUser?.email);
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
    status:
      status && !["deleted", "banned"].includes(existingUser?.status)
        ? status
        : existingUser?.status || status || "active",
    bannedDate:
      bannedDate !== undefined ? bannedDate : existingUser?.bannedDate || null,
    bannedReason:
      bannedReason !== undefined
        ? bannedReason
        : existingUser?.bannedReason || "",
    deletedDate:
      deletedDate !== undefined
        ? deletedDate
        : existingUser?.deletedDate || null,
    createdDate: existingUser?.createdDate || new Date(),
    imageUrl: existingUser?.imageUrl || photoURL || null,
    devices: Array.isArray(existingUser?.devices) ? existingUser.devices : [],
    termsAccepted: existingUser?.termsAccepted || false,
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
  termsAccepted: userProfile.termsAccepted || false,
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
    user?.name ||
    fullName ||
    displayName ||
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
  const resolvedPhoto = user?.imageUrl || photoURL || null;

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
    status:
      user?.status === "banned" || user?.status === "deleted"
        ? user.status
        : "active",
    bannedReason: user?.bannedReason || "",
    bannedDate: toIsoString(user?.bannedDate),
    wallet: buildWalletView({ uid: user?.uid }),
    termsAccepted: Boolean(user?.termsAccepted),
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

    return {
      uid,
      ...documentSnapshot.data(),
    };
  } catch {
    return null;
  }
};

const getRawUserByUid = async (uid) => {
  if (!uid) {
    return null;
  }

  const mongoUser = await getMongoUserByUid(uid, { lean: true });
  if (mongoUser) {
    return mongoUser;
  }

  return getFirestoreUserByUid(uid);
};

const getRawUserByEmail = async (email) => {
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail) {
    return null;
  }

  return getMongoUserByEmail(normalizedEmail, { lean: true });
};

const resolveUserAuthState = (rawUser) => {
  const status =
    rawUser?.status === "banned" || rawUser?.status === "deleted"
      ? rawUser.status
      : "active";

  return {
    status,
    bannedDate: toIsoString(rawUser?.bannedDate),
    bannedReason:
      typeof rawUser?.bannedReason === "string" ? rawUser.bannedReason : "",
    deletedDate: toIsoString(rawUser?.deletedDate),
    rawUser: rawUser || null,
  };
};

const getUserAuthStateByUid = async (uid) => {
  const rawUser = await getRawUserByUid(uid);
  return resolveUserAuthState(rawUser);
};

const getUserByUid = async (uid) => {
  const user = await getRawUserByUid(uid);
  if (!user) {
    return null;
  }

  return mapUserProfileResponse({ user });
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
    status: userInput.status,
    bannedDate: userInput.bannedDate,
    bannedReason: userInput.bannedReason,
    deletedDate: userInput.deletedDate,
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

const updateProfile = async ({ uid, name, imageFile, imageUrl }) => {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";

  if (!normalizedUid) {
    throw new ApiError(400, "uid is required to update profile.");
  }

  const hasNameInput = typeof name === "string";
  const normalizedName = hasNameInput ? name.trim() : "";
  const uploadedImageUrl = resolveUploadedImageUrl(imageFile);
  const normalizedImageUrl =
    typeof imageUrl === "string" && imageUrl.trim() ? imageUrl.trim() : "";

  if (
    hasNameInput &&
    (normalizedName.length < 2 || normalizedName.length > 50)
  ) {
    throw new ApiError(400, "name must be between 2 and 50 characters.");
  }

  if (!normalizedName && !uploadedImageUrl && !normalizedImageUrl) {
    throw new ApiError(
      400,
      "At least one field is required for profile update: name or image.",
    );
  }

  const existingMongoUser = await getMongoUserByUid(normalizedUid, {
    lean: true,
  });
  const existingFirestoreUser = existingMongoUser
    ? null
    : await getFirestoreUserByUid(normalizedUid);
  const existingUser = existingMongoUser || existingFirestoreUser;

  if (!existingUser) {
    throw new ApiError(404, "User profile not found.");
  }

  const previousImageUrl =
    typeof existingUser.imageUrl === "string" && existingUser.imageUrl.trim()
      ? existingUser.imageUrl.trim()
      : null;

  const resolvedName = normalizedName || existingUser.name;
  const resolvedImageUrl =
    uploadedImageUrl || normalizedImageUrl || existingUser.imageUrl || null;

  const updatedProfile = {
    ...existingUser,
    uid: normalizedUid,
    name: resolvedName,
    imageUrl: resolvedImageUrl,
  };

  const mongoUpsertSeed =
    !existingMongoUser &&
      typeof existingUser.email === "string" &&
      existingUser.email.trim() &&
      typeof existingUser.walletId === "string" &&
      existingUser.walletId.trim()
      ? {
        uid: normalizedUid,
        email: existingUser.email.trim().toLowerCase(),
        name: resolvedName,
        walletId: existingUser.walletId.trim(),
        accountType: existingUser.accountType || "email",
        status: existingUser.status || "active",
        createdDate: existingUser.createdDate || new Date(),
        imageUrl: resolvedImageUrl,
        referredBy: normalizeEmail(existingUser.referredBy),
        devices: Array.isArray(existingUser.devices)
          ? existingUser.devices
          : [],
        bannedDate: existingUser.bannedDate || null,
        bannedReason: existingUser.bannedReason || "",
        deletedDate: existingUser.deletedDate || null,
      }
      : null;

  const mongoUpdate = {
    $set: {
      name: resolvedName,
      imageUrl: resolvedImageUrl,
    },
  };

  if (mongoUpsertSeed) {
    mongoUpdate.$setOnInsert = mongoUpsertSeed;
  }

  let mongoUser = null;

  try {
    mongoUser = await User.findOneAndUpdate(
      { uid: normalizedUid },
      mongoUpdate,
      {
        new: true,
        runValidators: true,
        upsert: Boolean(mongoUpsertSeed),
        setDefaultsOnInsert: Boolean(mongoUpsertSeed),
      },
    );
  } catch {
    // Firestore remains as fallback persistence if MongoDB update fails.
  }

  try {
    await usersCollection
      .doc(normalizedUid)
      .set(buildFirestoreUserPayload(updatedProfile), {
        merge: true,
      });
  } catch {
    // Silent fallback to MongoDB response if Firestore update fails.
  }

  if (
    (uploadedImageUrl || normalizedImageUrl) &&
    previousImageUrl &&
    previousImageUrl !== (uploadedImageUrl || normalizedImageUrl)
  ) {
    await deleteCloudinaryAssetBestEffort(previousImageUrl);
  }

  return mapUserProfileResponse({
    user: mongoUser || updatedProfile,
  });
};

const updateReferralCode = async ({ uid, referralCode }) => {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";
  const normalizedReferralCode = normalizeEmail(referralCode);

  if (!normalizedUid) {
    throw new ApiError(400, "uid is required to update referral code.");
  }

  if (!normalizedReferralCode) {
    throw new ApiError(400, "referralCode is required.");
  }

  const existingMongoUser = await getMongoUserByUid(normalizedUid, {
    lean: true,
  });
  const existingFirestoreUser = existingMongoUser
    ? null
    : await getFirestoreUserByUid(normalizedUid);
  const existingUser = existingMongoUser || existingFirestoreUser;

  if (!existingUser) {
    throw new ApiError(404, "User profile not found.");
  }

  const updatedProfile = {
    ...existingUser,
    uid: normalizedUid,
    referredBy: normalizedReferralCode,
  };

  const mongoUpsertSeed =
    !existingMongoUser &&
      typeof existingUser.email === "string" &&
      existingUser.email.trim() &&
      typeof existingUser.walletId === "string" &&
      existingUser.walletId.trim()
      ? {
        uid: normalizedUid,
        email: existingUser.email.trim().toLowerCase(),
        name:
          (typeof existingUser.name === "string" &&
            existingUser.name.trim()) ||
          existingUser.email.trim().toLowerCase().split("@")[0] ||
          "Mining Account",
        walletId: existingUser.walletId.trim(),
        accountType: existingUser.accountType || "email",
        status: existingUser.status || "active",
        createdDate: existingUser.createdDate || new Date(),
        imageUrl: existingUser.imageUrl || null,
        referredBy: normalizedReferralCode,
        devices: Array.isArray(existingUser.devices)
          ? existingUser.devices
          : [],
        bannedDate: existingUser.bannedDate || null,
        bannedReason: existingUser.bannedReason || "",
        deletedDate: existingUser.deletedDate || null,
      }
      : null;

  const mongoUpdate = {
    $set: {
      referredBy: normalizedReferralCode,
    },
  };

  if (mongoUpsertSeed) {
    mongoUpdate.$setOnInsert = mongoUpsertSeed;
  }

  let mongoUser = null;

  try {
    mongoUser = await User.findOneAndUpdate(
      { uid: normalizedUid },
      mongoUpdate,
      {
        new: true,
        runValidators: true,
        upsert: Boolean(mongoUpsertSeed),
        setDefaultsOnInsert: Boolean(mongoUpsertSeed),
      },
    );
  } catch {
    // Firestore remains as fallback persistence if MongoDB update fails.
  }

  try {
    await usersCollection
      .doc(normalizedUid)
      .set(buildFirestoreUserPayload(updatedProfile), {
        merge: true,
      });
  } catch {
    // Silent fallback to MongoDB response if Firestore update fails.
  }

  return mapUserProfileResponse({
    user: mongoUser || updatedProfile,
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

const softDeleteUser = async ({ uid, email }) => {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";
  if (!normalizedUid) {
    throw new ApiError(400, "uid is required for soft delete.");
  }

  const now = new Date();
  const normalizedEmail = normalizeEmail(email);

  console.log(`[softDeleteUser] Attempting to soft delete user ${normalizedUid}`);

  try {
    const updatedMongoUser = await User.findOneAndUpdate(
      { uid: normalizedUid },
      {
        $set: {
          status: "deleted",
          deletedDate: now,
          bannedReason: "",
          bannedDate: null,
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );
    if (!updatedMongoUser) {
      console.warn(`[softDeleteUser] User ${normalizedUid} not found in MongoDB`);
    } else {
      console.log(`[softDeleteUser] User ${normalizedUid} updated to 'deleted' in MongoDB`);
    }
  } catch (error) {
    console.error(`[softDeleteUser] MongoDB update failed for ${normalizedUid}:`, error);
    // Continue to Firestore even if MongoDB fails
  }

  try {
    await usersCollection.doc(normalizedUid).set(
      {
        uid: normalizedUid,
        ...(normalizedEmail ? { email: normalizedEmail } : {}),
        status: "deleted",
        deletedDate: now,
        bannedReason: "",
        bannedDate: null,
      },
      { merge: true },
    );
    console.log(`[softDeleteUser] User ${normalizedUid} updated to 'deleted' in Firestore`);
  } catch (error) {
    console.error(`[softDeleteUser] Firestore update failed for ${normalizedUid}:`, error);
    // If MongoDB update succeeded, we don't throw an error to the user.
    // The account is already marked as deleted in the primary database.
  }
};

const reactivateUser = async ({ uid, email }) => {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";
  if (!normalizedUid) {
    throw new ApiError(400, "uid is required for reactivation.");
  }

  const normalizedEmail = normalizeEmail(email);
  const mongoFilter = normalizedEmail
    ? {
      $or: [{ uid: normalizedUid }, { email: normalizedEmail }],
    }
    : { uid: normalizedUid };

  try {
    await User.findOneAndUpdate(
      mongoFilter,
      {
        $set: {
          uid: normalizedUid,
          ...(normalizedEmail ? { email: normalizedEmail } : {}),
          status: "active",
          bannedReason: "",
          bannedDate: null,
          deletedDate: null,
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );
  } catch {
    // Silent fallback to Firestore update.
  }

  try {
    await usersCollection.doc(normalizedUid).set(
      {
        uid: normalizedUid,
        ...(normalizedEmail ? { email: normalizedEmail } : {}),
        status: "active",
        bannedReason: "",
        bannedDate: null,
        deletedDate: null,
      },
      { merge: true },
    );
  } catch {
    // Silent fallback to MongoDB state if Firestore update fails.
  }
};

const banUser = async ({ uid, reason }) => {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";
  const normalizedReason = typeof reason === "string" ? reason.trim() : "";

  if (!normalizedUid) {
    throw new ApiError(400, "uid is required for ban.");
  }

  if (!normalizedReason) {
    throw new ApiError(400, "reason is required for ban.");
  }

  const existingUser = await getRawUserByUid(normalizedUid);
  const authState = resolveUserAuthState(existingUser);

  if (authState.status === "deleted") {
    throw new ApiError(
      409,
      "Deleted users cannot be banned. Reactivate first if needed.",
    );
  }

  const now = new Date();

  try {
    await User.findOneAndUpdate(
      { uid: normalizedUid },
      {
        $set: {
          status: "banned",
          bannedReason: normalizedReason,
          bannedDate: now,
          deletedDate: null,
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );
  } catch {
    // Silent fallback to Firestore update.
  }

  try {
    await usersCollection.doc(normalizedUid).set(
      {
        uid: normalizedUid,
        status: "banned",
        bannedReason: normalizedReason,
        bannedDate: now,
        deletedDate: null,
      },
      { merge: true },
    );
  } catch {
    // Silent fallback to MongoDB state if Firestore update fails.
  }

  return getUserAuthStateByUid(normalizedUid);
};

const unbanUser = async ({ uid }) => {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";

  if (!normalizedUid) {
    throw new ApiError(400, "uid is required for unban.");
  }

  const existingUser = await getRawUserByUid(normalizedUid);
  const authState = resolveUserAuthState(existingUser);

  if (authState.status === "deleted") {
    throw new ApiError(
      409,
      "Deleted users cannot be unbanned. Reactivate first if needed.",
    );
  }

  try {
    await User.findOneAndUpdate(
      { uid: normalizedUid },
      {
        $set: {
          status: "active",
          bannedReason: "",
          bannedDate: null,
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );
  } catch {
    // Silent fallback to Firestore update.
  }

  try {
    await usersCollection.doc(normalizedUid).set(
      {
        uid: normalizedUid,
        status: "active",
        bannedReason: "",
        bannedDate: null,
      },
      { merge: true },
    );
  } catch {
    // Silent fallback to MongoDB state if Firestore update fails.
  }

  return getUserAuthStateByUid(normalizedUid);
};

const acceptTerms = async (uid) => {
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";
  if (!normalizedUid) {
    throw new ApiError(400, "uid is required to accept terms.");
  }

  try {
    await User.findOneAndUpdate(
      { uid: normalizedUid },
      { $set: { termsAccepted: true } },
      { new: true, runValidators: true },
    );
  } catch {
    // Silent fallback to Firestore update.
  }

  try {
    await usersCollection.doc(normalizedUid).set(
      { termsAccepted: true },
      { merge: true },
    );
  } catch {
    // Silent fallback to MongoDB state if Firestore update fails.
  }
};

export const userService = {
  acceptTerms,
  banUser,
  deleteUserRecord,
  getMongoUserByEmail,
  getMongoUserByUid,
  getUserAuthStateByUid,
  getRawUserByEmail,
  getRawUserByUid,
  getUserByUid,
  reactivateUser,
  resolveUserAuthState,
  softDeleteUser,
  unbanUser,
  updateReferralCode,
  updateProfile,
  upsertUserProfile,
};
