import type { BookingStatus, QuotaType } from "@prisma/client";
import type { Request, Response } from "express";
import * as studentBookingService from "../services/studentBooking.service.js";
import { sendCreated, sendSuccess } from "../utils/apiResponse.js";
import { AppError } from "../utils/appError.js";

function requireUserId(req: Request): string {
  if (!req.user) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }
  return req.user.id;
}

export async function blockSeatController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const body = req.body as {
    seatQuotaId?: string;
    collegeId?: string;
    courseId?: string;
    categoryId?: string;
    quotaType?: QuotaType;
    academicYear?: string;
    idempotencyKey?: string;
  };

  const result = await studentBookingService.blockStudentSeat(userId, body);
  if (result.idempotentReplay) {
    return sendSuccess(res, result, "Existing temporary seat reservation returned");
  }
  return sendCreated(res, result, "Seat temporarily blocked for 15 minutes");
}

export async function getActiveReservationsController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const result = await studentBookingService.getActiveReservations(userId);
  return sendSuccess(res, result, "Active reservations fetched successfully");
}

export async function listMyBookingsController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const raw = req.query as unknown as Record<string, unknown>;
  const result = await studentBookingService.listMyBookings(userId, {
    tab: raw.tab as "active" | "past" | undefined,
    status: raw.status as BookingStatus | undefined,
    page: Number(raw.page) || 1,
    limit: Number(raw.limit) || 10,
  });
  return sendSuccess(res, result, "Student bookings fetched successfully");
}

export async function getBookingDetailsController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const bookingId = String(req.params.bookingId);
  const result = await studentBookingService.getStudentBookingDetails(userId, bookingId);
  return sendSuccess(res, result, "Booking details fetched successfully");
}

export async function releaseSeatController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const bookingId = String(req.params.bookingId);
  const result = await studentBookingService.releaseStudentSeatBooking(userId, bookingId);
  return sendSuccess(res, result, "Seat released successfully");
}

export async function getBookingConfirmationController(req: Request, res: Response) {
  const userId = requireUserId(req);
  const bookingId = String(req.params.bookingId);
  const result = await studentBookingService.getStudentBookingConfirmation(userId, bookingId);
  return sendSuccess(res, result, "Booking confirmation fetched successfully");
}
