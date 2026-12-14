import type { Request, Response } from "express";
import * as studentDashboardService from "../services/studentDashboard.service.js";
import { sendPaginated, sendSuccess } from "../utils/apiResponse.js";
import { AppError } from "../utils/appError.js";

function requireUserId(req: Request): string {
  if (!req.user) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }
  return req.user.id;
}

export async function getDashboardController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const query = req.query as { state?: string; district?: string };
  const result = await studentDashboardService.getStudentDashboard(userId, query);
  return sendSuccess(res, result, "Student dashboard fetched successfully");
}

export async function getStatesController(_req: Request, res: Response) {
  const states = await studentDashboardService.getAvailableStates();
  return sendSuccess(res, states, "Available states fetched successfully");
}

export async function getDistrictsController(req: Request, res: Response) {
  const query = req.query as { state?: string; stateId?: string };
  const districts = await studentDashboardService.getDistrictsByState(query);
  return sendSuccess(res, districts, "Districts fetched successfully");
}

export async function getCoursesController(req: Request, res: Response) {
  const query = req.query as unknown as {
    search?: string;
    state?: string;
    district?: string;
    page: number;
    limit: number;
  };
  const result = await studentDashboardService.getAvailableCoursesForStudents({
    search: query.search,
    state: query.state,
    district: query.district,
    page: Number(query.page) || 1,
    limit: Number(query.limit) || 50,
  });
  return sendPaginated(res, result.items, result.pagination, "Courses fetched successfully");
}

export async function getPreferencesController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const result = await studentDashboardService.getStudentPreferences(userId);
  return sendSuccess(res, result, "Student preferences fetched successfully");
}

export async function updatePreferencesController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const body = req.body as {
    state?: string | null;
    district?: string | null;
    preferredCourse?: string | null;
    category?: string | null;
  };
  const result = await studentDashboardService.updateStudentPreferences(userId, body);
  return sendSuccess(res, result, "Student preferences updated successfully");
}

export async function getProfileStatisticsController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const result = await studentDashboardService.getStudentProfileStatistics(userId);
  return sendSuccess(res, result, "Student profile statistics fetched successfully");
}
