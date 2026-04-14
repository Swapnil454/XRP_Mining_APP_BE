import { reportService } from "../services/report.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// Images are already uploaded to Cloudinary from the device.
// This controller only receives Cloudinary secure_urls in req.body.evidenceUrls.
const submit = asyncHandler(async (req, res) => {
  const {
    issueType,
    subject,
    description,
    priority,
    allowContact,
    contactEmail,
    contactPhone,
    evidenceUrls,
  } = req.body;

  const report = await reportService.submitReport({
    issueType,
    subject,
    description,
    priority,
    allowContact: allowContact === true || allowContact === "true",
    contactEmail: contactEmail || null,
    contactPhone: contactPhone || null,
    evidenceUrls: Array.isArray(evidenceUrls) ? evidenceUrls : [],
  });

  res.status(201).json({
    success: true,
    message: "Report submitted successfully.",
    data: {
      report,
    },
  });
});

export const reportController = {
  submit,
};
