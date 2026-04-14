import Report from "../models/report.model.js";
import { ApiError } from "../utils/ApiError.js";

const generateTicketId = () => {
  const num = Math.floor(10000 + Math.random() * 90000);
  return `RPT${num}`;
};

const submitReport = async ({ issueType, subject, description, priority, allowContact, contactEmail, contactPhone, evidenceUrls }) => {
  if (!issueType || !subject || !description) {
    throw new ApiError(400, "Issue type, subject, and description are required.");
  }

  const ticketId = generateTicketId();

  const report = await Report.create({
    ticketId,
    issueType,
    subject,
    description,
    priority: priority || "medium",
    allowContact: allowContact || false,
    contactEmail: contactEmail || null,
    contactPhone: contactPhone || null,
    evidenceUrls: evidenceUrls || [],
  });

  return report;
};

export const reportService = {
  submitReport,
};
