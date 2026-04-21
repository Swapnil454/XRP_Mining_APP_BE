import DailyReward from "../models/dailyReward.model.js";
import ReferralReward from "../models/referralReward.model.js";
import Reward from "../models/reward.model.js";
import SurpriseGift from "../models/surpriseGift.model.js";
import User from "../models/user.model.js";
import { ApiError } from "../utils/ApiError.js";
import { userService } from "./user.service.js";

const XRP_DECIMALS = 10;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const HISTORICAL_BALANCE_STATUSES = ["claimed", "withdrawn"];

const roundToXrpPrecision = (value) =>
  Number(Number(value || 0).toFixed(XRP_DECIMALS));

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

const parsePagination = ({ page, limit }) => {
  const parsedPage = parsePositiveInteger(page, DEFAULT_PAGE);
  const parsedLimit = parsePositiveInteger(limit, DEFAULT_LIMIT);

  if (!parsedPage) {
    throw new ApiError(400, "page must be an integer greater than or equal to 1.");
  }

  if (!parsedLimit) {
    throw new ApiError(400, "limit must be an integer between 1 and 100.");
  }

  if (parsedLimit > MAX_LIMIT) {
    throw new ApiError(400, "limit must be less than or equal to 100.");
  }

  return {
    page: parsedPage,
    limit: parsedLimit,
    skip: (parsedPage - 1) * parsedLimit,
  };
};

const resolveAuthenticatedUser = async ({ uid, email }) => {
  const normalizedEmail =
    typeof email === "string" ? email.trim().toLowerCase() : "";
  const normalizedUid = typeof uid === "string" ? uid.trim() : "";

  if (normalizedUid) {
    const userProfile = await userService.getUserByUid(normalizedUid);
    const resolvedEmail =
      typeof userProfile?.email === "string"
        ? userProfile.email.trim().toLowerCase()
        : normalizedEmail;

    return {
      uid: normalizedUid,
      email: resolvedEmail,
    };
  }

  if (normalizedEmail) {
    const userDoc = await User.findOne({ email: normalizedEmail })
      .select("uid email")
      .lean();

    if (userDoc?.uid) {
      return {
        uid: String(userDoc.uid),
        email: normalizedEmail,
      };
    }
  }

  throw new ApiError(400, "Unable to resolve authenticated user for leaderboard.");
};

const aggregateMetricByEmail = async ({
  model,
  match,
  groupField = "email",
  sumField,
}) => {
  return model.aggregate([
    { $match: match },
    {
      $group: {
        _id: `$${groupField}`,
        value: { $sum: `$${sumField}` },
      },
    },
    {
      $project: {
        _id: 0,
        email: "$_id",
        value: 1,
      },
    },
  ]);
};

const loadUserProfilesByEmail = async (emails) => {
  if (!emails.length) {
    return new Map();
  }

  const users = await User.find({
    email: {
      $in: emails,
    },
  })
    .select("uid email name imageUrl")
    .lean();

  const userByEmail = new Map();

  users.forEach((user) => {
    const emailKey =
      typeof user?.email === "string" ? user.email.trim().toLowerCase() : "";
    const uidKey = typeof user?.uid === "string" ? user.uid.trim() : "";

    if (!emailKey || !uidKey) {
      return;
    }

    userByEmail.set(emailKey, {
      uid: uidKey,
      name: user?.name || "",
      imageUrl: user?.imageUrl || null,
    });
  });

  return userByEmail;
};

const sortByMetricAndUid = ({ entries, metricField }) => {
  entries.sort((a, b) => {
    const metricDifference = Number(b[metricField] || 0) - Number(a[metricField] || 0);
    if (metricDifference !== 0) {
      return metricDifference;
    }

    return String(a.uid).localeCompare(String(b.uid));
  });
};

const buildPagination = ({ page, limit, totalItems }) => {
  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);

  return {
    page,
    limit,
    totalItems,
    totalPages,
    hasNextPage: totalPages > 0 && page < totalPages,
    hasPrevPage: totalPages > 0 && page > 1,
  };
};

const addRankAndPaginate = ({ entries, page, limit, skip }) => {
  const rankedEntries = entries.map((entry, index) => ({
    rank: index + 1,
    ...entry,
  }));
  const pagination = buildPagination({
    page,
    limit,
    totalItems: rankedEntries.length,
  });

  return {
    rankedEntries,
    pagedEntries: rankedEntries.slice(skip, skip + limit),
    pagination,
  };
};

const createCombinedMetricByEmail = ({
  dailyRewards,
  referralRewards,
  miningRewards,
  surpriseGifts,
}) => {
  const combinedByEmail = new Map();

  const mergeRows = (rows, key) => {
    rows.forEach((row) => {
      const emailKey =
        typeof row?.email === "string" ? row.email.trim().toLowerCase() : "";
      if (!emailKey) {
        return;
      }

      const existing = combinedByEmail.get(emailKey) || {
        dailyRewardBalance: 0,
        referralRewardsBalance: 0,
        miningBalance: 0,
        surpriseGiftBalance: 0,
      };

      existing[key] = Number(row?.value || 0);
      combinedByEmail.set(emailKey, existing);
    });
  };

  mergeRows(dailyRewards, "dailyRewardBalance");
  mergeRows(referralRewards, "referralRewardsBalance");
  mergeRows(miningRewards, "miningBalance");
  mergeRows(surpriseGifts, "surpriseGiftBalance");

  return combinedByEmail;
};

const buildXrpLeaderboardEntries = async () => {
  const [dailyRewards, referralRewards, miningRewards, surpriseGifts] =
    await Promise.all([
      aggregateMetricByEmail({
        model: DailyReward,
        match: { status: { $in: HISTORICAL_BALANCE_STATUSES }, isActive: true },
        groupField: "email",
        sumField: "amount",
      }),
      aggregateMetricByEmail({
        model: ReferralReward,
        match: {
          status: { $in: HISTORICAL_BALANCE_STATUSES },
          isActive: true,
        },
        groupField: "referrer",
        sumField: "reward",
      }),
      aggregateMetricByEmail({
        model: Reward,
        // Mining records become isActive=false after claim and stay inactive
        // after withdrawal, so status-based aggregation should ignore isActive.
        match: { status: { $in: HISTORICAL_BALANCE_STATUSES } },
        groupField: "email",
        sumField: "totalEarned",
      }),
      aggregateMetricByEmail({
        model: SurpriseGift,
        match: { status: { $in: HISTORICAL_BALANCE_STATUSES }, isActive: true },
        groupField: "email",
        sumField: "amount",
      }),
    ]);

  const combinedByEmail = createCombinedMetricByEmail({
    dailyRewards,
    referralRewards,
    miningRewards,
    surpriseGifts,
  });
  const emailKeys = Array.from(combinedByEmail.keys());
  const userByEmail = await loadUserProfilesByEmail(emailKeys);

  const entries = emailKeys
    .map((email) => {
      const source = combinedByEmail.get(email);
      const user = userByEmail.get(email);

      if (!source || !user) {
        return null;
      }

      const totalXrp = roundToXrpPrecision(
        Number(source.dailyRewardBalance || 0) +
          Number(source.referralRewardsBalance || 0) +
          Number(source.miningBalance || 0) +
          Number(source.surpriseGiftBalance || 0),
      );

      if (totalXrp <= 0) {
        return null;
      }

      return {
        uid: user.uid,
        name: user.name || "",
        imageUrl: user.imageUrl,
        totalXrp,
      };
    })
    .filter(Boolean);

  sortByMetricAndUid({ entries, metricField: "totalXrp" });
  return entries;
};

const buildReferralLeaderboardEntries = async () => {
  const referralCounts = await ReferralReward.aggregate([
    {
      $match: {
        status: { $in: HISTORICAL_BALANCE_STATUSES },
        isActive: true,
      },
    },
    {
      $group: {
        _id: {
          referrer: "$referrer",
          invitee: "$invitee",
        },
      },
    },
    {
      $group: {
        _id: "$_id.referrer",
        referralCount: { $sum: 1 },
      },
    },
    {
      $project: {
        _id: 0,
        email: "$_id",
        referralCount: 1,
      },
    },
  ]);

  const emailKeys = referralCounts
    .map((row) => (typeof row?.email === "string" ? row.email.trim().toLowerCase() : ""))
    .filter(Boolean);
  const userByEmail = await loadUserProfilesByEmail(emailKeys);

  const entries = referralCounts
    .map((row) => {
      const emailKey =
        typeof row?.email === "string" ? row.email.trim().toLowerCase() : "";
      const user = userByEmail.get(emailKey);
      const referralCount = Number(row?.referralCount || 0);

      if (!emailKey || !user || referralCount <= 0) {
        return null;
      }

      return {
        uid: user.uid,
        name: user.name || "",
        imageUrl: user.imageUrl,
        referralCount,
      };
    })
    .filter(Boolean);

  sortByMetricAndUid({ entries, metricField: "referralCount" });
  return entries;
};

const getXrpLeaderboard = async ({ uid, email, page, limit }) => {
  const paginationInput = parsePagination({ page, limit });
  const [authUser, xrpEntries] = await Promise.all([
    resolveAuthenticatedUser({ uid, email }),
    buildXrpLeaderboardEntries(),
  ]);
  const { rankedEntries, pagedEntries, pagination } = addRankAndPaginate({
    entries: xrpEntries,
    page: paginationInput.page,
    limit: paginationInput.limit,
    skip: paginationInput.skip,
  });
  const me =
    rankedEntries.find((entry) => String(entry.uid) === String(authUser.uid)) || null;

  return {
    entries: pagedEntries,
    pagination,
    me,
  };
};

const getReferralLeaderboard = async ({ uid, email, page, limit }) => {
  const paginationInput = parsePagination({ page, limit });
  const [authUser, referralEntries] = await Promise.all([
    resolveAuthenticatedUser({ uid, email }),
    buildReferralLeaderboardEntries(),
  ]);
  const { rankedEntries, pagedEntries, pagination } = addRankAndPaginate({
    entries: referralEntries,
    page: paginationInput.page,
    limit: paginationInput.limit,
    skip: paginationInput.skip,
  });
  const me =
    rankedEntries.find((entry) => String(entry.uid) === String(authUser.uid)) || null;

  return {
    entries: pagedEntries,
    pagination,
    me,
  };
};

export const leaderboardService = {
  getXrpLeaderboard,
  getReferralLeaderboard,
};
