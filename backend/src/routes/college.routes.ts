import { Router } from "express";
import { UserRole } from "@prisma/client";
import * as collegeController from "../controllers/college.controller";
import { authenticate, authorize } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  approveCollegeSchema,
  createCollegeSchema,
  importCollegesSchema,
  listCollegesQuerySchema,
  searchCatalogQuerySchema,
  updateCollegeSchema,
  updateMyCollegeSchema,
} from "../validators/college.validator";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  validate(listCollegesQuerySchema),
  collegeController.listColleges
);

router.get(
  "/catalog",
  authorize(UserRole.SUPER_ADMIN),
  validate(searchCatalogQuerySchema),
  collegeController.searchCatalog
);

router.get(
  "/me",
  authorize(UserRole.COLLEGE_ADMIN),
  collegeController.getMyCollege
);

router.patch(
  "/me",
  authorize(UserRole.COLLEGE_ADMIN),
  validate(updateMyCollegeSchema),
  collegeController.updateMyCollege
);

router.get(
  "/me/blocked-seats",
  authorize(UserRole.COLLEGE_ADMIN),
  collegeController.getMyBlockedSeats
);

router.get("/:id", collegeController.getCollegeById);

router.post(
  "/",
  authorize(UserRole.SUPER_ADMIN),
  validate(createCollegeSchema),
  collegeController.createCollege
);

router.post(
  "/import",
  authorize(UserRole.SUPER_ADMIN),
  validate(importCollegesSchema),
  collegeController.importColleges
);

router.patch(
  "/:id/approval",
  authorize(UserRole.SUPER_ADMIN),
  validate(approveCollegeSchema),
  collegeController.approveCollege
);

router.patch(
  "/:id",
  authorize(UserRole.SUPER_ADMIN),
  validate(updateCollegeSchema),
  collegeController.updateCollege
);

router.delete(
  "/",
  authorize(UserRole.SUPER_ADMIN),
  collegeController.deleteAllColleges
);

router.delete(
  "/:id",
  authorize(UserRole.SUPER_ADMIN),
  collegeController.deleteCollege
);

export default router;

