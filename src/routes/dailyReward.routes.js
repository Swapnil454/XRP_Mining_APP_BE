import { Router } from "express";

import { dailyRewardController } from "../controllers/dailyReward.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = Router();

router.get("/config", authenticate, dailyRewardController.config);
router.get("/mine", authenticate, dailyRewardController.mine);
router.post("/claim", authenticate, dailyRewardController.claim);

export default router;
