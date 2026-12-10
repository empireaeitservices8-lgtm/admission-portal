import { Router } from "express";
import { UserRole } from "@prisma/client";
import * as bookingController from "../controllers/booking.controller";
import { authenticate, authorize } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  blockSeatSchema,
  bookingIdParamSchema,
  listBookingsQuerySchema,
  listMyBookingsQuerySchema,
  listSeatHoldsQuerySchema,
} from "../validators/booking.validator";

const router = Router();

router.use(authenticate);

// Admin / scoped listing endpoints
router.get(
  "/",
  validate(listBookingsQuerySchema),
  bookingController.listSeatBookings
);
router.get(
  "/holds",
  validate(listSeatHoldsQuerySchema),
  bookingController.listSeatHolds
);

// Student mobile endpoints
router.post(
  "/block",
  authorize(UserRole.STUDENT),
  validate(blockSeatSchema),
  bookingController.blockSeat
);
router.get(
  "/me",
  authorize(UserRole.STUDENT),
  validate(listMyBookingsQuerySchema),
  bookingController.getMyBookings
);
router.post(
  "/:id/cancel",
  authorize(UserRole.STUDENT),
  validate(bookingIdParamSchema),
  bookingController.cancelMyBooking
);

export default router;
