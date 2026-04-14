import { Router } from "express";

import authRoutes from "./auth.routes.js";
import contactRoutes from "./contact.routes.js";
import reportRoutes from "./report.routes.js";

const router = Router();

router.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Backend healthy.",
  });
});

router.use("/auth", authRoutes);
router.use("/contact", contactRoutes);
router.use("/report", reportRoutes);

export default router;

