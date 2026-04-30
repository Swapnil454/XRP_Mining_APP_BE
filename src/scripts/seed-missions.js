/**
 * Seed Mission Catalogue
 * Run: node src/scripts/seed-missions.js
 * Seeds the 4 platform missions into the missioncatalogue collection.
 * Safe to re-run — uses upsert so it won't create duplicates.
 */

import "dotenv/config";
import mongoose from "mongoose";
import MissionCatalogue from "../models/missionCatalogue.model.js";

const MISSIONS = [
  {
    platform: "X",
    title: "Follow, Like & Retweet on X",
    description:
      "Follow our official X account, like the pinned post, and retweet it. Submit your username and screenshots as proof.",
    rewardXrp: 0.044,
    deepLink: "https://twitter.com/",
    iconUri: "https://img.icons8.com/ios-filled/512/twitterx.png",
    isActive: true,
    sortOrder: 1,
  },
  {
    platform: "TELEGRAM",
    title: "Join Telegram Channel",
    description:
      "Join our official Telegram channel and stay updated. Submit your Telegram username and a screenshot as proof.",
    rewardXrp: 0.029,
    deepLink: "https://t.me/",
    iconUri: "https://img.icons8.com/color/512/telegram-app.png",
    isActive: true,
    sortOrder: 2,
  },
  {
    platform: "YOUTUBE",
    title: "Subscribe on YouTube",
    description:
      "Subscribe to our YouTube channel and turn on notifications. Submit a screenshot of your subscription as proof.",
    rewardXrp: 0.029,
    deepLink: "https://youtube.com/",
    iconUri: "https://img.icons8.com/color/512/youtube-play.png",
    isActive: true,
    sortOrder: 3,
  },
  {
    platform: "PLAYSTORE",
    title: "Give 5 Star on Play Store",
    description:
      "Rate our app with 5 stars on the Google Play Store. Submit your Gmail name and a screenshot of the review.",
    rewardXrp: 0.071,
    deepLink:
      "https://play.google.com/store/",
    iconUri: "https://img.icons8.com/color/512/google-play.png",
    isActive: true,
    sortOrder: 4,
  },
];

const run = async () => {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    console.error(" MONGO_URI is not set in environment.");
    process.exit(1);
  }

  try {
    await mongoose.connect(mongoUri);
    console.log(" Connected to MongoDB");

    let created = 0;
    let updated = 0;

    for (const mission of MISSIONS) {
      const result = await MissionCatalogue.findOneAndUpdate(
        { platform: mission.platform },
        { $set: mission },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );

      if (result.createdAt?.getTime() === result.updatedAt?.getTime()) {
        created++;
        console.log(`  Created: ${mission.title} (${mission.rewardXrp} XRP)`);
      } else {
        updated++;
        console.log(`  Updated: ${mission.title} (${mission.rewardXrp} XRP)`);
      }
    }

    console.log(`\n Seed complete — ${created} created, ${updated} updated.`);
  } catch (err) {
    console.error(" Seed failed:", err.message);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
};

run();
