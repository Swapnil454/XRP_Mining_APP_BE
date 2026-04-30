import { authService } from "../services/auth.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const getIdTokenFromRequest = (req) => {
  const authorizationHeader = req.headers?.authorization;

  if (
    typeof authorizationHeader === "string" &&
    authorizationHeader.startsWith("Bearer ")
  ) {
    const headerToken = authorizationHeader.slice(7).trim();
    if (headerToken) {
      return headerToken;
    }
  }

  if (typeof req.body?.idToken === "string" && req.body.idToken.trim()) {
    return req.body.idToken.trim();
  }

  return undefined;
};

const register = asyncHandler(async (req, res) => {
  const user = await authService.registerUser({
    ...req.body,
    idToken: getIdTokenFromRequest(req),
  });

  res.status(201).json({
    success: true,
    message: "Account created successfully.",
    data: {
      user,
      isNewUser: true,
    },
  });
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.loginUser({
    ...req.body,
    idToken: getIdTokenFromRequest(req),
  });

  res.status(200).json({
    success: true,
    message: "Login successful.",
    data: {
      user: result.user,
      isNewUser: result.isNewUser,
    },
  });
});

const reactivate = asyncHandler(async (req, res) => {
  const user = await authService.reactivateUserAccount({
    ...req.body,
    idToken: getIdTokenFromRequest(req),
  });

  res.status(200).json({
    success: true,
    message: "Account reactivated successfully.",
    data: {
      user,
    },
  });
});

const me = asyncHandler(async (req, res) => {
  const user = await authService.getAuthenticatedUser(req.user.uid);

  res.status(200).json({
    success: true,
    message: "User profile fetched successfully.",
    data: {
      user,
    },
  });
});

const updateMe = asyncHandler(async (req, res) => {
  const user = await authService.updateAuthenticatedUserProfile({
    uid: req.user?.uid,
    name: req.body?.name,
    imageFile: req.file,
    imageUrl: req.body?.imageUrl,
  });

  res.status(200).json({
    success: true,
    message: "User profile updated successfully.",
    data: {
      user,
    },
  });
});

const applyReferralCode = asyncHandler(async (req, res) => {
  const user = await authService.applyReferralCode({
    uid: req.user?.uid,
    referralCode: req.body?.referralCode,
  });

  res.status(200).json({
    success: true,
    message: "Referral code applied successfully.",
    data: {
      user,
    },
  });
});

const deleteAccount = asyncHandler(async (req, res) => {
  console.log(`[authController.deleteAccount] Received request for uid: ${req.user?.uid}`);
  await authService.deleteUser({
    uid: req.user?.uid,
    email: req.user?.email,
  });

  res.status(200).json({
    success: true,
    message: "Account deleted successfully.",
  });
});

const acceptTerms = asyncHandler(async (req, res) => {
  await authService.acceptTerms(req.user?.uid);

  res.status(200).json({
    success: true,
    message: "Terms accepted successfully.",
  });
});

export const authController = {
  register,
  login,
  reactivate,
  me,
  updateMe,
  acceptTerms,
  applyReferralCode,
  deleteAccount,
};
