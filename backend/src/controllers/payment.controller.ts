import type { PaymentStatus } from "@prisma/client";
import type { Request, Response } from "express";
import * as paymentService from "../services/payment.service";
import { sendSuccess } from "../utils/apiResponse";

export async function listPayments(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const search =
    typeof req.query.search === "string" && req.query.search.trim()
      ? req.query.search.trim()
      : undefined;
  const status =
    typeof req.query.status === "string" && req.query.status.trim()
      ? (req.query.status.trim() as PaymentStatus)
      : undefined;

  const { summary, items, total } = await paymentService.listPayments(req.user!, {
    search,
    status,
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
    "Payments fetched"
  );
}
