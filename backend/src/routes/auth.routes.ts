import { Router } from "express";
import * as authController from "../controllers/auth.controller";
import {
  authenticate,
  authenticateStudentRegistration,
} from "../middlewares/auth.middleware";
import { requireConsultancyEnabled } from "../middlewares/feature.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  logoutSchema,
  refreshTokenSchema,
  registerCollegeSchema,
  registerConsultancySchema,
  registerStudentSchema,
  resetPasswordSchema,
  studentOtpRequestSchema,
  studentOtpVerifySchema,
  updateProfileSchema,
} from "../validators/auth.validator";

const router = Router();

// Public registration (students require verified OTP registration token; consultancies & colleges)
router.post(
  "/register/student",
  authenticateStudentRegistration,
  validate(registerStudentSchema),
  authController.registerStudent
);
router.post(
  "/student/register",
  authenticateStudentRegistration,
  validate(registerStudentSchema),
  authController.registerStudent
);
router.post(
  "/register/consultancy",
  requireConsultancyEnabled,
  validate(registerConsultancySchema),
  authController.registerConsultancy
);
router.post(
  "/register/college",
  validate(registerCollegeSchema),
  authController.registerCollege
);

// Login endpoints (unified + role-specific portals)
router.post("/login", validate(loginSchema), authController.login);
router.post("/super-admin/login", validate(loginSchema), authController.superAdminLogin);
router.post("/college-admin/login", validate(loginSchema), authController.collegeAdminLogin);
router.post(
  "/consultancy/login",
  requireConsultancyEnabled,
  validate(loginSchema),
  authController.consultancyLogin
);
router.post(
  "/staff/login",
  requireConsultancyEnabled,
  validate(loginSchema),
  authController.staffLogin
);

// Student OTP login (request/send + verify)
router.post(
  "/student/otp/request",
  validate(studentOtpRequestSchema),
  authController.requestStudentOtp
);
router.post(
  "/student/otp/send",
  validate(studentOtpRequestSchema),
  authController.requestStudentOtp
);
router.post(
  "/student/otp/verify",
  validate(studentOtpVerifySchema),
  authController.verifyStudentOtp
);

// Token lifecycle & password recovery
router.post("/refresh", validate(refreshTokenSchema), authController.refresh);
router.post("/logout", authenticate, validate(logoutSchema), authController.logout);
router.post(
  "/forgot-password",
  validate(forgotPasswordSchema),
  authController.forgotPassword
);
router.post(
  "/reset-password",
  validate(resetPasswordSchema),
  authController.resetPassword
);

// Authenticated user endpoints
router.post(
  "/change-password",
  authenticate,
  validate(changePasswordSchema),
  authController.changePassword
);
router.get("/me", authenticate, authController.me);
router.patch(
  "/me",
  authenticate,
  validate(updateProfileSchema),
  authController.updateMe
);

export default router;

