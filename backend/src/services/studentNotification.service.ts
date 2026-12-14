import {
  NotificationChannel,
  NotificationStatus,
  type Notification,
  type Prisma,
} from "@prisma/client";
import { prisma } from "../config/database.js";
import type { StudentNotificationType } from "../types/student.types.js";
import { AppError } from "../utils/appError.js";

type DbClient = Prisma.TransactionClient | typeof prisma;

export interface CreateStudentNotificationInput {
  userId: string;
  type: StudentNotificationType;
  title: string;
  message: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
  metadata?: Record<string, unknown>;
  deduplicateKey?: string;
}

export interface FormattedStudentNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  status: NotificationStatus;
  isRead: boolean;
  readAt: string | null;
  sentAt: string | null;
  createdAt: string;
  group: "Today" | "Earlier";
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  metadata: Record<string, unknown> | null;
}

function parseMetadata(value: Prisma.JsonValue | null): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function getNotificationGroup(createdAt: Date, now: Date): "Today" | "Earlier" {
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return createdAt >= startOfToday ? "Today" : "Earlier";
}

export function formatStudentNotification(
  row: Notification,
  now: Date = new Date()
): FormattedStudentNotification {
  const meta = parseMetadata(row.metadata);
  const type = typeof meta?.type === "string" ? meta.type : "ADMISSION_UPDATE";
  const relatedEntityType =
    typeof meta?.relatedEntityType === "string" ? meta.relatedEntityType : null;
  const relatedEntityId =
    typeof meta?.relatedEntityId === "string" ? meta.relatedEntityId : null;

  return {
    id: row.id,
    type,
    title: row.title,
    message: row.message,
    status: row.status,
    isRead: row.readAt !== null,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    group: getNotificationGroup(row.createdAt, now),
    relatedEntityType,
    relatedEntityId,
    metadata: meta,
  };
}

export async function createStudentNotification(
  input: CreateStudentNotificationInput,
  db: DbClient = prisma
): Promise<Notification | null> {
  if (input.deduplicateKey) {
    const recent = await db.notification.findMany({
      where: {
        userId: input.userId,
        channel: NotificationChannel.IN_APP,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    const exists = recent.some((item) => {
      const meta = parseMetadata(item.metadata);
      return meta?.deduplicateKey === input.deduplicateKey;
    });

    if (exists) {
      return null;
    }
  }

  const now = new Date();
  const payload: Record<string, unknown> = {
    ...(input.metadata ?? {}),
    type: input.type,
    relatedEntityType: input.relatedEntityType ?? null,
    relatedEntityId: input.relatedEntityId ?? null,
    deduplicateKey: input.deduplicateKey ?? null,
  };

  return db.notification.create({
    data: {
      userId: input.userId,
      channel: NotificationChannel.IN_APP,
      title: input.title,
      message: input.message,
      status: NotificationStatus.SENT,
      sentAt: now,
      metadata: payload as Prisma.InputJsonValue,
    },
  });
}

export async function listStudentNotifications(
  userId: string,
  query: {
    isRead?: boolean;
    type?: string;
    page: number;
    limit: number;
  }
) {
  const where: Prisma.NotificationWhereInput = {
    userId,
    channel: NotificationChannel.IN_APP,
  };

  if (query.isRead === true) {
    where.readAt = { not: null };
  } else if (query.isRead === false) {
    where.readAt = null;
  }

  const now = new Date();
  const unreadCount = await prisma.notification.count({
    where: {
      userId,
      channel: NotificationChannel.IN_APP,
      readAt: null,
    },
  });

  if (query.type) {
    const allMatchingReadFilter = await prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });

    const filtered = allMatchingReadFilter
      .map((row) => formatStudentNotification(row, now))
      .filter((item) => item.type === query.type);

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const offset = (query.page - 1) * query.limit;
    const items = filtered.slice(offset, offset + query.limit);

    return {
      items,
      unreadCount,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
      },
    };
  }

  const [total, rows] = await Promise.all([
    prisma.notification.count({ where }),
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items: rows.map((row) => formatStudentNotification(row, now)),
    unreadCount,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasNextPage: query.page < totalPages,
    },
  };
}

export async function getUnreadNotificationCount(userId: string): Promise<{ unreadCount: number }> {
  const unreadCount = await prisma.notification.count({
    where: {
      userId,
      channel: NotificationChannel.IN_APP,
      readAt: null,
    },
  });

  return { unreadCount };
}

export async function markNotificationAsRead(userId: string, notificationId: string) {
  const existing = await prisma.notification.findUnique({
    where: { id: notificationId },
  });

  if (!existing || existing.channel !== NotificationChannel.IN_APP) {
    throw new AppError("Notification not found", 404, "NOTIFICATION_NOT_FOUND");
  }

  if (existing.userId !== userId) {
    throw new AppError("You do not have permission to update this notification", 403, "FORBIDDEN");
  }

  if (existing.readAt !== null) {
    return formatStudentNotification(existing);
  }

  const updated = await prisma.notification.update({
    where: { id: notificationId },
    data: {
      readAt: new Date(),
    },
  });

  return formatStudentNotification(updated);
}

export async function markAllNotificationsAsRead(userId: string) {
  const now = new Date();
  const result = await prisma.notification.updateMany({
    where: {
      userId,
      channel: NotificationChannel.IN_APP,
      readAt: null,
    },
    data: {
      readAt: now,
    },
  });

  return {
    updatedCount: result.count,
    readAt: now.toISOString(),
  };
}
