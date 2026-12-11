import { prisma } from "../config/database";
import type { AuthenticatedUser } from "../types/auth.types";
import { AppError } from "../utils/appError";

export async function listNotifications(actor: AuthenticatedUser) {
  const rows = await prisma.notification.findMany({
    where: { userId: actor.id },
    orderBy: [{ createdAt: "desc" }],
    take: 50,
  });

  return rows.map((n) => ({
    id: n.id,
    channel: n.channel,
    title: n.title,
    message: n.message,
    status: n.status,
    read: Boolean(n.readAt),
    readAt: n.readAt?.toISOString() ?? null,
    createdAt: n.createdAt.toISOString(),
  }));
}

export async function markAllNotificationsRead(actor: AuthenticatedUser) {
  const result = await prisma.notification.updateMany({
    where: { userId: actor.id, readAt: null },
    data: { readAt: new Date() },
  });
  return { updatedCount: result.count };
}

export async function markNotificationRead(
  actor: AuthenticatedUser,
  notificationId: string
) {
  const existing = await prisma.notification.findFirst({
    where: { id: notificationId, userId: actor.id },
  });
  if (!existing) {
    throw new AppError("Notification not found", 404, "NOTIFICATION_NOT_FOUND");
  }
  const updated = await prisma.notification.update({
    where: { id: existing.id },
    data: { readAt: existing.readAt ?? new Date() },
  });
  return {
    id: updated.id,
    read: Boolean(updated.readAt),
    readAt: updated.readAt?.toISOString() ?? null,
  };
}
