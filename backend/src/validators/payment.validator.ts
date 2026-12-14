import { PaymentStatus } from "@prisma/client";
import { z } from "zod";

export const listPaymentsQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(150).optional(),
    status: z.nativeEnum(PaymentStatus).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});
