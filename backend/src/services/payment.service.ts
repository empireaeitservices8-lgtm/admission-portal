import { PaymentStatus, Prisma, UserRole } from "@prisma/client";
import { prisma } from "../config/database";
import type { AuthenticatedUser } from "../types/auth.types";
import { AppError } from "../utils/appError";

function buildPaymentScopeWhere(actor: AuthenticatedUser): Prisma.PaymentWhereInput {
  if (actor.role === UserRole.SUPER_ADMIN) {
    return {};
  }
  if (actor.role === UserRole.COLLEGE_ADMIN) {
    return {
      booking: {
        seatQuota: {
          course: { collegeId: { in: actor.collegeIds } },
        },
      },
    };
  }
  throw new AppError("Insufficient permissions to view payments", 403, "FORBIDDEN");
}

export async function listPayments(
  actor: AuthenticatedUser,
  query: {
    search?: string;
    status?: PaymentStatus;
    page: number;
    limit: number;
  }
) {
  const scopeWhere = buildPaymentScopeWhere(actor);

  const where: Prisma.PaymentWhereInput = {
    ...scopeWhere,
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { razorpayOrderId: { contains: query.search } },
            { booking: { bookingCode: { contains: query.search } } },
            { student: { user: { fullName: { contains: query.search } } } },
            { student: { user: { email: { contains: query.search } } } },
          ],
        }
      : {}),
  };

  const [rows, total, totalVolumeAgg, capturedAgg, pendingCount] = await Promise.all([
    prisma.payment.findMany({
      where,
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
                course: {
                  select: {
                    name: true,
                    college: { select: { id: true, name: true } },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.payment.count({ where }),
    prisma.payment.aggregate({
      where: scopeWhere,
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: { ...scopeWhere, status: PaymentStatus.CAPTURED },
      _sum: { amount: true },
    }),
    prisma.payment.count({
      where: {
        ...scopeWhere,
        status: { notIn: [PaymentStatus.CAPTURED, PaymentStatus.REFUNDED] },
      },
    }),
  ]);

  return {
    summary: {
      totalAmount: Number(totalVolumeAgg._sum.amount ?? 0),
      capturedAmount: Number(capturedAgg._sum.amount ?? 0),
      pendingCount,
    },
    items: rows.map((p) => ({
      id: p.id,
      bookingCode: p.booking.bookingCode,
      studentName: p.student.user.fullName,
      studentEmail: p.student.user.email,
      collegeName: p.booking.seatQuota.course.college.name,
      courseName: p.booking.seatQuota.course.name,
      amount: Number(p.amount),
      currency: p.currency,
      status: p.status,
      razorpayOrderId: p.razorpayOrderId ?? "-",
      paidAt: (p.paidAt ?? p.createdAt).toISOString(),
    })),
    total,
  };
}
