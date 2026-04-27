import { Router } from "express";

import { adminUserController } from "../controllers/adminUser.controller.js";
import { requireAdminInternalSecret } from "../middlewares/adminSecret.middleware.js";

const router = Router();

router.use(requireAdminInternalSecret);

router.post("/users/:uid/ban", adminUserController.banUser);
router.post("/users/:uid/unban", adminUserController.unbanUser);
router.get("/users/:uid/ban-status", adminUserController.getBanStatus);

export default router;
