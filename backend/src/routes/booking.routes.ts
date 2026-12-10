import { Router } from "express";
import * as bookingController from "../controllers/booking.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  listBookingsQuerySchema,
  listSeatHoldsQuerySchema,
} from "../validators/booking.validator";

const router = Router();

router.use(authenticate);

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

export default router;

