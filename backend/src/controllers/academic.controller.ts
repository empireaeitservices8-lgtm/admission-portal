import type { Request, Response } from "express";
import type { QuotaType } from "@prisma/client";
import * as academicService from "../services/academic.service";
import { sendCreated, sendPaginated, sendSuccess } from "../utils/apiResponse";

export async function getOverview(req: Request, res: Response): Promise<void> {
  const data = await academicService.getAcademicsOverview(req.user!);
  sendSuccess(res, data, "Academics overview fetched");
}

export async function listDepartments(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const { items, total } = await academicService.listDepartments(req.user!, {
    search: req.query.search as string | undefined,
    collegeId: req.query.collegeId as string | undefined,
    page,
    limit,
  });
  sendPaginated(res, items, { page, limit, total }, "Departments fetched");
}

export async function createDepartment(req: Request, res: Response): Promise<void> {
  const dept = await academicService.createDepartment(req.user!, req.body);
  sendCreated(res, dept, "Department created successfully");
}

export async function listCourses(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const { items, total } = await academicService.listCourses(req.user!, {
    search: req.query.search as string | undefined,
    collegeId: req.query.collegeId as string | undefined,
    page,
    limit,
  });
  sendPaginated(res, items, { page, limit, total }, "Courses fetched");
}

export async function createCourse(req: Request, res: Response): Promise<void> {
  const course = await academicService.createCourse(req.user!, req.body);
  sendCreated(res, course, "Course created successfully");
}

export async function listSeatQuotas(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const { items, total } = await academicService.listSeatQuotas(req.user!, {
    search: req.query.search as string | undefined,
    academicYear: req.query.academicYear as string | undefined,
    quotaType: req.query.quotaType as QuotaType | undefined,
    page,
    limit,
  });
  sendPaginated(res, items, { page, limit, total }, "Seat inventory fetched");
}

export async function createSeatQuota(req: Request, res: Response): Promise<void> {
  const quota = await academicService.createSeatQuota(req.user!, req.body);
  sendCreated(res, quota, "Seat quota created successfully");
}

export async function updateDepartment(req: Request, res: Response): Promise<void> {
  const dept = await academicService.updateDepartment(
    req.user!,
    String(req.params.id),
    req.body
  );
  sendSuccess(res, dept, "Department updated successfully");
}

export async function updateCourse(req: Request, res: Response): Promise<void> {
  const course = await academicService.updateCourse(
    req.user!,
    String(req.params.id),
    req.body
  );
  sendSuccess(res, course, "Course updated successfully");
}

export async function updateSeatQuota(req: Request, res: Response): Promise<void> {
  const quota = await academicService.updateSeatQuota(
    req.user!,
    String(req.params.id),
    req.body
  );
  sendSuccess(res, quota, "Seat quota updated successfully");
}

