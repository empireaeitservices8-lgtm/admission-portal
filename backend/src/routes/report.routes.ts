import { Router } from "express";
import { UserRole } from "@prisma/client";
import * as reportController from "../controllers/report.controller";
import { authenticate, authorize } from "../middlewares/auth.middleware";
import { requireConsultancyEnabled } from "../middlewares/feature.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  collegeAdminReportQuerySchema,
  superAdminReportQuerySchema,
} from "../validators/report.validator";

const router = Router();

router.use(authenticate);

router.get(
  "/super-admin",
  authorize(UserRole.SUPER_ADMIN),
  validate(superAdminReportQuerySchema),
  reportController.getSuperAdminReport
);

router.get(
  "/college-admin",
  authorize(UserRole.COLLEGE_ADMIN),
  validate(collegeAdminReportQuerySchema),
  reportController.getCollegeAdminReport
);

router.get(
  "/consultancy",
  requireConsultancyEnabled,
  authorize(UserRole.CONSULTANCY_ADMIN),
  reportController.getConsultancyReport
);

export default router;

