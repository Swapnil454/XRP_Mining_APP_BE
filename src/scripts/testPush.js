import { connectDatabase } from "../config/database.js";
import "../config/firebaseAdmin.js";
import { sendToAll } from "../services/notification.service.js";

const runTest = async () => {
  try {
    console.log("Connecting to database...");
    await connectDatabase();
    
    console.log("Sending test push notification to all devices...");
    await sendToAll(
      "🚀 Backend Test Push",
      "If you are seeing this, your push notifications are working perfectly!"
    );
    
    console.log("Test completed successfully!");
    process.exit(0);
  } catch (error) {
    console.error("Test failed:", error);
    process.exit(1);
  }
};

runTest();
