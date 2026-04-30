import MissionCatalogue from "../models/missionCatalogue.model.js";
import MissionSubmission from "../models/missionSubmission.model.js";
import { ApiError } from "../utils/ApiError.js";
import { buildPagination, parsePaginationQuery } from "../utils/pagination.js";
import { userService } from "./user.service.js";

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

  const [catalogue, submissions] = await Promise.all([
    MissionCatalogue.find({ isActive: true }).sort({ sortOrder: 1 }).lean(),
    MissionSubmission.find({ email: resolvedEmail, isActive: true }).lean(),
  ]);

  const submissionMap = new Map(
    submissions.map((s) => [String(s.missionId), s]),
  );

  return catalogue.map((mission) => {
    const submission = submissionMap.get(String(mission._id)) || null;
    return {
      _id: mission._id,
      platform: mission.platform,
      title: mission.title,
      description: mission.description,
      rewardXrp: mission.rewardXrp,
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

  const mission = await MissionCatalogue.findOne({
    _id: missionId,
    isActive: true,
  }).lean();

  if (!mission) {
    throw new ApiError(404, "Mission not found or is no longer active.");
  }

  // Check for existing active submission
  const existing = await MissionSubmission.findOne({
    email: resolvedEmail,
    missionId: mission._id,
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

  const submission = await MissionSubmission.create({
    email: resolvedEmail,
    missionId: mission._id,
    platform: mission.platform,
    rewardXrp: mission.rewardXrp,
    proofData: normalizedProofData,
    status: "inprocess",
    isActive: true,
  });

  return {
    submission: submission.toObject(),
    mission,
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

  const [totalItems, submissions] = await Promise.all([
    MissionSubmission.countDocuments(match),
    MissionSubmission.find(match)
      .populate("missionId", "platform title iconUri")
      .sort({ createdAt: -1 })
      .skip(paginationInput.skip)
      .limit(paginationInput.limit)
      .lean(),
  ]);

  return {
    items: submissions,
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
