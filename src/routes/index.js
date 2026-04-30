import { Router } from "express";

import authRoutes from "./auth.routes.js";
import adminRoutes from "./admin.routes.js";
import balanceRoutes from "./balance.routes.js";
import contactRoutes from "./contact.routes.js";
import dailyRewardRoutes from "./dailyReward.routes.js";
import leaderboardRoutes from "./leaderboard.routes.js";
import referralRewardRoutes from "./referralReward.routes.js";
import reportRoutes from "./report.routes.js";
import rewardRoutes from "./reward.routes.js";
import surpriseGiftRoutes from "./surpriseGift.routes.js";
import withdrawRoutes from "./withdraw.routes.js";
import notificationRoutes from "./notification.routes.js";
import globalSettingRoutes from "./globalSetting.routes.js";
import missionRoutes from "./mission.routes.js";

const router = Router();

router.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Backend healthy.",
  });
});

router.use("/auth", authRoutes);
router.use("/admin", adminRoutes);
router.use("/balance", balanceRoutes);
router.use("/contact", contactRoutes);
router.use("/daily-reward", dailyRewardRoutes);
router.use("/leaderboard", leaderboardRoutes);
router.use("/referrals", referralRewardRoutes);
router.use("/report", reportRoutes);
router.use("/rewards", rewardRoutes);
router.use("/surprise-gift", surpriseGiftRoutes);
router.use("/withdraw", withdrawRoutes);
router.use("/notifications", notificationRoutes);
router.use("/global-settings", globalSettingRoutes);
router.use("/missions", missionRoutes);

export default router;
