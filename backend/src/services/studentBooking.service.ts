import { randomInt, randomUUID } from "crypto";
import {
  BookingStatus,
  PaymentStatus,
  QuotaType,
  SeatHoldStatus,
  type ApplicationStatus,
  type Prisma,
} from "@prisma/client";
import { prisma } from "../config/database.js";
import type {
  BookingTimelineEvent,
  StudentBookingSummaryItem,
} from "../types/student.types.js";
import { AppError } from "../utils/appError.js";
import {
  createExpiringSoonReminders,
  expireOverdueReservationsForStudent,
} from "./studentBookingExpiry.service.js";
import {
  computeQuotaFeeBreakdown,
  formatQuotaCategoryName,
  resolveQuotaTypeFilter,
} from "./studentCollege.service.js";
import { getAuthenticatedStudentRecord } from "./studentDashboard.service.js";
import { createStudentNotification } from "./studentNotification.service.js";
import { isOnlinePaymentConfigured } from "./studentPayment.service.js";

const RESERVATION_TTL_MINUTES = 15;
const RESERVATION_TTL_MS = RESERVATION_TTL_MINUTES * 60 * 1000;
const CONVENIENCE_FEE_INR = 20;
const SEATS_PER_BOOKING = 1;

const bookingIncludeClause = {
  seatQuota: {
    include: {
      course: {
        include: {
          college: true,
          department: true,
        },
      },
    },
  },
  seatHold: true,
  payments: {
    orderBy: { createdAt: "desc" as const },
  },
  application: {
    select: { status: true },
  },
} satisfies Prisma.SeatBookingInclude;

type PopulatedBooking = Prisma.SeatBookingGetPayload<{
  include: typeof bookingIncludeClause;
}>;

function generateBookingCode(year: number): string {
  const num = randomInt(100000, 999999);
  return `SBK${year}${num}`;
}

function getLatestPayment(
  payments: Array<{
    id: string;
    amount: Prisma.Decimal;
    currency: string;
    status: PaymentStatus;
    razorpayOrderId: string | null;
    razorpayPaymentId: string | null;
    paidAt: Date | null;
    createdAt: Date;
    metadata: Prisma.JsonValue | null;
  }>
) {
  if (payments.length === 0) {
    return null;
  }
  const captured = payments.find((p) => p.status === PaymentStatus.CAPTURED);
  if (captured) {
    return captured;
  }
  return [...payments].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null;
}

function deriveDisplayStatus(
  bookingStatus: BookingStatus,
  holdStatus: SeatHoldStatus | null
): StudentBookingSummaryItem["displayStatus"] {
  if (bookingStatus === BookingStatus.CONFIRMED) {
    return "CONFIRMED";
  }
  if (bookingStatus === BookingStatus.REFUNDED) {
    return "REFUNDED";
  }
  if (bookingStatus === BookingStatus.PENDING_PAYMENT) {
    return "BLOCKED";
  }
  if (holdStatus === SeatHoldStatus.EXPIRED) {
    return "EXPIRED";
  }
  if (holdStatus === SeatHoldStatus.RELEASED) {
    return "RELEASED";
  }
  return "CANCELLED";
}

async function loadFeeSnapshotMap(
  bookingIds: string[]
): Promise<Map<string, { bookingFee: number; convenienceFee: number; totalAmount: number }>> {
  const map = new Map<string, { bookingFee: number; convenienceFee: number; totalAmount: number }>();
  if (bookingIds.length === 0 || typeof prisma.auditLog?.findMany !== "function") {
    return map;
  }

  const logs = await prisma.auditLog.findMany({
    where: {
      entityType: "SeatBooking",
      entityId: { in: bookingIds },
      action: "STUDENT_SEAT_BLOCKED",
    },
    orderBy: { createdAt: "desc" },
  });

  for (const log of logs) {
    if (!log.entityId || map.has(log.entityId)) {
      continue;
    }
    const meta =
      log.metadata && typeof log.metadata === "object" && !Array.isArray(log.metadata)
        ? (log.metadata as Record<string, unknown>)
        : null;
    if (
      meta &&
      typeof meta.bookingFee === "number" &&
      typeof meta.convenienceFee === "number" &&
      typeof meta.totalAmount === "number"
    ) {
      map.set(log.entityId, {
        bookingFee: meta.bookingFee,
        convenienceFee: meta.convenienceFee,
        totalAmount: meta.totalAmount,
      });
    }
  }

  return map;
}

function formatBookingSummaryItem(
  booking: PopulatedBooking,
  now: Date,
  feeSnapshot?: { bookingFee: number; convenienceFee: number; totalAmount: number }
): StudentBookingSummaryItem {
  const hold = booking.seatHold;
  const quota = booking.seatQuota;
  const course = quota.course;
  const college = course.college;
  const displayStatus = deriveDisplayStatus(booking.status, hold?.status ?? null);
  const latestPayment = getLatestPayment(booking.payments);

  const isUnexpiredBlock =
    booking.status === BookingStatus.PENDING_PAYMENT &&
    hold?.status === SeatHoldStatus.ACTIVE &&
    hold.expiresAt > now;

  const remainingSeconds =
    isUnexpiredBlock && hold
      ? Math.max(0, Math.floor((hold.expiresAt.getTime() - now.getTime()) / 1000))
      : 0;

  const fallbackFees = computeQuotaFeeBreakdown(
    (quota as { bookingFee?: Prisma.Decimal | number | null }).bookingFee,
    course.bookingFee
  );
  const bookingFee = feeSnapshot ? feeSnapshot.bookingFee : fallbackFees.bookingFee;
  const convenienceFee = feeSnapshot ? feeSnapshot.convenienceFee : fallbackFees.convenienceFee;
  const totalAmount =
    latestPayment && latestPayment.status === PaymentStatus.CAPTURED
      ? Number(latestPayment.amount)
      : feeSnapshot
        ? feeSnapshot.totalAmount
        : fallbackFees.totalAmount;

  return {
    bookingId: booking.id,
    bookingReference: booking.bookingCode,
    status: booking.status,
    displayStatus,
    paymentStatus: latestPayment?.status ?? "PENDING",
    collegeId: college.id,
    collegeName: college.name,
    collegeCode: college.code,
    locationMapUrl: college.locationMapUrl,
    location: {
      district: college.district,
      city: college.city,
      state: college.state,
    },
    courseId: course.id,
    courseName: course.name,
    courseCode: course.code,
    categoryId: quota.quotaType,
    categoryName: formatQuotaCategoryName(quota.quotaType),
    quotaType: quota.quotaType,
    academicYear: quota.academicYear,
    seatCount: SEATS_PER_BOOKING,
    bookingFee,
    convenienceFee,
    totalAmount,
    currency: "INR",
    bookedAt: booking.bookedAt.toISOString(),
    blockedAt: hold ? hold.createdAt.toISOString() : booking.bookedAt.toISOString(),
    expiresAt: hold ? hold.expiresAt.toISOString() : null,
    remainingSeconds,
    serverTime: now.toISOString(),
    confirmedAt: booking.confirmedAt ? booking.confirmedAt.toISOString() : null,
    cancelledAt: booking.cancelledAt ? booking.cancelledAt.toISOString() : null,
    validUntil: college.admissionEndDate ? college.admissionEndDate.toISOString() : null,
    applicationStatus: (booking.application?.status ?? null) as ApplicationStatus | null,
    paymentSupported: isOnlinePaymentConfigured(),
    actions: {
      canViewDetails: true,
      canPay: isUnexpiredBlock,
      canRelease: isUnexpiredBlock,
      canDownloadReceipt:
        booking.status === BookingStatus.CONFIRMED &&
        latestPayment?.status === PaymentStatus.CAPTURED,
    },
  };
}

export async function blockStudentSeat(
  userId: string,
  input: {
    seatQuotaId?: string;
    collegeId?: string;
    courseId?: string;
    categoryId?: string;
    quotaType?: QuotaType;
    academicYear?: string;
    idempotencyKey?: string;
  }
) {
  const student = await getAuthenticatedStudentRecord(userId);
  await expireOverdueReservationsForStudent(student.id);

  if (input.idempotencyKey) {
    const existingByIdempotency = await prisma.seatBooking.findFirst({
      where: {
        studentId: student.id,
        idempotencyKey: input.idempotencyKey,
      },
      include: bookingIncludeClause,
    });

    if (existingByIdempotency) {
      return {
        ...formatBookingSummaryItem(existingByIdempotency, new Date()),
        idempotentReplay: true,
        reservationDurationMinutes: RESERVATION_TTL_MINUTES,
      };
    }
  }

  let targetQuota:
    | {
        id: string;
        courseId: string;
        academicYear: string;
        quotaType: QuotaType;
        availableSeats: number;
        bookingFee?: Prisma.Decimal | null;
        course: {
          id: string;
          name: string;
          code: string;
          isActive: boolean;
          bookingFee: Prisma.Decimal;
          collegeId: string;
          college: {
            id: string;
            name: string;
            code: string;
            city: string;
            state: string;
            isActive: boolean;
            admissionStartDate: Date | null;
            admissionEndDate: Date | null;
          };
        };
      }
    | null = null;

  if (input.seatQuotaId) {
    targetQuota = await prisma.seatQuota.findUnique({
      where: { id: input.seatQuotaId },
      include: {
        course: {
          include: { college: true },
        },
      },
    });
    if (targetQuota) {
      if (input.collegeId && targetQuota.course.collegeId !== input.collegeId) {
        throw new AppError(
          "Selected seat quota does not belong to the specified college",
          400,
          "QUOTA_COLLEGE_MISMATCH"
        );
      }
      if (input.courseId && targetQuota.courseId !== input.courseId) {
        throw new AppError(
          "Selected seat quota does not belong to the specified course",
          400,
          "QUOTA_COURSE_MISMATCH"
        );
      }
      if (input.academicYear && targetQuota.academicYear !== input.academicYear) {
        throw new AppError(
          "Selected seat quota does not match the specified academic year",
          400,
          "QUOTA_ACADEMIC_YEAR_MISMATCH"
        );
      }
    }
  } else if (input.collegeId && input.courseId) {
    const resolvedQuotaType =
      input.quotaType ??
      (input.categoryId ? resolveQuotaTypeFilter(input.categoryId) : null);

    targetQuota = await prisma.seatQuota.findFirst({
      where: {
        courseId: input.courseId,
        course: {
          collegeId: input.collegeId,
          isActive: true,
        },
        ...(input.academicYear ? { academicYear: input.academicYear } : {}),
        ...(resolvedQuotaType
          ? { quotaType: resolvedQuotaType }
          : input.categoryId
            ? { id: input.categoryId }
            : {}),
      },
      orderBy: { academicYear: "desc" },
      include: {
        course: {
          include: { college: true },
        },
      },
    });
  }

  if (!targetQuota) {
    throw new AppError("Selected seat category was not found", 404, "SEAT_QUOTA_NOT_FOUND");
  }

  if (targetQuota.quotaType === QuotaType.CONSULTANCY) {
    throw new AppError(
      "Consultancy quota seats cannot be booked directly by a student",
      403,
      "QUOTA_NOT_ELIGIBLE"
    );
  }

  const college = targetQuota.course.college;
  if (!college.isActive || !targetQuota.course.isActive) {
    throw new AppError("Selected college or course is inactive", 400, "COURSE_INACTIVE");
  }

  const now = new Date();
  const admissionOpen = Boolean(
    college.admissionStartDate &&
      college.admissionEndDate &&
      college.admissionStartDate <= now &&
      college.admissionEndDate >= now
  );

  if (!admissionOpen) {
    throw new AppError(
      "Admissions are not currently open for this college",
      409,
      "ADMISSION_CLOSED"
    );
  }

  if (targetQuota.bookingFee === null || targetQuota.bookingFee === undefined) {
    throw new AppError(
      "Seat blocking fee has not been set for this quota yet",
      409,
      "QUOTA_FEE_NOT_SET"
    );
  }

  const { bookingFee, convenienceFee, totalAmount } = computeQuotaFeeBreakdown(
    targetQuota.bookingFee
  );
  const expiresAt = new Date(now.getTime() + RESERVATION_TTL_MS);
  const bookingCode = generateBookingCode(now.getFullYear());
  const effectiveIdempotencyKey = input.idempotencyKey ?? randomUUID();

  const created = await prisma.$transaction(async (tx) => {
    const existingDuplicate = await tx.seatBooking.findFirst({
      where: {
        studentId: student.id,
        seatQuota: {
          courseId: targetQuota.courseId,
        },
        OR: [
          { status: BookingStatus.CONFIRMED },
          {
            status: BookingStatus.PENDING_PAYMENT,
            seatHold: {
              seatQuotaId: targetQuota.id,
              status: SeatHoldStatus.ACTIVE,
              expiresAt: { gt: now },
            },
          },
        ],
      },
    });

    if (existingDuplicate) {
      throw new AppError(
        "You already have an active reservation or confirmed booking for this course category",
        409,
        "DUPLICATE_RESERVATION",
        { existingBookingId: existingDuplicate.id }
      );
    }

    // Atomic database-level conditional decrement to prevent double booking under concurrency
    const quotaUpdate = await tx.seatQuota.updateMany({
      where: {
        id: targetQuota.id,
        availableSeats: { gte: SEATS_PER_BOOKING },
      },
      data: {
        availableSeats: { decrement: SEATS_PER_BOOKING },
        heldSeats: { increment: SEATS_PER_BOOKING },
        version: { increment: 1 },
      },
    });

    if (quotaUpdate.count !== 1) {
      throw new AppError(
        "This seat is no longer available. Please select another category.",
        409,
        "SEAT_UNAVAILABLE"
      );
    }

    const hold = await tx.seatHold.create({
      data: {
        seatQuotaId: targetQuota.id,
        studentId: student.id,
        createdByUserId: userId,
        status: SeatHoldStatus.ACTIVE,
        expiresAt,
        idempotencyKey: `${effectiveIdempotencyKey}:hold`,
      },
    });

    const booking = await tx.seatBooking.create({
      data: {
        bookingCode,
        seatQuotaId: targetQuota.id,
        seatHoldId: hold.id,
        studentId: student.id,
        createdByUserId: userId,
        status: BookingStatus.PENDING_PAYMENT,
        bookedAt: now,
        idempotencyKey: effectiveIdempotencyKey,
      },
      include: bookingIncludeClause,
    });

    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "STUDENT_SEAT_BLOCKED",
        entityType: "SeatBooking",
        entityId: booking.id,
        metadata: {
          bookingCode: booking.bookingCode,
          seatHoldId: hold.id,
          seatQuotaId: targetQuota.id,
          quotaType: targetQuota.quotaType,
          seatCount: SEATS_PER_BOOKING,
          bookingFee,
          convenienceFee,
          totalAmount,
          expiresAt: expiresAt.toISOString(),
        },
      },
    });

    await createStudentNotification(
      {
        userId,
        type: "SEAT_BLOCKED",
        title: "Seat temporarily blocked",
        message: `1 seat in ${targetQuota.course.name} at ${college.name} (${booking.bookingCode}) is blocked for ${RESERVATION_TTL_MINUTES} minutes until ${expiresAt.toISOString()}.`,
        relatedEntityType: "SeatBooking",
        relatedEntityId: booking.id,
        deduplicateKey: `SEAT_BLOCKED_${booking.id}`,
        metadata: {
          bookingCode: booking.bookingCode,
          collegeName: college.name,
          courseName: targetQuota.course.name,
          expiresAt: expiresAt.toISOString(),
        },
      },
      tx
    );

    return booking;
  });

  return {
    ...formatBookingSummaryItem(created, now, { bookingFee, convenienceFee, totalAmount }),
    idempotentReplay: false,
    reservationDurationMinutes: RESERVATION_TTL_MINUTES,
  };
}

export async function getActiveReservations(userId: string) {
  const student = await getAuthenticatedStudentRecord(userId);
  await expireOverdueReservationsForStudent(student.id);
  await createExpiringSoonReminders(student.id);

  const now = new Date();
  const activeBookings = await prisma.seatBooking.findMany({
    where: {
      studentId: student.id,
      status: BookingStatus.PENDING_PAYMENT,
      seatHold: {
        status: SeatHoldStatus.ACTIVE,
        expiresAt: { gt: now },
      },
    },
    include: bookingIncludeClause,
    orderBy: { bookedAt: "desc" },
  });

  const snapshotMap = await loadFeeSnapshotMap(activeBookings.map((b) => b.id));

  return {
    serverTime: now.toISOString(),
    paymentSupported: isOnlinePaymentConfigured(),
    reservations: activeBookings.map((booking) =>
      formatBookingSummaryItem(booking, now, snapshotMap.get(booking.id))
    ),
  };
}

export async function listMyBookings(
  userId: string,
  query: {
    tab?: "active" | "past";
    status?: BookingStatus;
    page: number;
    limit: number;
  }
) {
  const student = await getAuthenticatedStudentRecord(userId);
  await expireOverdueReservationsForStudent(student.id);
  await createExpiringSoonReminders(student.id);

  const now = new Date();

  const allBookings = await prisma.seatBooking.findMany({
    where: {
      studentId: student.id,
      ...(query.status ? { status: query.status } : {}),
    },
    include: bookingIncludeClause,
    orderBy: { bookedAt: "desc" },
  });

  const snapshotMap = await loadFeeSnapshotMap(allBookings.map((b) => b.id));
  const formatted = allBookings.map((b) =>
    formatBookingSummaryItem(b, now, snapshotMap.get(b.id))
  );

  const activeItems = formatted.filter(
    (item) => item.displayStatus === "CONFIRMED" || item.displayStatus === "BLOCKED"
  );
  const pastItems = formatted.filter(
    (item) => item.displayStatus !== "CONFIRMED" && item.displayStatus !== "BLOCKED"
  );

  const selected =
    query.tab === "active"
      ? activeItems
      : query.tab === "past"
        ? pastItems
        : formatted;

  const total = selected.length;
  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  const offset = (query.page - 1) * query.limit;

  return {
    counts: {
      active: activeItems.length,
      past: pastItems.length,
      total: formatted.length,
    },
    items: selected.slice(offset, offset + query.limit),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasNextPage: query.page < totalPages,
    },
  };
}

export async function getStudentBookingDetails(userId: string, bookingId: string) {
  const student = await getAuthenticatedStudentRecord(userId);
  await expireOverdueReservationsForStudent(student.id);

  const booking = await prisma.seatBooking.findUnique({
    where: { id: bookingId },
    include: bookingIncludeClause,
  });

  if (!booking) {
    throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
  }

  if (booking.studentId !== student.id) {
    throw new AppError("You do not have access to this booking", 403, "FORBIDDEN");
  }

  const now = new Date();
  const snapshotMap = await loadFeeSnapshotMap([booking.id]);
  const summary = formatBookingSummaryItem(booking, now, snapshotMap.get(booking.id));
  const latestPayment = getLatestPayment(booking.payments);
  const college = booking.seatQuota.course.college;

  const timeline: BookingTimelineEvent[] = [];
  timeline.push({
    event: "SEAT_BLOCKED",
    title: "Seat Blocked",
    timestamp: (booking.seatHold?.createdAt ?? booking.bookedAt).toISOString(),
  });

  const capturedPayment = booking.payments.find((p) => p.status === PaymentStatus.CAPTURED);
  if (booking.status === BookingStatus.PENDING_PAYMENT && !capturedPayment) {
    timeline.push({
      event: "PAYMENT_PENDING",
      title: "Payment Pending",
      timestamp: booking.bookedAt.toISOString(),
    });
  }

  if (capturedPayment) {
    timeline.push({
      event: "PAYMENT_SUCCESSFUL",
      title: "Payment Successful",
      timestamp: (capturedPayment.paidAt ?? capturedPayment.createdAt).toISOString(),
    });
  }

  if (booking.confirmedAt) {
    timeline.push({
      event: "SEAT_CONFIRMED",
      title: "Seat Confirmed",
      timestamp: booking.confirmedAt.toISOString(),
    });
  }

  if (booking.cancelledAt) {
    const cancelEvent =
      booking.seatHold?.status === SeatHoldStatus.EXPIRED
        ? "SEAT_EXPIRED"
        : booking.seatHold?.status === SeatHoldStatus.RELEASED
          ? "SEAT_RELEASED"
          : "BOOKING_CANCELLED";
    const cancelTitle =
      booking.seatHold?.status === SeatHoldStatus.EXPIRED
        ? "Seat Expired"
        : booking.seatHold?.status === SeatHoldStatus.RELEASED
          ? "Seat Released"
          : "Booking Cancelled";

    timeline.push({
      event: cancelEvent,
      title: cancelTitle,
      timestamp: booking.cancelledAt.toISOString(),
    });
  }

  timeline.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const paymentMeta =
    latestPayment?.metadata &&
    typeof latestPayment.metadata === "object" &&
    !Array.isArray(latestPayment.metadata)
      ? (latestPayment.metadata as Record<string, unknown>)
      : null;

  return {
    ...summary,
    locationMapUrl: college.locationMapUrl,
    payment: latestPayment
      ? {
          paymentId: latestPayment.id,
          status: latestPayment.status,
          method: typeof paymentMeta?.paymentMethod === "string" ? paymentMeta.paymentMethod : null,
          amount: Number(latestPayment.amount),
          currency: latestPayment.currency,
          razorpayOrderId: latestPayment.razorpayOrderId,
          razorpayPaymentId: latestPayment.razorpayPaymentId,
          paidAt: latestPayment.paidAt ? latestPayment.paidAt.toISOString() : null,
        }
      : null,
    collegeContact: {
      website: college.website,
      address: college.address,
      officialPhone: college.officialPhone,
      officialEmail: college.officialEmail,
    },
    timeline,
  };
}

export async function releaseStudentSeatBooking(userId: string, bookingId: string) {
  const student = await getAuthenticatedStudentRecord(userId);
  await expireOverdueReservationsForStudent(student.id);

  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const booking = await tx.seatBooking.findUnique({
      where: { id: bookingId },
      include: {
        seatQuota: {
          include: {
            course: {
              include: {
                college: { select: { id: true, name: true } },
              },
            },
          },
        },
        seatHold: true,
        payments: true,
      },
    });

    if (!booking) {
      throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
    }

    if (booking.studentId !== student.id) {
      throw new AppError("You do not have permission to release this booking", 403, "FORBIDDEN");
    }

    const hasCapturedPayment = booking.payments.some((p) => p.status === PaymentStatus.CAPTURED);
    if (booking.status === BookingStatus.CONFIRMED || hasCapturedPayment) {
      throw new AppError(
        "Confirmed paid bookings cannot be released directly. Please follow the college/admin cancellation and refund policy.",
        409,
        "CONFIRMED_BOOKING_CANNOT_BE_RELEASED"
      );
    }

    if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.REFUNDED) {
      return {
        bookingId: booking.id,
        bookingReference: booking.bookingCode,
        status: booking.status,
        displayStatus: deriveDisplayStatus(booking.status, booking.seatHold?.status ?? null),
        alreadyReleased: true,
        releasedAt: booking.cancelledAt?.toISOString() ?? now.toISOString(),
        seatRestored: false,
      };
    }

    // Atomic conditional update so concurrent release calls cannot double-increment seat inventory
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
      return {
        bookingId: booking.id,
        bookingReference: booking.bookingCode,
        status: BookingStatus.CANCELLED,
        displayStatus: "RELEASED" as const,
        alreadyReleased: true,
        releasedAt: now.toISOString(),
        seatRestored: false,
      };
    }

    let seatRestored = false;
    if (booking.seatHoldId && booking.seatHold) {
      const holdUpdate = await tx.seatHold.updateMany({
        where: {
          id: booking.seatHoldId,
          status: SeatHoldStatus.ACTIVE,
        },
        data: {
          status: SeatHoldStatus.RELEASED,
        },
      });

      if (holdUpdate.count === 1) {
        const quotaUpdate = await tx.seatQuota.updateMany({
          where: {
            id: booking.seatHold.seatQuotaId,
            heldSeats: { gte: SEATS_PER_BOOKING },
          },
          data: {
            availableSeats: { increment: SEATS_PER_BOOKING },
            heldSeats: { decrement: SEATS_PER_BOOKING },
            version: { increment: 1 },
          },
        });
        seatRestored = quotaUpdate.count === 1;
      }
    }

    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "STUDENT_SEAT_RELEASED",
        entityType: "SeatBooking",
        entityId: booking.id,
        metadata: {
          bookingCode: booking.bookingCode,
          seatHoldId: booking.seatHoldId,
          seatRestored,
          releasedAt: now.toISOString(),
        },
      },
    });

    await createStudentNotification(
      {
        userId,
        type: "SEAT_RELEASED",
        title: "Seat released",
        message: `Your blocked seat at ${booking.seatQuota.course.college.name} (${booking.bookingCode}) was released.`,
        relatedEntityType: "SeatBooking",
        relatedEntityId: booking.id,
        deduplicateKey: `SEAT_RELEASED_${booking.id}`,
      },
      tx
    );

    return {
      bookingId: booking.id,
      bookingReference: booking.bookingCode,
      status: BookingStatus.CANCELLED,
      displayStatus: "RELEASED" as const,
      alreadyReleased: false,
      releasedAt: now.toISOString(),
      seatRestored,
    };
  });

  return result;
}

export async function getStudentBookingConfirmation(userId: string, bookingId: string) {
  const details = await getStudentBookingDetails(userId, bookingId);

  if (details.status !== BookingStatus.CONFIRMED || details.payment?.status !== PaymentStatus.CAPTURED) {
    throw new AppError(
      "Booking is not confirmed yet. Complete payment verification first.",
      409,
      "BOOKING_NOT_CONFIRMED"
    );
  }

  return {
    bookingId: details.bookingId,
    bookingReference: details.bookingReference,
    status: details.status,
    collegeId: details.collegeId,
    collegeName: details.collegeName,
    courseId: details.courseId,
    courseName: details.courseName,
    categoryName: details.categoryName,
    seatCount: details.seatCount,
    amountPaid: details.payment.amount,
    currency: details.currency,
    validUntil: details.validUntil,
    confirmedAt: details.confirmedAt,
    paymentReference: details.payment.razorpayPaymentId ?? details.payment.paymentId,
  };
}
