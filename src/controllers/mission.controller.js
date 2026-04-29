import { missionService } from "../services/mission.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * GET /missions/catalogue
 * Returns all active missions merged with the authenticated user's submission status.
 */
const catalogue = asyncHandler(async (req, res) => {
  const result = await missionService.getCatalogueWithStatus({
    uid: req.user?.uid,
    email: req.user?.email,
  });

  res.status(200).json({
    success: true,
    message: "Mission catalogue fetched successfully.",
    data: { missions: result },
  });
});

/**
 * POST /missions/submit
 * Body: { missionId, proofData: { username?, proofLink?, imageUrls[] } }
 */
const submit = asyncHandler(async (req, res) => {
  const result = await missionService.submitMission({
    uid: req.user?.uid,
    email: req.user?.email,
    missionId: req.body?.missionId,
    proofData: req.body?.proofData,
  });

  res.status(201).json({
    success: true,
    message: "Mission proof submitted successfully. It is now under review.",
    data: result,
  });
});

/**
 * GET /missions/history?page=&limit=
 * Paginated list of the user's mission submissions.
 */
const history = asyncHandler(async (req, res) => {
  const result = await missionService.getMissionHistoryPage({
    uid: req.user?.uid,
    email: req.user?.email,
    page: req.query.page,
    limit: req.query.limit,
  });

  res.status(200).json({
    success: true,
    message: "Mission history fetched successfully.",
    data: {
      submissions: result.items,
      pagination: result.pagination,
    },
  });
});

export const missionController = {
  catalogue,
  history,
  submit,
};
