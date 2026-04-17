import { ApiError } from "./ApiError.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const parsePositiveInteger = (value, fallback) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return null;
  }

  return parsed;
};

export const parsePaginationQuery = ({
  page,
  limit,
  defaultPage = DEFAULT_PAGE,
  defaultLimit = DEFAULT_LIMIT,
  maxLimit = MAX_LIMIT,
} = {}) => {
  const parsedPage = parsePositiveInteger(page, defaultPage);
  const parsedLimit = parsePositiveInteger(limit, defaultLimit);

  if (!parsedPage) {
    throw new ApiError(400, "page must be an integer greater than or equal to 1.");
  }

  if (!parsedLimit || parsedLimit > maxLimit) {
    throw new ApiError(400, `limit must be an integer between 1 and ${maxLimit}.`);
  }

  return {
    page: parsedPage,
    limit: parsedLimit,
    skip: (parsedPage - 1) * parsedLimit,
  };
};

export const buildPagination = ({ page, limit, totalItems }) => {
  const normalizedTotalItems = Number(totalItems || 0);
  const totalPages =
    normalizedTotalItems === 0 ? 0 : Math.ceil(normalizedTotalItems / limit);

  return {
    page,
    limit,
    totalItems: normalizedTotalItems,
    totalPages,
    hasNextPage: totalPages > 0 && page < totalPages,
    hasPrevPage: totalPages > 0 && page > 1,
  };
};
