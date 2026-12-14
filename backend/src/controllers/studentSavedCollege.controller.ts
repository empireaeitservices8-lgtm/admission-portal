import type { Request, Response } from "express";
import { getAuthenticatedStudentRecord } from "../services/studentDashboard.service.js";
import * as studentSavedCollegeService from "../services/studentSavedCollege.service.js";
import { sendCreated, sendPaginated, sendSuccess } from "../utils/apiResponse.js";
import { AppError } from "../utils/appError.js";

function requireUserId(req: Request): string {
  if (!req.user) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }
  return req.user.id;
}

export async function listSavedCollegesController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const student = await getAuthenticatedStudentRecord(userId);
  const raw = req.query as unknown as Record<string, unknown>;
  const result = await studentSavedCollegeService.listSavedColleges(student.id, {
    page: Number(raw.page) || 1,
    limit: Number(raw.limit) || 20,
  });
  return sendPaginated(res, result.items, result.pagination, "Saved colleges fetched successfully");
}

export async function saveCollegeController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const student = await getAuthenticatedStudentRecord(userId);
  const { collegeId } = req.body as { collegeId: string };
  const result = await studentSavedCollegeService.saveCollegeForStudent(student.id, collegeId);
  if (result.alreadySaved) {
    return sendSuccess(res, result, "College is already in saved list");
  }
  return sendCreated(res, result, "College saved successfully");
}

export async function unsaveCollegeController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const student = await getAuthenticatedStudentRecord(userId);
  const collegeId = String(req.params.collegeId);
  const result = await studentSavedCollegeService.unsaveCollegeForStudent(student.id, collegeId);
  return sendSuccess(res, result, "College removed from saved list");
}
