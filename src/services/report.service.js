import Report from "../models/report.model.js";
import { userService } from "./user.service.js";
import { ApiError } from "../utils/ApiError.js";

const generateTicketId = () => {
  const num = Math.floor(10000 + Math.random() * 90000);
  return `RPT${num}`;
};

const normalizeBanSnapshot = (banSnapshot) => {
  if (!banSnapshot || typeof banSnapshot !== "object") {
    return null;
  }

  const bannedReason =
    typeof banSnapshot.bannedReason === "string"
      ? banSnapshot.bannedReason.trim()
      : "";

  const bannedDateRaw =
    typeof banSnapshot.bannedDate === "string" ? banSnapshot.bannedDate : null;
  const parsedDate = bannedDateRaw ? new Date(bannedDateRaw) : null;

  return {
    bannedReason,
    bannedDate:
      parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null,
  };
};

const submitReport = async ({
  uid,
  issueType,
  description,
  priority,
  allowContact,
  contactEmail,
  contactPhone,
  evidenceUrls,
  contextType,
  banSnapshot,
}) => {
  if (!uid || !issueType || !description) {
    throw new ApiError(400, "uid, issue type, and description are required.");
  }

  const user = await userService.getRawUserByUid(uid);
  if (!user?._id) {
    throw new ApiError(404, "User profile not found for the provided uid.");
  }

  const userEmail =
    typeof user.email === "string" && user.email.trim()
      ? user.email.trim().toLowerCase()
      : "";
  if (!userEmail) {
    throw new ApiError(400, "User email is required to submit a report.");
  }

  const resolvedContextType =
    contextType === "ban_appeal" ? "ban_appeal" : "general";

  const ticketId = generateTicketId();

  const report = await Report.create({
    ticketId,
    userId: user._id,
    email: userEmail,
    issueType,
    description,
    priority: priority || "medium",
    allowContact: allowContact || false,
    contactEmail: contactEmail || null,
    contactPhone: contactPhone || null,
    evidenceUrls: evidenceUrls || [],
    contextType: resolvedContextType,
    banSnapshot:
      resolvedContextType === "ban_appeal"
        ? normalizeBanSnapshot(banSnapshot)
        : null,
  });

  return report;
};

const getUserReports = async (uid) => {
  if (!uid) throw new ApiError(400, "uid is required.");

  const user = await userService.getRawUserByUid(uid);
  if (!user?._id) {
    throw new ApiError(404, "User profile not found for the provided uid.");
  }

  return await Report.find({ userId: user._id }).sort({ createdAt: -1 });
};

export const reportService = {
  submitReport,
  getUserReports,
};
