import dotenv from "dotenv";

dotenv.config();

const requiredVariables = [
  "FIREBASE_PROJECT_ID",
  "FIREBASE_CLIENT_EMAIL",
  "FIREBASE_PRIVATE_KEY",
];

const missingVariables = requiredVariables.filter(
  (variableName) => !process.env[variableName],
);

if (missingVariables.length > 0) {
  throw new Error(
    `Missing required environment variables: ${missingVariables.join(", ")}`,
  );
}

const normalizePrivateKey = (privateKey) => privateKey.replace(/\\n/g, "\n");
const normalizeRewardTimelineMode = (value) => {
  const normalized =
    typeof value === "string" ? value.trim().toLowerCase() : "";

  if (normalized === "relaxed") {
    return "relaxed";
  }

  return "strict";
};

const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGO_URI || "",
  adminInternalSecret: process.env.ADMIN_INTERNAL_SECRET || "",
  rewardTimelineMode: normalizeRewardTimelineMode(
    process.env.REWARD_TIMELINE_MODE,
  ),
  firestoreUsersCollection:
    process.env.FIRESTORE_USERS_COLLECTION || "users",
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY),
  },
};

export default env;
