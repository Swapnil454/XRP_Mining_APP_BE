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

/**
 * @desc    Get Terms and Conditions from global settings
 * @route   GET /api/global-settings/terms
 * @access  Public
 */
const getTermsAndConditions = asyncHandler(async (req, res) => {
  const settings = await GlobalSetting.findOne({ type: "TERMS_AND_CONDITIONS" });

  if (!settings || !settings.termsAndConditions) {
    return res.status(200).json({
      success: true,
      data: {
        termsAndConditions: [],
      },
    });
  }

  res.status(200).json({
    success: true,
    data: {
      termsAndConditions: settings.termsAndConditions,
    },
  });
});
/**
 * @desc    Get About Us from global settings
 * @route   GET /api/global-settings/about-us
 * @access  Public
 */
const getAboutUs = asyncHandler(async (req, res) => {
  const settings = await GlobalSetting.findOne({ type: "ABOUT_US" });

  if (!settings || !settings.aboutUs) {
    return res.status(200).json({
      success: true,
      data: {
        aboutUs: null,
      },
    });
  }

  res.status(200).json({
    success: true,
    data: {
      aboutUs: settings.aboutUs,
    },
  });
});

/**
 * @desc    Get Ad IDs from global settings
 * @route   GET /api/global-settings/ad-ids
 * @access  Public
 */
const getAdIds = asyncHandler(async (req, res) => {
  const settings = await GlobalSetting.findOne({ type: "AD_IDS" });

  if (!settings || !settings.adIds) {
    return res.status(200).json({
      success: true,
      data: {
        adIds: null,
      },
    });
  }

  res.status(200).json({
    success: true,
    data: {
      adIds: settings.adIds,
    },
  });
});

/**
 * @desc    Get Other Apps from global settings
 * @route   GET /api/global-settings/other-apps
 * @access  Public
 */
const getOtherApps = asyncHandler(async (req, res) => {
  const settings = await GlobalSetting.findOne({ type: "OTHER_APPS" });

  if (!settings || !settings.otherApps) {
    return res.status(200).json({
      success: true,
      data: {
        otherApps: [],
      },
    });
  }

  res.status(200).json({
    success: true,
    data: {
      otherApps: settings.otherApps,
    },
  });
});

export const globalSettingController = {
  getFAQs,
  getTermsAndConditions,
  getAboutUs,
  getAdIds,
  getOtherApps,
};
