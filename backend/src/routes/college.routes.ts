import { Router } from "express";
import { UserRole } from "@prisma/client";
import * as collegeController from "../controllers/college.controller";
import { authenticate, authorize } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  createCollegeSchema,
  importCollegesSchema,
  listCollegesQuerySchema,
  updateCollegeSchema,
} from "../validators/college.validator";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  validate(listCollegesQuerySchema),
  collegeController.listColleges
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

