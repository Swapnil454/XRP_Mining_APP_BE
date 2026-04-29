import { Router } from "express";
import { missionController } from "../controllers/mission.controller.js";
import { authenticateNormal } from "../middlewares/auth.middleware.js";

const router = Router();

// All mission routes require a valid Firebase auth token
router.use(authenticateNormal);

router.get("/catalogue", missionController.catalogue);
router.post("/submit", missionController.submit);
router.get("/history", missionController.history);

export default router;
