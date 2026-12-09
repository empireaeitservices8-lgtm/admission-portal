import { Router } from "express";
import academicRoutes from "./academic.routes";
import authRoutes from "./auth.routes";
import collegeRoutes from "./college.routes";
import healthRoutes from "./health.routes";
import userRoutes from "./user.routes";

const router = Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/colleges", collegeRoutes);
router.use("/academics", academicRoutes);

export default router;

