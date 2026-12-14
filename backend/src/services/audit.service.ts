import { EventEmitter } from "node:events";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/database";

export const auditEventBus = new EventEmitter();
auditEventBus.setMaxListeners(100);

/** Notify connected live audit-log streams that a mutating request completed. */
export function notifyAuditMutation(): void {
  auditEventBus.emit("mutation");
}

const auditSelect = {
  id: true,
  actorUserId: true,
  action: true,
  entityType: true,
  entityId: true,
  ipAddress: true,
  userAgent: true,
  metadata: true,
  createdAt: true,
  actor: {
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
    },
  },
} satisfies Prisma.AuditLogSelect;

export type AuditLogItem = Prisma.AuditLogGetPayload<{ select: typeof auditSelect }>;

export async function listAuditLogs(query: {
  search?: string;
  entityType?: string;
  action?: string;
  page: number;
  limit: number;
}) {
  const where: Prisma.AuditLogWhereInput = {
    ...(query.entityType ? { entityType: query.entityType } : {}),
    ...(query.action ? { action: query.action } : {}),
    ...(query.search
      ? {
          OR: [
            { action: { contains: query.search } },
            { entityType: { contains: query.search } },
            { entityId: { contains: query.search } },
            { actor: { is: { fullName: { contains: query.search } } } },
            { actor: { is: { email: { contains: query.search } } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      select: auditSelect,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
    prisma.auditLog.count({ where }),
  ]);

  return { items, total };
}

export async function getRecentAuditLogs(limit = 20): Promise<AuditLogItem[]> {
  return prisma.auditLog.findMany({
    select: auditSelect,
    take: limit,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

