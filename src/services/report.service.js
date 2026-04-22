import Report from "../models/report.model.js";
import { ApiError } from "../utils/ApiError.js";

const generateTicketId = () => {
  const num = Math.floor(10000 + Math.random() * 90000);
  return `RPT${num}`;
};

const submitReport = async ({ userId, issueType, description, priority, allowContact, contactEmail, contactPhone, evidenceUrls }) => {
  if (!userId || !issueType || !description) {
    throw new ApiError(400, "User ID, issue type, and description are required.");
  }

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
