import env from "../config/env.js";
import { db } from "../config/firebaseAdmin.js";
import User from "../models/user.model.js";

const usersCollection = db.collection(env.firestoreUsersCollection);

const buildDefaultWallet = (uid) => ({
  balance: "0.0000000000 XRP",
  address: `xrp-${uid.slice(0, 12)}`,
  totalEarnings: "0.0000000000 XRP",
  miningRate: "0.0032 XRP/hour",
});

const buildDefaultActivity = () => [
  {
    id: "welcome-bonus",
    title: "Welcome Bonus",
    timeLabel: "Just now",
    amount: "+0.0000000000 XRP",
  },
];

const buildUserProfilePayload = ({
  existingUser,
  uid,
  email,
  fullName,
  displayName,
  referralCode,
  emailVerified,
  photoURL,
  providerIds,
}) => {
  const now = new Date().toISOString();
  const resolvedFullName =
    fullName ||
    existingUser?.fullName ||
    displayName ||
    email?.split("@")[0] ||
    "Mining Account";

  return {
    uid,
    email: email || existingUser?.email || null,
    fullName: resolvedFullName,
    displayName: displayName || existingUser?.displayName || resolvedFullName,
    referralCode:
      referralCode !== undefined
        ? referralCode || null
        : existingUser?.referralCode || null,
    emailVerified: Boolean(
      emailVerified ?? existingUser?.emailVerified ?? false,
    ),
    photoURL: photoURL || existingUser?.photoURL || null,
    providerIds:
      providerIds?.length > 0
        ? providerIds
        : existingUser?.providerIds || ["password"],
    createdAt: existingUser?.createdAt || now,
    updatedAt: now,
    lastLoginAt: now,
    wallet: existingUser?.wallet || buildDefaultWallet(uid),
    activity: existingUser?.activity || buildDefaultActivity(),
  };
};

const getUserByUid = async (uid) => {
  try {
    const mongoUser = await User.findOne({ uid }).lean();

    if (mongoUser) {
      return mongoUser;
    }
  } catch {
    // Keep auth working even if MongoDB is unavailable or not configured yet.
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

const upsertUserProfile = async (userInput) => {
  const existingUser = await getUserByUid(userInput.uid);
  const userProfile = buildUserProfilePayload({
    existingUser,
    ...userInput,
  });

  try {
    await User.findOneAndUpdate(
      { uid: userInput.uid },
      userProfile,
      {
        new: true,
        runValidators: true,
        upsert: true,
      },
    );
  } catch {
    // Firestore remains as a fallback persistence layer if MongoDB is misconfigured.
  }

  try {
    await usersCollection.doc(userInput.uid).set(userProfile, { merge: true });
  } catch {
    return userProfile;
  }

  return userProfile;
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
  getUserByUid,
  upsertUserProfile,
  deleteUserRecord,
};
