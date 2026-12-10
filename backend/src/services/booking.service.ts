import crypto from "node:crypto";
import { BookingStatus, SeatHoldStatus } from "@prisma/client";
import { prisma } from "../config/database";
import { AppError } from "../utils/appError";

const SEAT_HOLD_DURATION_MINUTES = 15;
const CONVENIENCE_FEE_INR = 20;

function generateBookingCode(): string {
  const year = new Date().getFullYear();
  const suffix = String(crypto.randomInt(100000, 1000000));
  return `SBK${year}${suffix}`;
}

function formatBookingResponse(booking: {
  id: string;
  bookingCode: string;
  status: BookingStatus;
  bookedAt: Date;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  seatHold: {
    id: string;
    status: SeatHoldStatus;
    expiresAt: Date;
  } | null;
  seatQuota: {
    id: string;
    academicYear: string;
    quotaType: string;
    course: {
      id: string;
      name: string;
      code: string;
      degreeType: string;
      durationYears: number;
      bookingFee: unknown;
      tuitionFee: unknown;
      college: {
        id: string;
        name: string;
        code: string;
        city: string;
        state: string;
      };
    };
  };
  payments?: Array<{
    id: string;
    amount: unknown;
    currency: string;
    status: string;
    paidAt: Date | null;
  }>;
}) {
  const bookingFee = Number(booking.seatQuota.course.bookingFee ?? 0);
  const convenienceFee = bookingFee > 0 ? CONVENIENCE_FEE_INR : 0;
  const totalAmount = bookingFee + convenienceFee;
  const expiresAt = booking.seatHold?.expiresAt ?? null;
  const remainingSeconds =
    expiresAt && booking.seatHold?.status === SeatHoldStatus.ACTIVE
      ? Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000))
      : 0;

  return {
    id: booking.id,
    bookingCode: booking.bookingCode,
    status: booking.status,
    seats: 1,
    bookedAt: booking.bookedAt,
    confirmedAt: booking.confirmedAt,
    cancelledAt: booking.cancelledAt,
    hold: booking.seatHold
      ? {
          id: booking.seatHold.id,
          status: booking.seatHold.status,
          expiresAt: booking.seatHold.expiresAt,
          remainingSeconds,
        }
      : null,
    fees: {
      bookingAmount: bookingFee,
      convenienceFee,
      totalAmount,
      currency: "INR",
    },
    quota: {
      id: booking.seatQuota.id,
      academicYear: booking.seatQuota.academicYear,
      quotaType: booking.seatQuota.quotaType,
    },
    course: {
      id: booking.seatQuota.course.id,
      name: booking.seatQuota.course.name,
      code: booking.seatQuota.course.code,
      degreeType: booking.seatQuota.course.degreeType,
      durationYears: booking.seatQuota.course.durationYears,
      tuitionFee: Number(booking.seatQuota.course.tuitionFee ?? 0),
    },
    college: booking.seatQuota.course.college,
    payments: booking.payments?.map((p) => ({
      id: p.id,
      amount: Number(p.amount),
      currency: p.currency,
      status: p.status,
      paidAt: p.paidAt,
    })),
  };
}

const bookingInclude = {
  seatHold: {
    select: {
      id: true,
      status: true,
      expiresAt: true,
    },
  },
  seatQuota: {
    select: {
      id: true,
      academicYear: true,
      quotaType: true,
      course: {
        select: {
          id: true,
          name: true,
          code: true,
          degreeType: true,
          durationYears: true,
          bookingFee: true,
          tuitionFee: true,
          college: {
            select: {
              id: true,
              name: true,
              code: true,
              city: true,
              state: true,
            },
          },
        },
      },
    },
  },
  payments: {
    select: {
      id: true,
      amount: true,
      currency: true,
      status: true,
      paidAt: true,
    },
    orderBy: { createdAt: "desc" as const },
  },
};

export async function blockSeatForStudent(
  userId: string,
  studentId: string | null,
  input: { seatQuotaId: string; idempotencyKey?: string }
) {
  if (!studentId) {
    throw new AppError("Student profile is required to block a seat", 403, "STUDENT_PROFILE_REQUIRED");
  }

  const key = input.idempotencyKey ?? crypto.randomUUID();

  if (input.idempotencyKey) {
    const existing = await prisma.seatBooking.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: bookingInclude,
    });
    if (existing) {
      if (existing.studentId !== studentId) {
        throw new AppError("Idempotency key belongs to another user", 409, "IDEMPOTENCY_CONFLICT");
      }
      return formatBookingResponse(existing);
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const quota = await tx.seatQuota.findUnique({
      where: { id: input.seatQuotaId },
      include: {
        course: {
          include: {
            college: true,
          },
        },
      },
    });

    if (!quota) {
      throw new AppError("Seat quota not found", 404, "SEAT_QUOTA_NOT_FOUND");
    }

    if (!quota.course.isActive || !quota.course.college.isActive) {
      throw new AppError("Course or college is currently inactive", 400, "COURSE_OR_COLLEGE_INACTIVE");
    }

    const now = new Date();
    // Reclaim any expired active holds for this quota before checking availability
    const expiredHolds = await tx.seatHold.findMany({
      where: {
        seatQuotaId: quota.id,
        status: SeatHoldStatus.ACTIVE,
        expiresAt: { lt: now },
      },
      select: { id: true },
    });

    if (expiredHolds.length > 0) {
      const expiredIds = expiredHolds.map((h) => h.id);
      await tx.seatHold.updateMany({
        where: { id: { in: expiredIds } },
        data: { status: SeatHoldStatus.EXPIRED },
      });
      await tx.seatBooking.updateMany({
        where: {
          seatHoldId: { in: expiredIds },
          status: BookingStatus.PENDING_PAYMENT,
        },
        data: {
          status: BookingStatus.CANCELLED,
          cancelledAt: now,
        },
      });
      await tx.seatQuota.update({
        where: { id: quota.id },
        data: {
          availableSeats: { increment: expiredHolds.length },
          heldSeats: { decrement: Math.min(quota.heldSeats, expiredHolds.length) },
          version: { increment: 1 },
        },
      });
    }

    const claimed = await tx.seatQuota.updateMany({
      where: {
        id: quota.id,
        availableSeats: { gte: 1 },
      },
      data: {
        availableSeats: { decrement: 1 },
        heldSeats: { increment: 1 },
        version: { increment: 1 },
      },
    });

    if (claimed.count === 0) {
      throw new AppError("No seats available in this category", 409, "NO_SEATS_AVAILABLE");
    }

    const expiresAt = new Date(now.getTime() + SEAT_HOLD_DURATION_MINUTES * 60 * 1000);

    const hold = await tx.seatHold.create({
      data: {
        seatQuotaId: quota.id,
        studentId,
        createdByUserId: userId,
        status: SeatHoldStatus.ACTIVE,
        idempotencyKey: `hold:${key}`,
        expiresAt,
      },
    });

    const booking = await tx.seatBooking.create({
      data: {
        bookingCode: generateBookingCode(),
        seatQuotaId: quota.id,
        seatHoldId: hold.id,
        studentId,
        createdByUserId: userId,
        status: BookingStatus.PENDING_PAYMENT,
        idempotencyKey: key,
      },
      include: bookingInclude,
    });

    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "SEAT_BLOCKED",
        entityType: "SeatBooking",
        entityId: booking.id,
        metadata: {
          seatQuotaId: quota.id,
          bookingCode: booking.bookingCode,
          expiresAt: expiresAt.toISOString(),
        },
      },
    });

    return booking;
  });

  return formatBookingResponse(created);
}

export async function getMyBookings(
  studentId: string | null,
  query: { status?: BookingStatus; page: number; limit: number }
) {
  if (!studentId) {
    throw new AppError("Student profile is required", 403, "STUDENT_PROFILE_REQUIRED");
  }

  const where = {
    studentId,
    ...(query.status ? { status: query.status } : {}),
  };

  const [total, bookings] = await Promise.all([
    prisma.seatBooking.count({ where }),
    prisma.seatBooking.findMany({
      where,
      include: bookingInclude,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    items: bookings.map(formatBookingResponse),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function cancelMyBooking(
  userId: string,
  studentId: string | null,
  bookingId: string
) {
  if (!studentId) {
    throw new AppError("Student profile is required", 403, "STUDENT_PROFILE_REQUIRED");
  }

  const cancelled = await prisma.$transaction(async (tx) => {
    const booking = await tx.seatBooking.findFirst({
      where: { id: bookingId, studentId },
      include: { seatHold: true },
    });

    if (!booking) {
      throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
    }

    if (booking.status !== BookingStatus.PENDING_PAYMENT) {
      throw new AppError(
        "Only pending bookings can be cancelled",
        400,
        "CANNOT_CANCEL_BOOKING"
      );
    }

    const now = new Date();
    const updatedBooking = await tx.seatBooking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.CANCELLED,
        cancelledAt: now,
      },
      include: bookingInclude,
    });

    if (booking.seatHold && booking.seatHold.status === SeatHoldStatus.ACTIVE) {
      await tx.seatHold.update({
        where: { id: booking.seatHold.id },
        data: { status: SeatHoldStatus.RELEASED },
      });

      const quota = await tx.seatQuota.findUnique({
        where: { id: booking.seatQuotaId },
        select: { heldSeats: true },
      });

      await tx.seatQuota.update({
        where: { id: booking.seatQuotaId },
        data: {
          availableSeats: { increment: 1 },
          ...(quota && quota.heldSeats > 0 ? { heldSeats: { decrement: 1 } } : {}),
          version: { increment: 1 },
        },
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "SEAT_BOOKING_CANCELLED",
        entityType: "SeatBooking",
        entityId: booking.id,
      },
    });

    return updatedBooking;
  });

  return formatBookingResponse(cancelled);
}
