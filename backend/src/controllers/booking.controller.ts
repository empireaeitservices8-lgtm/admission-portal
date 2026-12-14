import type { BookingStatus, SeatHoldStatus } from "@prisma/client";
import type { Request, Response } from "express";
import * as bookingService from "../services/booking.service";
import { sendCreated, sendPaginated, sendSuccess } from "../utils/apiResponse";

export async function listSeatBookings(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const search = req.query.search as string | undefined;
  const status = req.query.status as BookingStatus | undefined;

  const { summary, items, total } = await bookingService.listSeatBookings(req.user!, {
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
    "Seat bookings fetched"
  );
}

export async function listSeatHolds(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const search = req.query.search as string | undefined;
  const status = req.query.status as SeatHoldStatus | undefined;

  const { items, total } = await bookingService.listSeatHolds(req.user!, {
    search,
    status,
    page,
    limit,
  });

  sendPaginated(res, items, { page, limit, total }, "Seat holds fetched");
}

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
