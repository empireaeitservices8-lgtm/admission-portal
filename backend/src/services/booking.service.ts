import { BookingStatus, Prisma, SeatHoldStatus, UserRole } from "@prisma/client";
import { prisma } from "../config/database";
import type { AuthenticatedUser } from "../types/auth.types";
import { AppError } from "../utils/appError";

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
      amount: Number(b.payments[0]?.amount ?? b.seatQuota.course.bookingFee),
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
        bookingFee: Number(h.seatQuota.course.bookingFee),
      },
      academicYear: h.seatQuota.academicYear,
      quotaType: h.seatQuota.quotaType,
    })),
    total,
  };
}

