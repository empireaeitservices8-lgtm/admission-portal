import { BookingStatus, PaymentStatus, SeatHoldStatus } from "@prisma/client";
import { prisma } from "../config/database.js";
import type { ReservationExpiryResult } from "../types/student.types.js";
import { logger } from "../utils/logger.js";
import { createStudentNotification } from "./studentNotification.service.js";

const EXPIRY_REMINDER_WINDOW_MS = 5 * 60 * 1000;
const SEATS_PER_HOLD = 1;

async function expireSingleHoldAtomically(holdId: string, now: Date): Promise<{
  expiredHold: boolean;
  expiredBookingId: string | null;
  restoredSeats: number;
}> {
  return prisma.$transaction(async (tx) => {
    const hold = await tx.seatHold.findUnique({
      where: { id: holdId },
      include: {
        seatQuota: {
          include: {
            course: {
              include: {
                college: { select: { name: true } },
              },
            },
          },
        },
        booking: {
          include: {
            payments: true,
          },
        },
        student: {
          select: {
            id: true,
            userId: true,
          },
        },
      },
    });

    if (!hold || hold.status !== SeatHoldStatus.ACTIVE || hold.expiresAt > now) {
      return { expiredHold: false, expiredBookingId: null, restoredSeats: 0 };
    }

    const booking = hold.booking;
    const hasCapturedPayment =
      booking?.payments.some((p) => p.status === PaymentStatus.CAPTURED) ?? false;

    if (booking?.status === BookingStatus.CONFIRMED || hasCapturedPayment) {
      // Safeguard: never expire/release a hold whose payment was already captured or booking confirmed.
      return { expiredHold: false, expiredBookingId: null, restoredSeats: 0 };
    }

    const updatedHold = await tx.seatHold.updateMany({
      where: {
        id: hold.id,
        status: SeatHoldStatus.ACTIVE,
        expiresAt: { lte: now },
      },
      data: {
        status: SeatHoldStatus.EXPIRED,
      },
    });

    if (updatedHold.count !== 1) {
      return { expiredHold: false, expiredBookingId: null, restoredSeats: 0 };
    }

    let expiredBookingId: string | null = null;
    if (booking && booking.status === BookingStatus.PENDING_PAYMENT) {
      const updatedBooking = await tx.seatBooking.updateMany({
        where: {
          id: booking.id,
          status: BookingStatus.PENDING_PAYMENT,
        },
        data: {
          status: BookingStatus.CANCELLED,
          cancelledAt: now,
        },
      });

      if (updatedBooking.count === 1) {
        expiredBookingId = booking.id;
      }
    }

    const restored = await tx.seatQuota.updateMany({
      where: {
        id: hold.seatQuotaId,
        heldSeats: { gte: SEATS_PER_HOLD },
      },
      data: {
        availableSeats: { increment: SEATS_PER_HOLD },
        heldSeats: { decrement: SEATS_PER_HOLD },
        version: { increment: 1 },
      },
    });

    const restoredSeats = restored.count === 1 ? SEATS_PER_HOLD : 0;

    if (hold.student) {
      await tx.auditLog.create({
        data: {
          actorUserId: hold.student.userId,
          action: "STUDENT_RESERVATION_EXPIRED",
          entityType: booking ? "SeatBooking" : "SeatHold",
          entityId: booking ? booking.id : hold.id,
          metadata: {
            seatHoldId: hold.id,
            bookingId: booking?.id ?? null,
            bookingCode: booking?.bookingCode ?? null,
            seatQuotaId: hold.seatQuotaId,
            seatCount: SEATS_PER_HOLD,
            expiredAt: now.toISOString(),
          },
        },
      });

      const collegeName = hold.seatQuota.course.college.name;
      await createStudentNotification(
        {
          userId: hold.student.userId,
          type: "BOOKING_EXPIRED",
          title: "Seat block expired",
          message: booking
            ? `Your 15-minute temporary seat block (${booking.bookingCode}) at ${collegeName} expired and the seat was released.`
            : `Your temporary seat block at ${collegeName} expired and the seat was released.`,
          relatedEntityType: booking ? "SeatBooking" : "SeatHold",
          relatedEntityId: booking ? booking.id : hold.id,
          deduplicateKey: `BOOKING_EXPIRED_${booking ? booking.id : hold.id}`,
          metadata: {
            bookingCode: booking?.bookingCode ?? null,
            seatQuotaId: hold.seatQuotaId,
          },
        },
        tx
      );
    }

    return {
      expiredHold: true,
      expiredBookingId,
      restoredSeats,
    };
  });
}

export async function expireOverdueReservationsForStudent(
  studentId: string
): Promise<ReservationExpiryResult> {
  const now = new Date();
  const overdueHolds = await prisma.seatHold.findMany({
    where: {
      studentId,
      status: SeatHoldStatus.ACTIVE,
      expiresAt: { lte: now },
    },
    select: { id: true },
  });

  const result: ReservationExpiryResult = {
    expiredHoldCount: 0,
    expiredBookingCount: 0,
    restoredSeatsCount: 0,
    expiredBookingIds: [],
  };

  for (const hold of overdueHolds) {
    const item = await expireSingleHoldAtomically(hold.id, now);
    if (item.expiredHold) {
      result.expiredHoldCount += 1;
      result.restoredSeatsCount += item.restoredSeats;
      if (item.expiredBookingId) {
        result.expiredBookingCount += 1;
        result.expiredBookingIds.push(item.expiredBookingId);
      }
    }
  }

  return result;
}

export async function expireAllOverdueHoldsBatch(limit = 100): Promise<ReservationExpiryResult> {
  const now = new Date();
  const overdueHolds = await prisma.seatHold.findMany({
    where: {
      status: SeatHoldStatus.ACTIVE,
      expiresAt: { lte: now },
    },
    orderBy: { expiresAt: "asc" },
    take: limit,
    select: { id: true },
  });

  const result: ReservationExpiryResult = {
    expiredHoldCount: 0,
    expiredBookingCount: 0,
    restoredSeatsCount: 0,
    expiredBookingIds: [],
  };

  for (const hold of overdueHolds) {
    const item = await expireSingleHoldAtomically(hold.id, now);
    if (item.expiredHold) {
      result.expiredHoldCount += 1;
      result.restoredSeatsCount += item.restoredSeats;
      if (item.expiredBookingId) {
        result.expiredBookingCount += 1;
        result.expiredBookingIds.push(item.expiredBookingId);
      }
    }
  }

  return result;
}

export async function createExpiringSoonReminders(studentId?: string): Promise<number> {
  const now = new Date();
  const reminderCutoff = new Date(now.getTime() + EXPIRY_REMINDER_WINDOW_MS);

  const expiringHolds = await prisma.seatHold.findMany({
    where: {
      ...(studentId ? { studentId } : {}),
      status: SeatHoldStatus.ACTIVE,
      expiresAt: {
        gt: now,
        lte: reminderCutoff,
      },
    },
    include: {
      student: { select: { userId: true } },
      seatQuota: {
        include: {
          course: {
            include: {
              college: { select: { name: true } },
            },
          },
        },
      },
      booking: {
        select: {
          id: true,
          bookingCode: true,
        },
      },
    },
  });

  let createdCount = 0;
  for (const hold of expiringHolds) {
    if (!hold.student) {
      continue;
    }

    const minutesRemaining = Math.max(
      1,
      Math.ceil((hold.expiresAt.getTime() - now.getTime()) / 60000)
    );
    const collegeName = hold.seatQuota.course.college.name;
    const bookingId = hold.booking?.id ?? hold.id;

    const created = await createStudentNotification({
      userId: hold.student.userId,
      type: "SEAT_BLOCK_EXPIRING_SOON",
      title: "Seat block expiring soon",
      message: `Complete payment in ${minutesRemaining} minute${minutesRemaining === 1 ? "" : "s"} to keep your blocked seat at ${collegeName}.`,
      relatedEntityType: hold.booking ? "SeatBooking" : "SeatHold",
      relatedEntityId: bookingId,
      deduplicateKey: `SEAT_BLOCK_EXPIRING_SOON_${hold.id}`,
      metadata: {
        bookingCode: hold.booking?.bookingCode ?? null,
        expiresAt: hold.expiresAt.toISOString(),
      },
    });

    if (created) {
      createdCount += 1;
    }
  }

  return createdCount;
}

const DEFAULT_SCHEDULER_INTERVAL_MS = 60_000;
let expirySchedulerTimer: NodeJS.Timeout | null = null;
let isExpiryCycleRunning = false;

export async function runStudentExpiryCycle(): Promise<{
  skipped: boolean;
  expiry: ReservationExpiryResult | null;
  remindersCreated: number;
}> {
  if (isExpiryCycleRunning) {
    return { skipped: true, expiry: null, remindersCreated: 0 };
  }

  isExpiryCycleRunning = true;
  try {
    const expiry = await expireAllOverdueHoldsBatch(100);
    const remindersCreated = await createExpiringSoonReminders();

    if (expiry.expiredHoldCount > 0 || remindersCreated > 0) {
      logger.info("Student expiry scheduler cycle completed", {
        expiredHoldCount: expiry.expiredHoldCount,
        restoredSeatsCount: expiry.restoredSeatsCount,
        remindersCreated,
      });
    }

    return { skipped: false, expiry, remindersCreated };
  } finally {
    isExpiryCycleRunning = false;
  }
}

export function startStudentExpiryScheduler(
  intervalMs: number = DEFAULT_SCHEDULER_INTERVAL_MS,
  options?: { runOnStart?: boolean }
): () => void {
  if (expirySchedulerTimer) {
    return stopStudentExpiryScheduler;
  }

  const runOnStart = options?.runOnStart ?? true;
  if (runOnStart) {
    void runStudentExpiryCycle().catch((err) => {
      logger.error("Initial student expiry startup cycle failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  expirySchedulerTimer = setInterval(() => {
    void runStudentExpiryCycle().catch((err) => {
      logger.error("Student expiry scheduler cycle failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, intervalMs);

  // Do not prevent graceful process exit on unhandled shutdown signals
  expirySchedulerTimer.unref();
  logger.info("Student expiry scheduler started", { intervalMs });

  return stopStudentExpiryScheduler;
}

export function stopStudentExpiryScheduler(): void {
  if (expirySchedulerTimer) {
    clearInterval(expirySchedulerTimer);
    expirySchedulerTimer = null;
    logger.info("Student expiry scheduler stopped");
  }
}
