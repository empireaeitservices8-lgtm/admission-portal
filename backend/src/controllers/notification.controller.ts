import type { Request, Response } from "express";
import * as notificationService from "../services/notification.service";
import { sendSuccess } from "../utils/apiResponse";

export async function listNotifications(req: Request, res: Response): Promise<void> {
  const items = await notificationService.listNotifications(req.user!);
  sendSuccess(res, items, "Notifications fetched");
}

export async function markAllRead(req: Request, res: Response): Promise<void> {
  const result = await notificationService.markAllNotificationsRead(req.user!);
  sendSuccess(res, result, "Notifications marked as read");
}

export async function markOneRead(req: Request, res: Response): Promise<void> {
  const result = await notificationService.markNotificationRead(
    req.user!,
    String(req.params.id)
  );
  sendSuccess(res, result, "Notification marked as read");
}
