import type { Request, Response } from "express";
import * as studentNotificationService from "../services/studentNotification.service.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { AppError } from "../utils/appError.js";

function requireUserId(req: Request): string {
  if (!req.user) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }
  return req.user.id;
}

export async function listNotificationsController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const raw = req.query as unknown as Record<string, unknown>;
  const result = await studentNotificationService.listStudentNotifications(userId, {
    isRead:
      typeof raw.isRead === "boolean"
        ? raw.isRead
        : raw.isRead === "true"
          ? true
          : raw.isRead === "false"
            ? false
            : undefined,
    type: typeof raw.type === "string" ? raw.type : undefined,
    page: Number(raw.page) || 1,
    limit: Number(raw.limit) || 20,
  });
  return sendSuccess(res, result, "Notifications fetched successfully");
}

export async function getUnreadNotificationCountController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const result = await studentNotificationService.getUnreadNotificationCount(userId);
  return sendSuccess(res, result, "Unread notification count fetched successfully");
}

export async function markNotificationReadController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const notificationId = String(req.params.notificationId);
  const result = await studentNotificationService.markNotificationAsRead(userId, notificationId);
  return sendSuccess(res, result, "Notification marked as read");
}

export async function markAllNotificationsReadController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const result = await studentNotificationService.markAllNotificationsAsRead(userId);
  return sendSuccess(res, result, "All notifications marked as read");
}
