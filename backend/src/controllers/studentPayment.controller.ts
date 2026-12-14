import type { Request, Response } from "express";
import * as studentPaymentService from "../services/studentPayment.service.js";
import type { StudentPaymentVerificationInput } from "../types/student.types.js";
import { sendCreated, sendSuccess } from "../utils/apiResponse.js";
import { AppError } from "../utils/appError.js";

function requireUserId(req: Request): string {
  if (!req.user) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }
  return req.user.id;
}

export async function getPaymentSummaryController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const bookingId = String(req.params.bookingId);
  const result = await studentPaymentService.getStudentPaymentSummary(userId, bookingId);
  return sendSuccess(res, result, "Payment summary fetched successfully");
}

export async function createPaymentOrderController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const bookingId = String(req.params.bookingId);
  const body = req.body as {
    paymentMethod?: "UPI" | "CARD" | "NET_BANKING" | "WALLET";
    idempotencyKey?: string;
  };
  const result = await studentPaymentService.createStudentPaymentOrder(userId, bookingId, body);
  if (result.idempotentReplay) {
    return sendSuccess(res, result, "Existing payment order returned");
  }
  return sendCreated(res, result, "Payment order created successfully");
}

export async function verifyPaymentController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const bookingId = String(req.params.bookingId);
  const body = req.body as StudentPaymentVerificationInput;
  const result = await studentPaymentService.verifyStudentPayment(userId, bookingId, body);
  return sendSuccess(res, result, "Payment verified and booking confirmed");
}

export async function getBookingReceiptController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const bookingId = String(req.params.bookingId);
  const format = typeof req.query.format === "string" ? req.query.format.toLowerCase() : "json";

  if (format === "pdf") {
    const pdf = await studentPaymentService.generateStudentReceiptPdfBuffer(userId, bookingId);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${pdf.filename}"`);
    return res.status(200).send(pdf.buffer);
  }

  const result = await studentPaymentService.getStudentBookingReceipt(userId, bookingId);
  return sendSuccess(res, result, "Booking receipt fetched successfully");
}
