import { Router } from "express";
import { globalSettingController } from "../controllers/globalSetting.controller.js";

const router = Router();

router.get("/faqs", globalSettingController.getFAQs);

export default router;
