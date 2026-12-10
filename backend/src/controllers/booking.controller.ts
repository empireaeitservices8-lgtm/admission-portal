import type { Request, Response } from "express";
import * as bookingService from "../services/booking.service";
import { sendCreated, sendSuccess } from "../utils/apiResponse";

export async function blockSeat(req: Request, res: Response): Promise<void> {
  const result = await bookingService.blockSeatForStudent(
    req.user!.id,
    req.user!.studentId,
    req.body
  );
  sendCreated(res, result, "Seat temporarily blocked for 15 minutes");
}

export async function getMyBookings(req: Request, res: Response): Promise<void> {
  const result = await bookingService.getMyBookings(
    req.user!.studentId,
    req.query as never
  );
  sendSuccess(res, result, "Student bookings fetched successfully");
}

export async function cancelMyBooking(req: Request, res: Response): Promise<void> {
  const result = await bookingService.cancelMyBooking(
    req.user!.id,
    req.user!.studentId,
    req.params.id as string
  );
  sendSuccess(res, result, "Seat booking cancelled successfully");
}
