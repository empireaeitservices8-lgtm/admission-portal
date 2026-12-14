import { Router } from "express";
import { UserRole } from "@prisma/client";
import * as applicationController from "../controllers/application.controller";
import { authenticate, authorize } from "../middlewares/auth.middleware";
import { requireConsultancyEnabled } from "../middlewares/feature.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  addFollowUpNoteSchema,
  applicationDecisionSchema,
  assignApplicationCounselorSchema,
  listApplicationsQuerySchema,
} from "../validators/application.validator";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  validate(listApplicationsQuerySchema),
  applicationController.listApplications
);

router.patch(
  "/:id/decision",
  authorize(UserRole.SUPER_ADMIN, UserRole.COLLEGE_ADMIN),
  validate(applicationDecisionSchema),
  applicationController.decideApplication
);

router.patch(
  "/:id/assign",
  requireConsultancyEnabled,
  authorize(UserRole.CONSULTANCY_ADMIN),
  validate(assignApplicationCounselorSchema),
  applicationController.assignCounselor
);

router.post(
  "/:id/notes",
  requireConsultancyEnabled,
  authorize(UserRole.CONSULTANCY_ADMIN, UserRole.CONSULTANCY_STAFF),
  validate(addFollowUpNoteSchema),
  applicationController.addFollowUpNote
);

export default router;
