import { Router } from "express";

import { rewardController } from "../controllers/reward.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = Router();

router.post("/start", authenticate, rewardController.start);
router.get("/status", authenticate, rewardController.status);
router.post("/boost", authenticate, rewardController.boost);
router.post("/claim", authenticate, rewardController.claim);
router.get("/history", authenticate, rewardController.history);

export default router;
