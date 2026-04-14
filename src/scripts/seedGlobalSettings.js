import mongoose from "mongoose";

import { connectDatabase } from "../config/database.js";
import { globalSettingsService } from "../services/globalSettings.service.js";

const runSeed = async () => {
  try {
    await connectDatabase();

    if (mongoose.connection.readyState !== 1) {
      throw new Error("MongoDB is not connected. Check MONGO_URI and try again.");
    }

    await globalSettingsService.seedGlobalSettings();
    console.log("Global settings and daily reward constants are seeded.");
  } catch (error) {
    console.error("Failed to seed global settings:", error.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  }
};

runSeed();
