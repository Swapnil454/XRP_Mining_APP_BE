import { Router } from "express";

import { contactController } from "../controllers/contact.controller.js";

const router = Router();

router.post("/submit", contactController.submit);

export default router;
