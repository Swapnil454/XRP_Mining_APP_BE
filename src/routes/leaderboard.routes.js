import { Router } from "express";

import { leaderboardController } from "../controllers/leaderboard.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = Router();

router.get("/xrp", authenticate, leaderboardController.xrpLeaderboard);
router.get("/referrals", authenticate, leaderboardController.referralLeaderboard);

export default router;
