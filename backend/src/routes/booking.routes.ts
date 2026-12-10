import { Router } from "express";
import { UserRole } from "@prisma/client";
import * as bookingController from "../controllers/booking.controller";
import { authenticate, authorize } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  blockSeatSchema,
  bookingIdParamSchema,
  listMyBookingsQuerySchema,
} from "../validators/booking.validator";

const router = Router();

router.use(authenticate, authorize(UserRole.STUDENT));

router.post("/block", validate(blockSeatSchema), bookingController.blockSeat);
router.get("/me", validate(listMyBookingsQuerySchema), bookingController.getMyBookings);
router.post("/:id/cancel", validate(bookingIdParamSchema), bookingController.cancelMyBooking);

export default router;
