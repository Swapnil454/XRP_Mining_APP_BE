import { Router } from "express";
import { globalSettingController } from "../controllers/globalSetting.controller.js";

const router = Router();

router.get("/faqs", globalSettingController.getFAQs);
router.get("/terms", globalSettingController.getTermsAndConditions);

export default router;
