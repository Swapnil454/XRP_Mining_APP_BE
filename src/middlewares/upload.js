import multer from "multer";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import cloudinary from "../config/cloudinary.js";

const reportStorage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: "xrp_mining_reports",
    allowed_formats: ["jpg", "jpeg", "png", "pdf"],
    // transformation: [{ width: 800, crop: "limit" }] // optional
  },
});

const profileImageStorage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: "xrp_profile_images",
    allowed_formats: ["jpg", "jpeg", "png", "webp"],
  },
});

export const upload = multer({
  storage: reportStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
});

export const profileUpload = multer({
  storage: profileImageStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
});
