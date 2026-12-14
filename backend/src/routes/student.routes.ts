import { UserRole } from "@prisma/client";
import { Router } from "express";
import {
  blockSeatController,
  getActiveReservationsController,
  getBookingConfirmationController,
  getBookingDetailsController,
  listMyBookingsController,
  releaseSeatController,
} from "../controllers/studentBooking.controller.js";
import {
  getCollegeCoursesController,
  getCollegeDetailsController,
  getCourseSeatsController,
  listCollegesController,
} from "../controllers/studentCollege.controller.js";
import {
  getCoursesController,
  getDashboardController,
  getDistrictsController,
  getPreferencesController,
  getProfileStatisticsController,
  getStatesController,
  updatePreferencesController,
} from "../controllers/studentDashboard.controller.js";
import {
  getUnreadNotificationCountController,
  listNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController,
} from "../controllers/studentNotification.controller.js";
import {
  createPaymentOrderController,
  getBookingReceiptController,
  getPaymentSummaryController,
  verifyPaymentController,
} from "../controllers/studentPayment.controller.js";
import {
  listSavedCollegesController,
  saveCollegeController,
  unsaveCollegeController,
} from "../controllers/studentSavedCollege.controller.js";
import { authenticate, authorize } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  blockStudentSeatSchema,
  createPaymentOrderSchema,
  dashboardQuerySchema,
  listDistrictsQuerySchema,
  listNotificationsQuerySchema,
  listStudentBookingsQuerySchema,
  listStudentCollegesQuerySchema,
  listStudentCoursesQuerySchema,
  notificationIdParamSchema,
  saveCollegeBodySchema,
  savedCollegeParamSchema,
  studentBookingIdParamSchema,
  studentCollegeIdParamSchema,
  studentCourseSeatsSchema,
  studentReceiptQuerySchema,
  updateStudentPreferencesSchema,
  verifyPaymentSchema,
} from "../validators/student.validator.js";

const router = Router();

router.use(authenticate, authorize(UserRole.STUDENT));

// Student Home Dashboard & Discovery Metadata
router.get("/dashboard", validate(dashboardQuerySchema), getDashboardController);
router.get("/states", getStatesController);
router.get("/districts", validate(listDistrictsQuerySchema), getDistrictsController);
router.get("/courses", validate(listStudentCoursesQuerySchema), getCoursesController);
router.get("/preferences", getPreferencesController);
router.patch("/preferences", validate(updateStudentPreferencesSchema), updatePreferencesController);

// Student Read-Only College, Course & Seat Discovery
router.get("/colleges", validate(listStudentCollegesQuerySchema), listCollegesController);
router.get("/colleges/:collegeId", validate(studentCollegeIdParamSchema), getCollegeDetailsController);
router.get(
  "/colleges/:collegeId/courses",
  validate(studentCollegeIdParamSchema),
  getCollegeCoursesController
);
router.get(
  "/colleges/:collegeId/courses/:courseId/seats",
  validate(studentCourseSeatsSchema),
  getCourseSeatsController
);

// Student Seat Blocking & Bookings (static routes registered before :bookingId)
router.post("/bookings/block", validate(blockStudentSeatSchema), blockSeatController);
router.get("/bookings/active-reservations", getActiveReservationsController);
router.get("/bookings", validate(listStudentBookingsQuerySchema), listMyBookingsController);
router.get("/bookings/:bookingId", validate(studentBookingIdParamSchema), getBookingDetailsController);
router.post("/bookings/:bookingId/release", validate(studentBookingIdParamSchema), releaseSeatController);

// Student Payment & Confirmation
router.get(
  "/bookings/:bookingId/payment-summary",
  validate(studentBookingIdParamSchema),
  getPaymentSummaryController
);
router.post(
  "/bookings/:bookingId/payment/order",
  validate(createPaymentOrderSchema),
  createPaymentOrderController
);
router.post(
  "/bookings/:bookingId/payment/verify",
  validate(verifyPaymentSchema),
  verifyPaymentController
);
router.get(
  "/bookings/:bookingId/confirmation",
  validate(studentBookingIdParamSchema),
  getBookingConfirmationController
);
router.get(
  "/bookings/:bookingId/receipt",
  validate(studentReceiptQuerySchema),
  getBookingReceiptController
);

// Student Notifications (static routes registered before :notificationId)
router.get("/notifications/unread-count", getUnreadNotificationCountController);
router.patch("/notifications/read-all", markAllNotificationsReadController);
router.get("/notifications", validate(listNotificationsQuerySchema), listNotificationsController);
router.patch(
  "/notifications/:notificationId/read",
  validate(notificationIdParamSchema),
  markNotificationReadController
);

// Student Saved Colleges
router.get("/saved-colleges", listSavedCollegesController);
router.post("/saved-colleges", validate(saveCollegeBodySchema), saveCollegeController);
router.delete("/saved-colleges/:collegeId", validate(savedCollegeParamSchema), unsaveCollegeController);

// Student Profile Statistics
router.get("/profile/statistics", getProfileStatisticsController);

export default router;
