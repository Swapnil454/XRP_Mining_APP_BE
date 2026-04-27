import { Router } from "express";

import { balanceController } from "../controllers/balance.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = Router();

router.get("/history", authenticate, balanceController.history);
router.get("/summary", authenticate, balanceController.summary);
router.get("/lifetime", authenticate, balanceController.lifetime);

export default router;
