import Report from "../models/report.model.js";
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
  userId,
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
  if (!userId || !issueType || !description) {
    throw new ApiError(400, "User ID, issue type, and description are required.");
  }

  const resolvedContextType = contextType === "ban_appeal" ? "ban_appeal" : "general";

  const ticketId = generateTicketId();

  const report = await Report.create({
    ticketId,
    userId,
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

const getUserReports = async (userId) => {
  if (!userId) throw new ApiError(400, "User ID is required.");

  return await Report.find({ userId }).sort({ createdAt: -1 });
};

export const reportService = {
  submitReport,
  getUserReports,
};
