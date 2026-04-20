import { Router } from "express";

import { referralRewardController } from "../controllers/referralReward.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = Router();

router.get("/history", authenticate, referralRewardController.history);
router.get("/invitees", authenticate, referralRewardController.invitees);
router.get("/summary", authenticate, referralRewardController.summary);

export default router;
