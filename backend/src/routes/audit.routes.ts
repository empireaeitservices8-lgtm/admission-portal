import { Router } from "express";
import { UserRole } from "@prisma/client";
import * as auditController from "../controllers/audit.controller";
import { authenticate, authorize } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import { listAuditLogsQuerySchema } from "../validators/audit.validator";

const router = Router();

router.use(authenticate, authorize(UserRole.SUPER_ADMIN));

router.get("/", validate(listAuditLogsQuerySchema), auditController.listAuditLogs);
router.get("/stream", auditController.streamAuditLogs);

export default router;

