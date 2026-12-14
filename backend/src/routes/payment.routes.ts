import { Router } from "express";
import { UserRole } from "@prisma/client";
import * as paymentController from "../controllers/payment.controller";
import { authenticate, authorize } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import { listPaymentsQuerySchema } from "../validators/payment.validator";

const router = Router();

router.use(authenticate, authorize(UserRole.SUPER_ADMIN, UserRole.COLLEGE_ADMIN));

router.get("/", validate(listPaymentsQuerySchema), paymentController.listPayments);

export default router;
