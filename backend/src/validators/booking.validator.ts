import { BookingStatus, SeatHoldStatus } from "@prisma/client";
import { z } from "zod";

export const listBookingsQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(150).optional(),
    status: z.nativeEnum(BookingStatus).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

export const listSeatHoldsQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(150).optional(),
    status: z.nativeEnum(SeatHoldStatus).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

export const blockSeatSchema = z.object({
  body: z.object({
    seatQuotaId: z.string().trim().min(1, "seatQuotaId is required"),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
});

export const listMyBookingsQuerySchema = z.object({
  query: z.object({
    status: z.nativeEnum(BookingStatus).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

export const bookingIdParamSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "Booking ID is required"),
  }),
});
