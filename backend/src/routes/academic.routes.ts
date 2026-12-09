import { Router } from "express";
import { UserRole } from "@prisma/client";
import * as academicController from "../controllers/academic.controller";
import { authenticate, authorize } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  createCourseSchema,
  createDepartmentSchema,
  createSeatQuotaSchema,
  listAcademicsQuerySchema,
  updateCourseSchema,
  updateDepartmentSchema,
  updateSeatQuotaSchema,
} from "../validators/academic.validator";

const router = Router();

router.use(authenticate);

router.get("/overview", academicController.getOverview);

router.get(
  "/departments",
  validate(listAcademicsQuerySchema),
  academicController.listDepartments
);
router.post(
  "/departments",
  authorize(UserRole.SUPER_ADMIN, UserRole.COLLEGE_ADMIN),
  validate(createDepartmentSchema),
  academicController.createDepartment
);

router.get(
  "/courses",
  validate(listAcademicsQuerySchema),
  academicController.listCourses
);
router.post(
  "/courses",
  authorize(UserRole.SUPER_ADMIN, UserRole.COLLEGE_ADMIN),
  validate(createCourseSchema),
  academicController.createCourse
);

router.get(
  "/seat-quotas",
  validate(listAcademicsQuerySchema),
  academicController.listSeatQuotas
);
router.post(
  "/seat-quotas",
  authorize(UserRole.SUPER_ADMIN, UserRole.COLLEGE_ADMIN),
  validate(createSeatQuotaSchema),
  academicController.createSeatQuota
);
router.patch(
  "/departments/:id",
  authorize(UserRole.SUPER_ADMIN, UserRole.COLLEGE_ADMIN),
  validate(updateDepartmentSchema),
  academicController.updateDepartment
);
router.patch(
  "/courses/:id",
  authorize(UserRole.SUPER_ADMIN, UserRole.COLLEGE_ADMIN),
  validate(updateCourseSchema),
  academicController.updateCourse
);
router.patch(
  "/seat-quotas/:id",
  authorize(UserRole.SUPER_ADMIN, UserRole.COLLEGE_ADMIN),
  validate(updateSeatQuotaSchema),
  academicController.updateSeatQuota
);

export default router;

