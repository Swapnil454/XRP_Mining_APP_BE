import { Router } from "express";

import { authController } from "../controllers/auth.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { profileUpload } from "../middlewares/upload.js";

const router = Router();

router.post("/register", authController.register);
router.post("/login", authController.login);
router.post("/reactivate", authController.reactivate);
router.get("/me", authenticate, authController.me);
router.patch(
  "/me",
  authenticate,
  profileUpload.single("image"),
  authController.updateMe,
);
router.patch("/me/accept-terms", authenticate, authController.acceptTerms);
router.patch("/me/referral", authenticate, authController.applyReferralCode);
router.delete("/me", authenticate, authController.deleteAccount);

export default router;
