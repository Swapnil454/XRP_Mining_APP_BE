import GlobalSetting from "../models/globalSetting.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * @desc    Get all FAQs from global settings
 * @route   GET /api/global-settings/faqs
 * @access  Public
 */
const getFAQs = asyncHandler(async (req, res) => {
  const settings = await GlobalSetting.findOne({ type: "FAQS" });

  if (!settings || !settings.faqs) {
    return res.status(200).json({
      success: true,
      data: {
        faqs: [],
      },
    });
  }

  res.status(200).json({
    success: true,
    data: {
      faqs: settings.faqs,
    },
  });
});

export const globalSettingController = {
  getFAQs,
};
