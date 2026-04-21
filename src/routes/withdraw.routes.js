import { Router } from "express";

import { withdrawController } from "../controllers/withdraw.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = Router();

router.get("/eligibility", authenticate, withdrawController.eligibility);
router.get(
  "/transactions/pending",
  authenticate,
  withdrawController.pendingTransactions,
);
router.get("/transactions/paid", authenticate, withdrawController.paidTransactions);
router.post("/request", authenticate, withdrawController.request);

export default router;
