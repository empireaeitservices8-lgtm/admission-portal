import { BookingStatus, PaymentStatus, Prisma, SeatHoldStatus } from "@prisma/client";
import { prisma } from "../config/database";
import type { AuthenticatedUser } from "../types/auth.types";
import { AppError } from "../utils/appError";
import {
  buildTextSearchTokens,
  matchesNormalizedText,
  normalizeText,
} from "../utils/normalization.util";

export async function getSuperAdminReport(query: {
  search?: string;
  isActive?: boolean;
  page: number;
  limit: number;
}) {
  const tokens = buildTextSearchTokens(query.search);
  const collegeWhere: Prisma.CollegeWhereInput = {
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(tokens.length > 0
      ? {
          OR: tokens.flatMap((token) => [
            { name: { contains: token } },
            { code: { contains: token } },
            { city: { contains: token } },
            { district: { contains: token } },
            { state: { contains: token } },
          ]),
        }
      : {}),
  };

  const hasNormalizedSearch = Boolean(query.search && normalizeText(query.search).length > 0);
  const collegeSelect = {
    id: true,
    name: true,
    code: true,
    city: true,
    district: true,
    state: true,
    isActive: true,
    _count: {
      select: {
        courses: true,
        applications: true,
      },
    },
    courses: {
      select: {
        intakeCapacity: true,
        seatQuotas: {
          select: {
            totalSeats: true,
            availableSeats: true,
            heldSeats: true,
            bookedSeats: true,
          },
        },
      },
    },
  };

  const [
    totalColleges,
    activeColleges,
    totalConsultancies,
    activeConsultancies,
    totalCourses,
    totalApplications,
    confirmedBookings,
    seatAgg,
    paymentAgg,
    rawFilteredTotal,
    rawPageColleges,
  ] = await Promise.all([
    prisma.college.count(),
    prisma.college.count({ where: { isActive: true } }),
    prisma.consultancy.count(),
    prisma.consultancy.count({ where: { isActive: true } }),
    prisma.course.count(),
    prisma.admissionApplication.count(),
    prisma.seatBooking.count({ where: { status: BookingStatus.CONFIRMED } }),
    prisma.seatQuota.aggregate({
      _sum: {
        totalSeats: true,
        availableSeats: true,
        heldSeats: true,
        bookedSeats: true,
      },
    }),
    prisma.payment.aggregate({
      where: {
        status: { in: [PaymentStatus.CAPTURED, PaymentStatus.AUTHORIZED] },
      },
      _sum: { amount: true },
    }),
    hasNormalizedSearch ? Promise.resolve(0) : prisma.college.count({ where: collegeWhere }),
    hasNormalizedSearch
      ? prisma.college.findMany({
          where: collegeWhere,
          orderBy: [{ name: "asc" }],
          select: collegeSelect,
        })
      : prisma.college.findMany({
          where: collegeWhere,
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          orderBy: [{ name: "asc" }],
          select: collegeSelect,
        }),
  ]);

  const matchedColleges = hasNormalizedSearch
    ? rawPageColleges.filter((c) =>
        matchesNormalizedText([c.name, c.code, c.city, c.district, c.state], query.search)
      )
    : rawPageColleges;
  const filteredTotal = hasNormalizedSearch ? matchedColleges.length : rawFilteredTotal;
  const pageColleges = hasNormalizedSearch
    ? matchedColleges.slice((query.page - 1) * query.limit, query.page * query.limit)
    : matchedColleges;

  const totalSeats = seatAgg._sum.totalSeats ?? 0;
  const availableSeats = seatAgg._sum.availableSeats ?? 0;
  const heldSeats = seatAgg._sum.heldSeats ?? 0;
  const bookedSeats = seatAgg._sum.bookedSeats ?? 0;
  const utilizationRate =
    totalSeats > 0 ? Math.round((bookedSeats / totalSeats) * 1000) / 10 : 0;

  const colleges = pageColleges.map((col) => {
    let colTotalSeats = 0;
    let colAvailableSeats = 0;
    let colHeldSeats = 0;
    let colBookedSeats = 0;
    let hasQuotas = false;

    for (const course of col.courses) {
      if (course.seatQuotas.length > 0) {
        hasQuotas = true;
        for (const q of course.seatQuotas) {
          colTotalSeats += q.totalSeats;
          colAvailableSeats += q.availableSeats;
          colHeldSeats += q.heldSeats;
          colBookedSeats += q.bookedSeats;
        }
      }
    }

    if (!hasQuotas) {
      colTotalSeats = col.courses.reduce((sum, c) => sum + c.intakeCapacity, 0);
      colAvailableSeats = colTotalSeats;
    }

    const fillRate =
      colTotalSeats > 0 ? Math.round((colBookedSeats / colTotalSeats) * 1000) / 10 : 0;

    return {
      id: col.id,
      name: col.name,
      code: col.code,
      city: col.city,
      state: col.state,
      isActive: col.isActive,
      coursesCount: col._count.courses,
      applicationsCount: col._count.applications,
      totalSeats: colTotalSeats,
      availableSeats: colAvailableSeats,
      heldSeats: colHeldSeats,
      bookedSeats: colBookedSeats,
      fillRate,
    };
  });

  return {
    summary: {
      totalColleges,
      activeColleges,
      pendingColleges: totalColleges - activeColleges,
      totalConsultancies,
      activeConsultancies,
      totalCourses,
      totalApplications,
      confirmedBookings,
      totalRevenue: Number(paymentAgg._sum.amount ?? 0),
      totalSeats,
      availableSeats,
      heldSeats,
      bookedSeats,
      utilizationRate,
    },
    colleges,
    pagination: {
      page: query.page,
      limit: query.limit,
      total: filteredTotal,
      totalPages: Math.max(1, Math.ceil(filteredTotal / query.limit)),
    },
  };
}

export async function getCollegeAdminReport(
  actor: AuthenticatedUser,
  query: { page: number; limit: number }
) {
  if (actor.collegeIds.length === 0) {
    return {
      college: null,
      summary: {
        totalRevenue: 0,
        transactionsCount: 0,
        applicationsCount: 0,
        confirmedBookingsCount: 0,
        totalSeats: 0,
        availableSeats: 0,
        heldSeats: 0,
        bookedSeats: 0,
        seatFillRate: 0,
        bookingConversionRate: 0,
      },
      courses: [],
      payments: [],
      pagination: {
        page: query.page,
        limit: query.limit,
        total: 0,
        totalPages: 1,
      },
    };
  }

  const paymentWhere: Prisma.PaymentWhereInput = {
    booking: {
      seatQuota: {
        course: {
          collegeId: { in: actor.collegeIds },
        },
      },
    },
  };

  const [
    college,
    courses,
    applicationsCount,
    confirmedBookingsCount,
    revenueAgg,
    paymentsTotal,
    payments,
  ] = await Promise.all([
    prisma.college.findFirst({
      where: { id: { in: actor.collegeIds } },
      select: { id: true, name: true, code: true },
    }),
    prisma.course.findMany({
      where: { collegeId: { in: actor.collegeIds } },
      orderBy: [{ name: "asc" }],
      select: {
        id: true,
        name: true,
        code: true,
        degreeType: true,
        intakeCapacity: true,
        tuitionFee: true,
        bookingFee: true,
        isActive: true,
        seatQuotas: {
          select: {
            totalSeats: true,
            availableSeats: true,
            heldSeats: true,
            bookedSeats: true,
          },
        },
        _count: {
          select: { applications: true },
        },
      },
    }),
    prisma.admissionApplication.count({
      where: { collegeId: { in: actor.collegeIds } },
    }),
    prisma.seatBooking.count({
      where: {
        status: BookingStatus.CONFIRMED,
        seatQuota: { course: { collegeId: { in: actor.collegeIds } } },
      },
    }),
    prisma.payment.aggregate({
      where: {
        ...paymentWhere,
        status: { in: [PaymentStatus.CAPTURED, PaymentStatus.AUTHORIZED] },
      },
      _sum: { amount: true },
    }),
    prisma.payment.count({ where: paymentWhere }),
    prisma.payment.findMany({
      where: paymentWhere,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ createdAt: "desc" }],
      include: {
        student: {
          include: {
            user: { select: { fullName: true, email: true } },
          },
        },
        booking: {
          select: {
            bookingCode: true,
            seatQuota: {
              select: {
                academicYear: true,
                quotaType: true,
                course: { select: { name: true, code: true } },
              },
            },
          },
        },
      },
    }),
  ]);

  let totalSeats = 0;
  let availableSeats = 0;
  let heldSeats = 0;
  let bookedSeats = 0;

  const courseBreakdown = courses.map((c) => {
    const qTotal = c.seatQuotas.reduce((s, q) => s + q.totalSeats, 0);
    const qAvail = c.seatQuotas.reduce((s, q) => s + q.availableSeats, 0);
    const qHeld = c.seatQuotas.reduce((s, q) => s + q.heldSeats, 0);
    const qBooked = c.seatQuotas.reduce((s, q) => s + q.bookedSeats, 0);

    totalSeats += qTotal;
    availableSeats += qAvail;
    heldSeats += qHeld;
    bookedSeats += qBooked;

    return {
      id: c.id,
      name: c.name,
      code: c.code,
      degreeType: c.degreeType,
      intakeCapacity: c.intakeCapacity,
      tuitionFee: Number(c.tuitionFee),
      bookingFee: Number(c.bookingFee),
      isActive: c.isActive,
      totalSeats: qTotal,
      availableSeats: qAvail,
      heldSeats: qHeld,
      bookedSeats: qBooked,
      applicationsCount: c._count.applications,
      fillRate: qTotal > 0 ? Math.round((qBooked / qTotal) * 1000) / 10 : 0,
    };
  });

  const seatFillRate =
    totalSeats > 0 ? Math.round((bookedSeats / totalSeats) * 1000) / 10 : 0;
  const bookingConversionRate =
    applicationsCount > 0
      ? Math.round((confirmedBookingsCount / applicationsCount) * 1000) / 10
      : 0;

  return {
    college,
    summary: {
      totalRevenue: Number(revenueAgg._sum.amount ?? 0),
      transactionsCount: paymentsTotal,
      applicationsCount,
      confirmedBookingsCount,
      totalSeats,
      availableSeats,
      heldSeats,
      bookedSeats,
      seatFillRate,
      bookingConversionRate,
    },
    courses: courseBreakdown,
    payments: payments.map((p) => ({
      id: p.id,
      bookingCode: p.booking.bookingCode,
      courseName: p.booking.seatQuota.course.name,
      studentName: p.student.user.fullName,
      studentEmail: p.student.user.email,
      amount: Number(p.amount),
      currency: p.currency,
      razorpayOrderId: p.razorpayOrderId ?? "-",
      status: p.status,
      paidAt: (p.paidAt ?? p.createdAt).toISOString(),
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: paymentsTotal,
      totalPages: Math.max(1, Math.ceil(paymentsTotal / query.limit)),
    },
  };
}

export async function getConsultancyReport(actor: AuthenticatedUser) {
  if (!actor.consultancyId) {
    throw new AppError("No consultancy associated with this account", 403, "FORBIDDEN");
  }

  const consultancyId = actor.consultancyId;

  const [
    consultancy,
    staffRows,
    applicationsCount,
    confirmedBookingsCount,
    totalBookingsCount,
    activeHoldsCount,
    recentApplications,
  ] = await Promise.all([
    prisma.consultancy.findUnique({
      where: { id: consultancyId },
      select: { id: true, name: true, code: true },
    }),
    prisma.consultancyStaff.findMany({
      where: { consultancyId },
      select: {
        userId: true,
        isActive: true,
        user: { select: { isActive: true } },
      },
    }),
    prisma.admissionApplication.count({ where: { consultancyId } }),
    prisma.seatBooking.count({
      where: { consultancyId, status: BookingStatus.CONFIRMED },
    }),
    prisma.seatBooking.count({ where: { consultancyId } }),
    prisma.seatHold.count({
      where: { consultancyId, status: SeatHoldStatus.ACTIVE },
    }),
    prisma.admissionApplication.findMany({
      where: { consultancyId },
      take: 10,
      orderBy: [{ createdAt: "desc" }],
      select: {
        id: true,
        applicationNumber: true,
        status: true,
        createdAt: true,
        student: {
          select: {
            user: { select: { fullName: true, email: true } },
          },
        },
        college: { select: { name: true } },
        course: { select: { name: true } },
      },
    }),
  ]);

  const staffUserIds = staffRows.map((s) => s.userId);
  const activeStaffCount = staffRows.filter((s) => s.isActive && s.user.isActive).length;

  const activities = await prisma.auditLog.findMany({
    where: {
      OR: [
        ...(staffUserIds.length > 0 ? [{ actorUserId: { in: staffUserIds } }] : []),
        { entityType: "Consultancy", entityId: consultancyId },
      ],
    },
    take: 25,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      action: true,
      entityType: true,
      entityId: true,
      createdAt: true,
      actor: {
        select: { fullName: true, email: true, role: true },
      },
    },
  });

  const conversionRate =
    applicationsCount > 0
      ? Math.round((confirmedBookingsCount / applicationsCount) * 1000) / 10
      : 0;

  return {
    consultancy,
    summary: {
      submittedApplications: applicationsCount,
      confirmedBookings: confirmedBookingsCount,
      totalBookings: totalBookingsCount,
      activeHolds: activeHoldsCount,
      activeStaffCounselors: activeStaffCount,
      conversionRate,
    },
    activities: activities.map((a) => ({
      id: a.id,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId ?? "-",
      actorName: a.actor?.fullName ?? "System",
      actorRole: a.actor?.role ?? "SYSTEM",
      createdAt: a.createdAt.toISOString(),
    })),
    recentApplications: recentApplications.map((app) => ({
      id: app.id,
      applicationNumber: app.applicationNumber,
      studentName: app.student.user.fullName,
      collegeName: app.college.name,
      courseName: app.course.name,
      status: app.status,
      createdAt: app.createdAt.toISOString(),
    })),
  };
}

