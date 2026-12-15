import crypto from "node:crypto";
import { BookingStatus, PaymentStatus, Prisma, SeatHoldStatus, UserRole } from "@prisma/client";
import { prisma } from "../config/database";
import type { AuthenticatedUser } from "../types/auth.types";
import { AppError } from "../utils/appError";

const SEAT_HOLD_DURATION_MINUTES = 15;
const CONVENIENCE_FEE_INR = 20;

function generateBookingCode(): string {
  const year = new Date().getFullYear();
  const suffix = String(crypto.randomInt(100000, 1000000));
  return `SBK${year}${suffix}`;
}

function buildBookingScopeWhere(actor: AuthenticatedUser): Prisma.SeatBookingWhereInput {
  if (actor.role === UserRole.SUPER_ADMIN) {
    return {};
  }
  if (actor.role === UserRole.COLLEGE_ADMIN) {
    return {
      seatQuota: { course: { collegeId: { in: actor.collegeIds } } },
    };
  }
  if (
    actor.role === UserRole.CONSULTANCY_ADMIN ||
    actor.role === UserRole.CONSULTANCY_STAFF
  ) {
    if (!actor.consultancyId) {
      throw new AppError("No consultancy associated with this account", 403, "FORBIDDEN");
    }
    return { consultancyId: actor.consultancyId };
  }
  if (actor.role === UserRole.STUDENT && actor.studentId) {
    return { studentId: actor.studentId };
  }
  throw new AppError("Insufficient permissions to view bookings", 403, "FORBIDDEN");
}

function buildHoldScopeWhere(actor: AuthenticatedUser): Prisma.SeatHoldWhereInput {
  if (actor.role === UserRole.SUPER_ADMIN) {
    return {};
  }
  if (actor.role === UserRole.COLLEGE_ADMIN) {
    return {
      seatQuota: { course: { collegeId: { in: actor.collegeIds } } },
    };
  }
  if (
    actor.role === UserRole.CONSULTANCY_ADMIN ||
    actor.role === UserRole.CONSULTANCY_STAFF
  ) {
    if (!actor.consultancyId) {
      throw new AppError("No consultancy associated with this account", 403, "FORBIDDEN");
    }
    return { consultancyId: actor.consultancyId };
  }
  if (actor.role === UserRole.STUDENT && actor.studentId) {
    return { studentId: actor.studentId };
  }
  throw new AppError("Insufficient permissions to view seat holds", 403, "FORBIDDEN");
}

export async function listSeatBookings(
  actor: AuthenticatedUser,
  query: {
    search?: string;
    status?: BookingStatus;
    page: number;
    limit: number;
  }
) {
  const scopeWhere = buildBookingScopeWhere(actor);
  const where: Prisma.SeatBookingWhereInput = {
    ...scopeWhere,
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { bookingCode: { contains: query.search } },
            { student: { user: { fullName: { contains: query.search } } } },
            { student: { user: { email: { contains: query.search } } } },
            { seatQuota: { course: { name: { contains: query.search } } } },
            {
              seatQuota: {
                course: { college: { name: { contains: query.search } } },
              },
            },
          ],
        }
      : {}),
  };

  const [
    items,
    total,
    totalAll,
    confirmedCount,
    pendingPaymentCount,
    cancelledCount,
    activeHoldsCount,
  ] = await Promise.all([
    prisma.seatBooking.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ createdAt: "desc" }],
      include: {
        student: {
          include: {
            user: { select: { id: true, fullName: true, email: true, phone: true } },
          },
        },
        consultancy: {
          select: { id: true, name: true, code: true },
        },
        seatQuota: {
          select: {
            id: true,
            academicYear: true,
            quotaType: true,
            bookingFee: true,
            course: {
              select: {
                id: true,
                name: true,
                code: true,
                bookingFee: true,
                college: { select: { id: true, name: true, code: true } },
              },
            },
          },
        },
        payments: {
          orderBy: [{ createdAt: "desc" }],
          take: 1,
          select: { amount: true, status: true, razorpayOrderId: true, paidAt: true },
        },
      },
    }),
    prisma.seatBooking.count({ where }),
    prisma.seatBooking.count({ where: scopeWhere }),
    prisma.seatBooking.count({
      where: { ...scopeWhere, status: BookingStatus.CONFIRMED },
    }),
    prisma.seatBooking.count({
      where: { ...scopeWhere, status: BookingStatus.PENDING_PAYMENT },
    }),
    prisma.seatBooking.count({
      where: {
        ...scopeWhere,
        status: { in: [BookingStatus.CANCELLED, BookingStatus.REFUNDED] },
      },
    }),
    prisma.seatHold.count({
      where: {
        ...buildHoldScopeWhere(actor),
        status: SeatHoldStatus.ACTIVE,
      },
    }),
  ]);

  return {
    summary: {
      totalBookings: totalAll,
      confirmedCount,
      pendingPaymentCount,
      cancelledCount,
      activeHoldsCount,
    },
    items: items.map((b) => ({
      id: b.id,
      bookingCode: b.bookingCode,
      status: b.status,
      bookedAt: b.bookedAt.toISOString(),
      confirmedAt: b.confirmedAt?.toISOString() ?? null,
      cancelledAt: b.cancelledAt?.toISOString() ?? null,
      student: {
        id: b.student.id,
        fullName: b.student.user.fullName,
        email: b.student.user.email,
        phone: b.student.user.phone,
      },
      consultancy: b.consultancy,
      college: b.seatQuota.course.college,
      course: {
        id: b.seatQuota.course.id,
        name: b.seatQuota.course.name,
        code: b.seatQuota.course.code,
      },
      academicYear: b.seatQuota.academicYear,
      quotaType: b.seatQuota.quotaType,
      amount: Number(
        b.payments[0]?.amount ?? b.seatQuota.bookingFee ?? b.seatQuota.course.bookingFee
      ),
      paymentStatus: b.payments[0]?.status ?? null,
    })),
    total,
  };
}

export async function listSeatHolds(
  actor: AuthenticatedUser,
  query: {
    search?: string;
    status?: SeatHoldStatus;
    page: number;
    limit: number;
  }
) {
  const scopeWhere = buildHoldScopeWhere(actor);
  const where: Prisma.SeatHoldWhereInput = {
    ...scopeWhere,
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { student: { user: { fullName: { contains: query.search } } } },
            { student: { user: { email: { contains: query.search } } } },
            { seatQuota: { course: { name: { contains: query.search } } } },
            {
              seatQuota: {
                course: { college: { name: { contains: query.search } } },
              },
            },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.seatHold.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ createdAt: "desc" }],
      include: {
        student: {
          include: {
            user: { select: { id: true, fullName: true, email: true, phone: true } },
          },
        },
        consultancy: {
          select: { id: true, name: true, code: true },
        },
        seatQuota: {
          select: {
            id: true,
            academicYear: true,
            quotaType: true,
            bookingFee: true,
            course: {
              select: {
                id: true,
                name: true,
                code: true,
                bookingFee: true,
                college: { select: { id: true, name: true, code: true } },
              },
            },
          },
        },
      },
    }),
    prisma.seatHold.count({ where }),
  ]);

  return {
    items: items.map((h) => ({
      id: h.id,
      status: h.status,
      expiresAt: h.expiresAt.toISOString(),
      createdAt: h.createdAt.toISOString(),
      student: {
        id: h.student.id,
        fullName: h.student.user.fullName,
        email: h.student.user.email,
        phone: h.student.user.phone,
      },
      consultancy: h.consultancy,
      college: h.seatQuota.course.college,
      course: {
        id: h.seatQuota.course.id,
        name: h.seatQuota.course.name,
        code: h.seatQuota.course.code,
        bookingFee: Number(
          h.seatQuota.bookingFee ?? h.seatQuota.course.bookingFee
        ),
      },
      academicYear: h.seatQuota.academicYear,
      quotaType: h.seatQuota.quotaType,
    })),
    total,
  };
}

function formatStudentBookingResponse(booking: {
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

const studentBookingInclude = {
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
      include: studentBookingInclude,
    });
    if (existing) {
      if (existing.studentId !== studentId) {
        throw new AppError("Idempotency key belongs to another user", 409, "IDEMPOTENCY_CONFLICT");
      }
      return formatStudentBookingResponse(existing);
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
    const expiredHolds = await tx.seatHold.findMany({
      where: {
        seatQuotaId: quota.id,
        status: SeatHoldStatus.ACTIVE,
        expiresAt: { lte: now },
      },
      include: {
        booking: {
          select: {
            id: true,
            status: true,
            payments: {
              where: { status: PaymentStatus.CAPTURED },
              select: { id: true },
            },
          },
        },
      },
    });

    for (const expiredHold of expiredHolds) {
      if (
        expiredHold.booking &&
        (expiredHold.booking.status === BookingStatus.CONFIRMED ||
          expiredHold.booking.payments.length > 0)
      ) {
        continue;
      }

      const holdTransition = await tx.seatHold.updateMany({
        where: {
          id: expiredHold.id,
          status: SeatHoldStatus.ACTIVE,
          expiresAt: { lte: now },
        },
        data: { status: SeatHoldStatus.EXPIRED },
      });

      if (holdTransition.count !== 1) {
        continue;
      }

      if (expiredHold.booking) {
        await tx.seatBooking.updateMany({
          where: {
            id: expiredHold.booking.id,
            status: BookingStatus.PENDING_PAYMENT,
          },
          data: {
            status: BookingStatus.CANCELLED,
            cancelledAt: now,
          },
        });
      }

      await tx.seatQuota.updateMany({
        where: {
          id: quota.id,
          heldSeats: { gte: 1 },
        },
        data: {
          availableSeats: { increment: 1 },
          heldSeats: { decrement: 1 },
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
      include: studentBookingInclude,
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

  return formatStudentBookingResponse(created);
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
      include: studentBookingInclude,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    items: bookings.map(formatStudentBookingResponse),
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
      include: {
        seatHold: true,
        payments: {
          where: { status: PaymentStatus.CAPTURED },
          select: { id: true },
        },
      },
    });

    if (!booking) {
      throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
    }

    const hasCapturedPayment = booking.payments.length > 0;
    if (booking.status !== BookingStatus.PENDING_PAYMENT || hasCapturedPayment) {
      throw new AppError(
        "Only pending bookings can be cancelled",
        400,
        "CANNOT_CANCEL_BOOKING"
      );
    }

    const now = new Date();
    let seatRestored = false;

    if (booking.seatHold) {
      if (booking.seatHold.status !== SeatHoldStatus.ACTIVE) {
        throw new AppError(
          "Only pending bookings can be cancelled",
          400,
          "CANNOT_CANCEL_BOOKING"
        );
      }

      const holdUpdate = await tx.seatHold.updateMany({
        where: {
          id: booking.seatHold.id,
          status: SeatHoldStatus.ACTIVE,
        },
        data: { status: SeatHoldStatus.RELEASED },
      });

      if (holdUpdate.count !== 1) {
        throw new AppError(
          "Only pending bookings can be cancelled",
          400,
          "CANNOT_CANCEL_BOOKING"
        );
      }
      seatRestored = true;
    }

    const bookingUpdate = await tx.seatBooking.updateMany({
      where: {
        id: booking.id,
        status: BookingStatus.PENDING_PAYMENT,
      },
      data: {
        status: BookingStatus.CANCELLED,
        cancelledAt: now,
      },
    });

    if (bookingUpdate.count !== 1) {
      throw new AppError(
        "Only pending bookings can be cancelled",
        400,
        "CANNOT_CANCEL_BOOKING"
      );
    }

    if (seatRestored) {
      await tx.seatQuota.updateMany({
        where: {
          id: booking.seatQuotaId,
          heldSeats: { gte: 1 },
        },
        data: {
          availableSeats: { increment: 1 },
          heldSeats: { decrement: 1 },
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

    return tx.seatBooking.findUniqueOrThrow({
      where: { id: booking.id },
      include: studentBookingInclude,
    });
  });

  return formatStudentBookingResponse(cancelled);
}
