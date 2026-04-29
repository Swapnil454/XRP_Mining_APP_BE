import admin from "firebase-admin";
import User from "../models/user.model.js";

/**
 * Sends a push notification to a single user by their MongoDB userId.
 * Silently skips if the user has no FCM token stored.
 */
export const sendToUser = async (userId, title, body) => {
  const user = await User.findById(userId).select("fcmToken").lean();

  if (!user?.fcmToken) {
    console.warn(`[Notification] No FCM token for userId=${userId}. Skipping.`);
    return;
  }

  const message = {
    notification: { title, body },
    android: {
      priority: "high",
      notification: {
        sound: "default",
        channelId: "xrp_default",
      },
    },
    token: user.fcmToken,
  };

  try {
    const response = await admin.messaging().send(message);
    console.log(`[Notification] Sent to userId=${userId}:`, response);
    return response;
  } catch (error) {
    console.error(`[Notification] Failed to send to userId=${userId}:`, error.message);
  }
};

/**
 * Sends a push notification to all users who have an FCM token.
 * Uses sendEach (batching up to 500 per chunk) to avoid FCM limits.
 */
export const sendToAll = async (title, body) => {
  const users = await User.find(
    { fcmToken: { $ne: null }, status: "active" },
    { fcmToken: 1 }
  ).lean();

  if (!users.length) {
    console.warn("[Notification] No active users with FCM tokens found.");
    return;
  }

  const CHUNK_SIZE = 500;
  let totalSucceeded = 0;
  let totalFailed = 0;

  for (let i = 0; i < users.length; i += CHUNK_SIZE) {
    const chunk = users.slice(i, i + CHUNK_SIZE);
    const messages = chunk.map((u) => ({
      notification: { title, body },
      android: {
        priority: "high",
        notification: {
          sound: "default",
          channelId: "xrp_default",
        },
      },
      token: u.fcmToken,
    }));

    const batchResponse = await admin.messaging().sendEach(messages);
    totalSucceeded += batchResponse.successCount;
    totalFailed += batchResponse.failureCount;
  }

  console.log(
    `[Notification] Broadcast complete — success: ${totalSucceeded}, failed: ${totalFailed}`
  );
};
