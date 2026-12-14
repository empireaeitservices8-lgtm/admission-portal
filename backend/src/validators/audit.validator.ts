import { z } from "zod";

export const listAuditLogsQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(150).optional(),
    entityType: z.string().trim().max(80).optional(),
    action: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

