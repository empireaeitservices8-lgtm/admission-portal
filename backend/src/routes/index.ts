import { Router } from "express";
import academicRoutes from "./academic.routes";
import applicationRoutes from "./application.routes";
import auditRoutes from "./audit.routes";
import authRoutes from "./auth.routes";
import bookingRoutes from "./booking.routes";
import collegeRoutes from "./college.routes";
import healthRoutes from "./health.routes";
import notificationRoutes from "./notification.routes";
import paymentRoutes from "./payment.routes";
import reportRoutes from "./report.routes";
import studentRoutes from "./student.routes";
import userRoutes from "./user.routes";

const router = Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/colleges", collegeRoutes);
router.use("/academics", academicRoutes);
router.use("/applications", applicationRoutes);
router.use("/payments", paymentRoutes);
router.use("/notifications", notificationRoutes);
router.use("/audit-logs", auditRoutes);
router.use("/reports", reportRoutes);
router.use("/bookings", bookingRoutes);
router.use("/student", studentRoutes);

export default router;
