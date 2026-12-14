import type { Request, Response } from "express";
import * as studentCollegeService from "../services/studentCollege.service.js";
import type { StudentCollegeListQuery } from "../types/student.types.js";
import { sendPaginated, sendSuccess } from "../utils/apiResponse.js";
import { AppError } from "../utils/appError.js";

function requireUserId(req: Request): string {
  if (!req.user) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }
  return req.user.id;
}

export async function listCollegesController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const raw = req.query as unknown as Record<string, unknown>;
  const query: StudentCollegeListQuery = {
    search: typeof raw.search === "string" ? raw.search : undefined,
    state: typeof raw.state === "string" ? raw.state : undefined,
    stateId: typeof raw.stateId === "string" ? raw.stateId : undefined,
    district: typeof raw.district === "string" ? raw.district : undefined,
    districtId: typeof raw.districtId === "string" ? raw.districtId : undefined,
    courseId: typeof raw.courseId === "string" ? raw.courseId : undefined,
    courseName: typeof raw.courseName === "string" ? raw.courseName : undefined,
    managementType: typeof raw.managementType === "string" ? raw.managementType : undefined,
    admissionOpen:
      typeof raw.admissionOpen === "boolean"
        ? raw.admissionOpen
        : raw.admissionOpen === "true"
          ? true
          : raw.admissionOpen === "false"
            ? false
            : undefined,
    quotaType: raw.quotaType as StudentCollegeListQuery["quotaType"],
    seatCategoryId: typeof raw.seatCategoryId === "string" ? raw.seatCategoryId : undefined,
    hasAvailableSeats:
      typeof raw.hasAvailableSeats === "boolean"
        ? raw.hasAvailableSeats
        : raw.hasAvailableSeats === "true"
          ? true
          : raw.hasAvailableSeats === "false"
            ? false
            : undefined,
    latitude: raw.latitude !== undefined ? Number(raw.latitude) : undefined,
    longitude: raw.longitude !== undefined ? Number(raw.longitude) : undefined,
    sortBy: raw.sortBy as StudentCollegeListQuery["sortBy"],
    sortOrder: raw.sortOrder as StudentCollegeListQuery["sortOrder"],
    page: Number(raw.page) || 1,
    limit: Number(raw.limit) || 10,
  };

  const result = await studentCollegeService.listStudentColleges(userId, query);
  const message = result.usedNearestFallback
    ? "Colleges fetched successfully (nearest-college distance sorting is unavailable without college coordinates; sorted alphabetically by college name)"
    : "Colleges fetched successfully";
  return sendPaginated(res, result.items, result.pagination, message);
}

export async function getCollegeDetailsController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const collegeId = String(req.params.collegeId);
  const query = req.query as unknown as {
    courseId?: string;
  };
  const result = await studentCollegeService.getStudentCollegeDetails(userId, collegeId, {
    courseId: query.courseId,
  });
  return sendSuccess(res, result, "College details fetched successfully");
}

export async function getCollegeCoursesController(req: Request, res: Response) {
  requireUserId(req);
  const collegeId = String(req.params.collegeId);
  const result = await studentCollegeService.getStudentCollegeCourses(collegeId);
  return sendSuccess(res, result, "College courses fetched successfully");
}

export async function getCourseSeatsController(req: Request, res: Response) {
  requireUserId(req);
  const collegeId = String(req.params.collegeId);
  const courseId = String(req.params.courseId);
  const query = req.query as { academicYear?: string };
  const result = await studentCollegeService.getStudentCourseSeats(
    collegeId,
    courseId,
    query.academicYear
  );
  return sendSuccess(res, result, "Available seat categories fetched successfully");
}
