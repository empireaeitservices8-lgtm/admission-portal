import type { Request, Response } from "express";
import * as collegeService from "../services/college.service";
import { sendCreated, sendPaginated, sendSuccess } from "../utils/apiResponse";

export async function listColleges(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const search = req.query.search as string | undefined;
  const isActive =
    typeof req.query.isActive === "boolean" ? req.query.isActive : undefined;
  const admissionOpen =
    typeof req.query.admissionOpen === "boolean" ? req.query.admissionOpen : undefined;

  const { items, total } = await collegeService.listColleges(req.user!, {
    search,
    isActive,
    admissionOpen,
    page,
    limit,
  });

  sendPaginated(res, items, { page, limit, total }, "Colleges fetched");
}

export async function getCollegeById(req: Request, res: Response): Promise<void> {
  const college = await collegeService.getCollegeById(req.user!, String(req.params.id));
  sendSuccess(res, college, "College details fetched");
}

export async function createCollege(req: Request, res: Response): Promise<void> {
  const college = await collegeService.createCollege(req.user!, req.body);
  sendCreated(res, college, "College created successfully");
}

export async function updateCollege(req: Request, res: Response): Promise<void> {
  const college = await collegeService.updateCollege(
    req.user!,
    String(req.params.id),
    req.body
  );
  sendSuccess(res, college, "College updated successfully");
}

export async function importColleges(req: Request, res: Response): Promise<void> {
  const result = await collegeService.importColleges(req.user!, req.body.colleges);
  sendCreated(
    res,
    result,
    `Imported ${result.insertedCount} colleges (${result.skippedCount} skipped)`
  );
}

export async function deleteCollege(req: Request, res: Response): Promise<void> {
  const result = await collegeService.deleteCollege(req.user!, String(req.params.id));
  sendSuccess(res, result, "College deleted successfully");
}

export async function deleteAllColleges(req: Request, res: Response): Promise<void> {
  const result = await collegeService.deleteAllColleges(req.user!);
  sendSuccess(res, result, `Deleted ${result.deletedCount} college(s)`);
}

export async function getMyCollege(req: Request, res: Response): Promise<void> {
  const college = await collegeService.getMyCollege(req.user!);
  sendSuccess(res, college, "College details fetched");
}

export async function updateMyCollege(req: Request, res: Response): Promise<void> {
  const college = await collegeService.updateMyCollege(req.user!, req.body);
  sendSuccess(res, college, "College settings updated successfully");
}

export async function getMyBlockedSeats(req: Request, res: Response): Promise<void> {
  const holds = await collegeService.getMyBlockedSeats(req.user!);
  sendSuccess(res, holds, "Blocked seats fetched");
}

export async function approveCollege(req: Request, res: Response): Promise<void> {
  const college = await collegeService.approveCollege(
    req.user!,
    String(req.params.id),
    req.body
  );
  sendSuccess(
    res,
    college,
    req.body.approved ? "College approved and activated" : "College rejected"
  );
}

export async function searchCatalog(req: Request, res: Response): Promise<void> {
  const search =
    typeof req.query.search === "string" && req.query.search.trim()
      ? req.query.search.trim()
      : undefined;
  const limit = Number(req.query.limit ?? 12);
  const items = await collegeService.searchCollegeCatalog({ search, limit });
  sendSuccess(res, items, "College catalog suggestions fetched");
}

