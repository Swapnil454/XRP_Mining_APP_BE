import GlobalSetting from "../models/globalSetting.model.js";
import MissionSubmission from "../models/missionSubmission.model.js";
import { ApiError } from "../utils/ApiError.js";
import { buildPagination, parsePaginationQuery } from "../utils/pagination.js";
import { userService } from "./user.service.js";
import { loadXrpDollarValue } from "./rateConfig.service.js";

const resolveUserEmail = async ({ uid, email }) => {
  const normalizedEmail =
    typeof email === "string" ? email.trim().toLowerCase() : "";

  if (normalizedEmail) {
    return normalizedEmail;
  }

  if (uid) {
    const userProfile = await userService.getUserByUid(uid);
    const profileEmail =
      typeof userProfile?.email === "string"
        ? userProfile.email.trim().toLowerCase()
        : "";

    if (profileEmail) {
      return profileEmail;
    }
  }

  throw new ApiError(400, "Unable to resolve user email for mission.");
};

/**
 * Returns all active missions from catalogue merged with user's submission status.
 */
const getCatalogueWithStatus = async ({ uid, email }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });

  const [missionsSetting, submissions, xrpDollarValue] = await Promise.all([
    GlobalSetting.findOne({ type: "MISSIONS" }).lean(),
    MissionSubmission.find({ email: resolvedEmail, isActive: true }).lean(),
    loadXrpDollarValue(),
  ]);

  const rawMissions = missionsSetting?.missions || [];
  const catalogue = rawMissions.filter(m => m.isActive).sort((a, b) => a.sortOrder - b.sortOrder);

  const submissionMap = new Map(
    submissions.map((s) => [s.platform, s]),
  );

  return catalogue.map((mission) => {
    const submission = submissionMap.get(mission.platform) || null;
    return {
      _id: mission.platform, // use platform as the unique ID for the frontend
      platform: mission.platform,
      title: mission.title,
      description: mission.description,
      rewardXrp: Number((mission.rewardUsd / xrpDollarValue).toFixed(3)),
      deepLink: mission.deepLink,
      iconUri: mission.iconUri,
      submission: submission
        ? {
            _id: submission._id,
            status: submission.status,
            proofData: submission.proofData,
            submittedAt: submission.createdAt,
            verifiedAt: submission.verifiedAt,
          }
        : null,
    };
  });
};

/**
 * Submits proof for a mission. Creates a new submission document.
 * Only one active submission allowed per user per mission.
 */
const submitMission = async ({ uid, email, missionId, proofData }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });

  if (!missionId) {
    throw new ApiError(400, "missionId is required.");
  }

  const [missionsSetting, xrpDollarValue] = await Promise.all([
    GlobalSetting.findOne({ type: "MISSIONS" }).lean(),
    loadXrpDollarValue(),
  ]);

  const rawMissions = missionsSetting?.missions || [];
  const mission = rawMissions.find(m => m.platform === missionId && m.isActive);

  if (!mission) {
    throw new ApiError(404, "Mission not found or is no longer active.");
  }

  // Check for existing active submission
  const existing = await MissionSubmission.findOne({
    email: resolvedEmail,
    platform: mission.platform,
    isActive: true,
  }).lean();

  if (existing) {
    if (existing.status === "inprocess") {
      throw new ApiError(
        409,
        "You have already submitted this mission. It is under review.",
      );
    }
    if (existing.status === "verified") {
      throw new ApiError(
        409,
        "This mission has already been verified and credited.",
      );
    }
    if (existing.status === "rejected") {
      // Archive the rejected submission so the user can submit a new one
      await MissionSubmission.findByIdAndUpdate(existing._id, { isActive: false });
    }
  }

  const normalizedProofData = {
    username:
      typeof proofData?.username === "string"
        ? proofData.username.trim()
        : null,
    proofLink:
      typeof proofData?.proofLink === "string"
        ? proofData.proofLink.trim()
        : null,
    imageUrls: Array.isArray(proofData?.imageUrls)
      ? proofData.imageUrls.filter((u) => typeof u === "string" && u.trim())
      : [],
  };

  const calculatedRewardXrp = Number((mission.rewardUsd / xrpDollarValue).toFixed(3));

  const submission = await MissionSubmission.create({
    email: resolvedEmail,
    missionId: mission.platform,
    platform: mission.platform,
    rewardXrp: calculatedRewardXrp,
    proofData: normalizedProofData,
    status: "inprocess",
    isActive: true,
  });

  return {
    submission: submission.toObject(),
    mission: {
      ...mission,
      _id: mission.platform,
      rewardXrp: calculatedRewardXrp,
    },
  };
};

/**
 * Paginated history of user's mission submissions (for transaction history tab).
 */
const getMissionHistoryPage = async ({ uid, email, page, limit }) => {
  const resolvedEmail = await resolveUserEmail({ uid, email });
  const paginationInput = parsePaginationQuery({ page, limit });

  const match = {
    email: resolvedEmail,
    isActive: true,
  };

  const [totalItems, submissions, missionsSetting] = await Promise.all([
    MissionSubmission.countDocuments(match),
    MissionSubmission.find(match)
      .sort({ createdAt: -1 })
      .skip(paginationInput.skip)
      .limit(paginationInput.limit)
      .lean(),
    GlobalSetting.findOne({ type: "MISSIONS" }).lean(),
  ]);

  const rawMissions = missionsSetting?.missions || [];
  const missionMap = new Map(rawMissions.map((m) => [m.platform, m]));

  const mappedSubmissions = submissions.map((sub) => {
    const mission = missionMap.get(sub.platform);
    return {
      ...sub,
      missionId: mission
        ? {
            _id: mission.platform,
            platform: mission.platform,
            title: mission.title,
            iconUri: mission.iconUri,
          }
        : {
            _id: sub.missionId,
            platform: sub.platform,
            title: sub.platform,
            iconUri: null,
          },
    };
  });

  return {
    items: mappedSubmissions,
    pagination: buildPagination({
      page: paginationInput.page,
      limit: paginationInput.limit,
      totalItems,
    }),
  };
};

export const missionService = {
  getCatalogueWithStatus,
  getMissionHistoryPage,
  submitMission,
};
