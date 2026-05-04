import { Router } from "express";
import { globalSettingController } from "../controllers/globalSetting.controller.js";

const router = Router();

router.get("/faqs", globalSettingController.getFAQs);
router.get("/terms", globalSettingController.getTermsAndConditions);
router.get("/about-us", globalSettingController.getAboutUs);
router.get("/ad-ids", globalSettingController.getAdIds);
router.get("/other-apps", globalSettingController.getOtherApps);

export default router;
