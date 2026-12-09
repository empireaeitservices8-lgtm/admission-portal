import type { Request, Response } from "express";
import type { UserRole } from "@prisma/client";
import * as userService from "../services/user.service";
import { sendCreated, sendPaginated, sendSuccess } from "../utils/apiResponse";

export async function listUsers(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const role = req.query.role as UserRole | undefined;
  const isActive =
    typeof req.query.isActive === "boolean" ? req.query.isActive : undefined;
  const search = req.query.search as string | undefined;

  const { items, total } = await userService.listUsers(req.user!, {
    role,
    isActive,
    search,
    page,
    limit,
  });

  sendPaginated(res, items, { page, limit, total }, "Users fetched");
}

export async function getUserById(req: Request, res: Response): Promise<void> {
  const user = await userService.getUserById(req.user!, String(req.params.id));
  sendSuccess(res, user, "User fetched");
}

export async function createCollegeAdmin(req: Request, res: Response): Promise<void> {
  const user = await userService.createCollegeAdmin(req.user!, req.body);
  sendCreated(res, user, "College Admin created successfully");
}

export async function createConsultancyStaff(req: Request, res: Response): Promise<void> {
  const user = await userService.createConsultancyStaff(req.user!, req.body);
  sendCreated(res, user, "Consultancy Staff created successfully");
}

export async function updateUserStatus(req: Request, res: Response): Promise<void> {
  const user = await userService.setUserActiveStatus(
    req.user!,
    String(req.params.id),
    req.body
  );
  sendSuccess(
    res,
    user,
    `User ${req.body.isActive ? "activated" : "deactivated"} successfully`
  );
}

export async function listConsultancies(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const isActive =
    req.query.isActive === "true"
      ? true
      : req.query.isActive === "false"
        ? false
        : undefined;

  const { items, total } = await userService.listConsultancies({
    isActive,
    page,
    limit,
  });

  sendPaginated(res, items, { page, limit, total }, "Consultancies fetched");
}

export async function approveOrRejectConsultancy(
  req: Request,
  res: Response
): Promise<void> {
  const updated = await userService.approveOrRejectConsultancy(
    req.user!,
    String(req.params.consultancyId),
    req.body
  );
  sendSuccess(
    res,
    updated,
    `Consultancy ${req.body.approved ? "approved" : "rejected"} successfully`
  );
}

