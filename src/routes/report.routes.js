import { Router } from "express";
import { reportController } from "../controllers/report.controller.js";

const router = Router();

// No multer needed — images are uploaded directly from device to Cloudinary.
// Backend only receives Cloudinary URLs in the JSON body.
router.post("/submit", reportController.submit);

export default router;
