import { Router } from "express";

import { surpriseGiftController } from "../controllers/surpriseGift.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = Router();

router.post("/claim", authenticate, surpriseGiftController.claim);
router.get("/status", authenticate, surpriseGiftController.status);
router.get("/mine", authenticate, surpriseGiftController.mine);

export default router;
