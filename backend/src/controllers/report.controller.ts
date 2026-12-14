import type { Request, Response } from "express";
import * as reportService from "../services/report.service";
import { sendSuccess } from "../utils/apiResponse";

export async function getSuperAdminReport(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const search = req.query.search as string | undefined;
  const isActive =
    typeof req.query.isActive === "boolean" ? req.query.isActive : undefined;

  const data = await reportService.getSuperAdminReport({
    search,
    isActive,
    page,
    limit,
  });

  sendSuccess(res, data, "Super Admin report generated");
}

export async function getCollegeAdminReport(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);

  const data = await reportService.getCollegeAdminReport(req.user!, { page, limit });
  sendSuccess(res, data, "College Admin report generated");
}

export async function getConsultancyReport(req: Request, res: Response): Promise<void> {
  const data = await reportService.getConsultancyReport(req.user!);
  sendSuccess(res, data, "Consultancy report generated");
}

