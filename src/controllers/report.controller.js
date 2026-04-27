import { reportService } from "../services/report.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// Images are already uploaded to Cloudinary from the device.
// This controller only receives Cloudinary secure_urls in req.body.evidenceUrls.
const submit = asyncHandler(async (req, res) => {
  const {
    issueType,
    description,
    priority,
    allowContact,
    contactEmail,
    contactPhone,
    evidenceUrls,
    contextType,
    banSnapshot,
  } = req.body;

  const report = await reportService.submitReport({
    userId: req.user.uid,
    issueType,
    description,
    priority,
    allowContact: allowContact === true || allowContact === "true",
    contactEmail: contactEmail || null,
    contactPhone: contactPhone || null,
    evidenceUrls: Array.isArray(evidenceUrls) ? evidenceUrls : [],
    contextType,
    banSnapshot,
  });

  res.status(201).json({
    success: true,
    message: "Report submitted successfully.",
    data: {
      report,
    },
  });
});

const getReports = asyncHandler(async (req, res) => {
  const reports = await reportService.getUserReports(req.user.uid);

  res.status(200).json({
    success: true,
    data: { reports },
  });
});

export const reportController = {
  submit,
  getReports,
};
