import { Router } from "express";
import { UserRole } from "@prisma/client";
import * as userController from "../controllers/user.controller";
import {
  authenticate,
  authorize,
  requireSelfOrRoles,
} from "../middlewares/auth.middleware";
import { requireConsultancyEnabled } from "../middlewares/feature.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  consultancyApprovalSchema,
  createCollegeAdminSchema,
  createConsultancyStaffSchema,
  listUsersQuerySchema,
  updateUserStatusSchema,
  userIdParamSchema,
} from "../validators/user.validator";

const router = Router();

router.use(authenticate);

// User listing & lookup (scoped by role in service)
router.get(
  "/",
  authorize(UserRole.SUPER_ADMIN, UserRole.COLLEGE_ADMIN, UserRole.CONSULTANCY_ADMIN),
  validate(listUsersQuerySchema),
  userController.listUsers
);

router.get(
  "/consultancies",
  requireConsultancyEnabled,
  authorize(UserRole.SUPER_ADMIN),
  userController.listConsultancies
);

router.patch(
  "/consultancies/:consultancyId/approval",
  requireConsultancyEnabled,
  authorize(UserRole.SUPER_ADMIN),
  validate(consultancyApprovalSchema),
  userController.approveOrRejectConsultancy
);

router.post(
  "/college-admins",
  authorize(UserRole.SUPER_ADMIN),
  validate(createCollegeAdminSchema),
  userController.createCollegeAdmin
);

router.post(
  "/consultancy-staff",
  requireConsultancyEnabled,
  authorize(UserRole.CONSULTANCY_ADMIN),
  validate(createConsultancyStaffSchema),
  userController.createConsultancyStaff
);

router.get(
  "/:id",
  validate(userIdParamSchema),
  requireSelfOrRoles(UserRole.SUPER_ADMIN, UserRole.CONSULTANCY_ADMIN),
  userController.getUserById
);

router.patch(
  "/:id/status",
  authorize(UserRole.SUPER_ADMIN, UserRole.CONSULTANCY_ADMIN),
  validate(updateUserStatusSchema),
  userController.updateUserStatus
);

export default router;

