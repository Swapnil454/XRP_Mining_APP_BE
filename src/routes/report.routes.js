import { Router } from "express";
import { reportController } from "../controllers/report.controller.js";
import { authenticateReportAccess } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(authenticateReportAccess);

// No multer needed — images are uploaded directly from device to Cloudinary.
// Backend only receives Cloudinary URLs in the JSON body.
router.post("/submit", reportController.submit);
router.get("/", reportController.getReports);

export default router;
