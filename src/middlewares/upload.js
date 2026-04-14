import multer from "multer";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import cloudinary from "../config/cloudinary.js";

const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: "xrp_mining_reports",
    allowed_formats: ["jpg", "jpeg", "png", "pdf"],
    // transformation: [{ width: 800, crop: "limit" }] // optional
  },
});

export const upload = multer({ 
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
});
