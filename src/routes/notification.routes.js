import { Router } from "express";
import { authenticate } from "../middlewares/auth.middleware.js";
import { updateFcmToken } from "../controllers/notification.controller.js";

const router = Router();

// POST /api/notifications/update-fcm-token
router.post("/update-fcm-token", authenticate, updateFcmToken);

export default router;
