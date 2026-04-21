import GlobalSetting from "../models/globalSetting.model.js";
import { ApiError } from "../utils/ApiError.js";

const BASE_DOLLAR_VALUE_TYPE = "BASE_DOLLAR_VALUE";
const XRP_DOLLAR_VALUE_TYPE = "XRP_DOLLAR_VALUE";

export const loadXrpDollarValue = async () => {
  const xrpDollarSetting = await GlobalSetting.findOne({
    type: XRP_DOLLAR_VALUE_TYPE,
  }).lean();

  if (!xrpDollarSetting) {
    throw new ApiError(404, "XRP_DOLLAR_VALUE global setting not found.");
  }

  const xrpDollarValue = Number(xrpDollarSetting.value);

  if (!Number.isFinite(xrpDollarValue) || xrpDollarValue <= 0) {
    throw new ApiError(
      400,
      "XRP_DOLLAR_VALUE must be a valid number greater than zero.",
    );
  }

  return xrpDollarValue;
};

export const loadDollarRateConfig = async () => {
  const [baseDollarSetting, xrpDollarSetting] = await Promise.all([
    GlobalSetting.findOne({ type: BASE_DOLLAR_VALUE_TYPE }).lean(),
    GlobalSetting.findOne({ type: XRP_DOLLAR_VALUE_TYPE }).lean(),
  ]);

  if (!baseDollarSetting) {
    throw new ApiError(404, "BASE_DOLLAR_VALUE global setting not found.");
  }

  if (!xrpDollarSetting) {
    throw new ApiError(404, "XRP_DOLLAR_VALUE global setting not found.");
  }

  const baseDollarValue = Number(baseDollarSetting.value);
  const xrpDollarValue = Number(xrpDollarSetting.value);

  if (!Number.isFinite(baseDollarValue) || baseDollarValue <= 0) {
    throw new ApiError(
      400,
      "BASE_DOLLAR_VALUE must be a valid number greater than zero.",
    );
  }

  if (!Number.isFinite(xrpDollarValue) || xrpDollarValue <= 0) {
    throw new ApiError(
      400,
      "XRP_DOLLAR_VALUE must be a valid number greater than zero.",
    );
  }

  return {
    baseDollarValue,
    xrpDollarValue,
    derivedRatePerHour: baseDollarValue / xrpDollarValue,
  };
};
