import type { ApplicationStatus } from "@prisma/client";
import type { Request, Response } from "express";
import * as applicationService from "../services/application.service";
import { sendCreated, sendSuccess } from "../utils/apiResponse";

export async function listApplications(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const search =
    typeof req.query.search === "string" && req.query.search.trim()
      ? req.query.search.trim()
      : undefined;
  const status =
    typeof req.query.status === "string" && req.query.status.trim()
      ? (req.query.status.trim() as ApplicationStatus)
      : undefined;
  const source =
    req.query.source === "DIRECT" || req.query.source === "CONSULTANCY"
      ? req.query.source
      : undefined;

  const { summary, items, total } = await applicationService.listApplications(req.user!, {
    search,
    status,
    source,
    page,
    limit,
  });

  sendSuccess(
    res,
    {
      summary,
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
    "Applications fetched"
  );
}

export async function decideApplication(req: Request, res: Response): Promise<void> {
  const updated = await applicationService.decideApplication(
    req.user!,
    String(req.params.id),
    req.body
  );
  sendSuccess(res, updated, "Application status updated");
}

export async function assignCounselor(req: Request, res: Response): Promise<void> {
  const updated = await applicationService.assignCounselor(
    req.user!,
    String(req.params.id),
    req.body.staffUserId
  );
  sendSuccess(res, updated, "Counselor assigned successfully");
}

export async function addFollowUpNote(req: Request, res: Response): Promise<void> {
  const note = await applicationService.addFollowUpNote(
    req.user!,
    String(req.params.id),
    req.body.note
  );
  sendCreated(res, note, "Follow-up note saved");
}
