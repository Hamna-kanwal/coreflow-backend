const express = require("express");
const {
  register,
  userLogin,
  logout,
  updatePersonalInfo,
  UpdateProfile,
  getAllUsers,
  deleteUser,
  getExercisesWithSubCount,
  getTotalUsers,
  selectUserLevel,
  verifyEmail,
  checkUserPaymentStatus,
  incrementVideoCount,
  getPaymentHistory,
  changePassword,
  uploadProfileImage,
  getSecureDownloadLink,
  resendVerificationEmail,
  deleteUserAccount,
} = require("../controller/userController");

const {
  getPlans,
  createPaymentIntent,
  verifyMobilePayment,
  cancelSubscription,
  getCoachingAccess,
} = require("../controller/subscription");

const { isAuthenticated, verifyAdmin } = require("../middleware/isAuthenticated");

const router = express.Router();

/* ================= AUTH ROUTES ================= */
router.post("/register", register);
router.get("/verify-email/:token", verifyEmail);
router.post("/login", userLogin);
router.get("/logout", logout);

/* ================= PROFILE ROUTES ================= */
router.post("/profile/updatePersonalInfo", isAuthenticated, updatePersonalInfo);
router.get("/profile/updatePersonalInfo", isAuthenticated, updatePersonalInfo);
router.post("/profile/update", isAuthenticated, UpdateProfile);

/* ================= USER MANAGEMENT ================= */
router.get("/getUsers", isAuthenticated, getAllUsers); // any authenticated user
router.get("/getAllUsers", isAuthenticated, verifyAdmin, getAllUsers); // only admin
router.delete("/delete/:id", isAuthenticated, verifyAdmin, deleteUser);
router.delete("/delete-users", isAuthenticated, deleteUserAccount);
router.get("/trainings/exercises/count", isAuthenticated, verifyAdmin, getExercisesWithSubCount);
router.post("/select-user-level", isAuthenticated, selectUserLevel);

router.get("/total", isAuthenticated, verifyAdmin, getTotalUsers);
router.get("/payment-status", isAuthenticated, checkUserPaymentStatus);
router.post("/update-video-count", isAuthenticated, incrementVideoCount);

/* ================= SUBSCRIPTION ROUTES ================= */
// Returns the available plans, trial days and founding price status
router.get("/plans", isAuthenticated, getPlans);

// Creates a Stripe subscription (with the 7-day trial when eligible)
router.post("/create-payment-intent", isAuthenticated, createPaymentIntent);

// Verifies the subscription after the app confirms the card
router.post("/verify-mobile-payment", isAuthenticated, verifyMobilePayment);

// Cancels the subscription at the end of the current period
router.post("/cancel-subscription", isAuthenticated, cancelSubscription);

// Returns the WhatsApp link for active Premium members only
router.get("/coaching-access", isAuthenticated, getCoachingAccess);

router.get("/admin/all-payments", isAuthenticated, verifyAdmin, getPaymentHistory);
router.put("/user/change-password", isAuthenticated, changePassword);
router.post("/profile/updatePersonalInfo", isAuthenticated, updatePersonalInfo);
router.put("/upload-profile-image", isAuthenticated, uploadProfileImage);
router.get("/download/:id", isAuthenticated, getSecureDownloadLink);
router.post("/resend-verification", resendVerificationEmail);

module.exports = router;