import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import PDFDocument from "pdfkit";
import {
  BookingStatus,
  PaymentStatus,
  SeatHoldStatus,
  type Prisma,
} from "@prisma/client";
import { prisma } from "../config/database.js";
import type {
  StudentPaymentVerificationInput,
  StudentReceiptData,
} from "../types/student.types.js";
import { AppError } from "../utils/appError.js";
import { expireOverdueReservationsForStudent } from "./studentBookingExpiry.service.js";
import { computeQuotaFeeBreakdown, formatQuotaCategoryName } from "./studentCollege.service.js";
import { getAuthenticatedStudentRecord } from "./studentDashboard.service.js";
import { createStudentNotification } from "./studentNotification.service.js";

const CONVENIENCE_FEE_INR = 20;
const SEATS_PER_BOOKING = 1;

const SUPPORTED_PAYMENT_METHODS = [
  { code: "UPI", label: "UPI", description: "GPay, PhonePe, Paytm" },
  { code: "CARD", label: "Cards", description: "Debit / Credit card" },
  { code: "NET_BANKING", label: "Net Banking", description: "All major banks" },
  { code: "WALLET", label: "Wallets", description: "Paytm, Amazon Pay" },
] as const;

const paymentBookingInclude = {
  seatQuota: {
    include: {
      course: {
        include: {
          college: true,
        },
      },
    },
  },
  seatHold: true,
  payments: {
    orderBy: { createdAt: "desc" as const },
  },
} satisfies Prisma.SeatBookingInclude;

export function computeRazorpaySignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  keySecret: string
): string {
  return createHmac("sha256", keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");
}

export function verifyRazorpaySignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  providedSignature: string,
  keySecret: string
): boolean {
  const expected = computeRazorpaySignature(razorpayOrderId, razorpayPaymentId, keySecret);
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(providedSignature.trim(), "utf8");

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, providedBuf);
}

export function isOnlinePaymentConfigured(): boolean {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  return Boolean(keyId && keySecret);
}

function getRazorpayCredentials(): { keyId: string; keySecret: string } {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!keyId || !keySecret) {
    throw new AppError(
      "Online payment is currently unavailable.",
      503,
      "PAYMENT_GATEWAY_NOT_CONFIGURED"
    );
  }

  return { keyId, keySecret };
}

function parseJsonMeta(value: Prisma.JsonValue | null): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

async function resolveBookingFeeSnapshot(booking: {
  id: string;
  seatQuota: {
    bookingFee?: Prisma.Decimal | null;
    course: { bookingFee: Prisma.Decimal };
  };
}): Promise<{ bookingFee: number; convenienceFee: number; totalAmount: number }> {
  const auditSnapshot = await prisma.auditLog.findFirst({
    where: {
      entityType: "SeatBooking",
      entityId: booking.id,
      action: "STUDENT_SEAT_BLOCKED",
    },
    orderBy: { createdAt: "desc" },
  });

  const meta = parseJsonMeta(auditSnapshot?.metadata ?? null);
  const fallback = computeQuotaFeeBreakdown(
    booking.seatQuota.bookingFee,
    booking.seatQuota.course.bookingFee
  );
  const snapBookingFee =
    typeof meta.bookingFee === "number" ? meta.bookingFee : fallback.bookingFee;
  const snapConvenienceFee =
    typeof meta.convenienceFee === "number"
      ? meta.convenienceFee
      : snapBookingFee > 0
        ? CONVENIENCE_FEE_INR
        : 0;
  const totalAmount =
    typeof meta.totalAmount === "number"
      ? meta.totalAmount
      : snapBookingFee + snapConvenienceFee;

  return {
    bookingFee: snapBookingFee,
    convenienceFee: snapConvenienceFee,
    totalAmount,
  };
}

export async function getStudentPaymentSummary(userId: string, bookingId: string) {
  const student = await getAuthenticatedStudentRecord(userId);
  await expireOverdueReservationsForStudent(student.id);

  const booking = await prisma.seatBooking.findUnique({
    where: { id: bookingId },
    include: paymentBookingInclude,
  });

  if (!booking) {
    throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
  }

  if (booking.studentId !== student.id) {
    throw new AppError("You do not have access to this booking payment summary", 403, "FORBIDDEN");
  }

  const now = new Date();
  const feeBreakdown = await resolveBookingFeeSnapshot(booking);
  const hasCapturedPayment = booking.payments.some((p) => p.status === PaymentStatus.CAPTURED);
  const hold = booking.seatHold;
  const course = booking.seatQuota.course;
  const college = course.college;

  const isActiveUnexpiredHold =
    booking.status === BookingStatus.PENDING_PAYMENT &&
    Boolean(hold && hold.status === SeatHoldStatus.ACTIVE && hold.expiresAt > now) &&
    !hasCapturedPayment;

  let ineligibilityReason: string | null = null;
  if (hasCapturedPayment || booking.status === BookingStatus.CONFIRMED) {
    ineligibilityReason = "Payment has already been completed for this booking.";
  } else if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.REFUNDED) {
    ineligibilityReason =
      hold?.status === SeatHoldStatus.EXPIRED
        ? "This temporary seat reservation has expired."
        : "This booking has been cancelled or released.";
  } else if (!hold || hold.status !== SeatHoldStatus.ACTIVE || hold.expiresAt <= now) {
    ineligibilityReason = "Temporary seat reservation is no longer active.";
  }

  const remainingSeconds =
    isActiveUnexpiredHold && hold
      ? Math.max(0, Math.floor((hold.expiresAt.getTime() - now.getTime()) / 1000))
      : 0;

  return {
    bookingId: booking.id,
    bookingReference: booking.bookingCode,
    status: booking.status,
    collegeName: college.name,
    collegeLocation: `${college.city}, ${college.state}`,
    imageUrl: null,
    courseName: course.name,
    categoryName: formatQuotaCategoryName(booking.seatQuota.quotaType),
    quotaType: booking.seatQuota.quotaType,
    seatCount: SEATS_PER_BOOKING,
    bookingFee: feeBreakdown.bookingFee,
    convenienceFee: feeBreakdown.convenienceFee,
    taxAmount: 0,
    totalAmount: feeBreakdown.totalAmount,
    currency: "INR",
    expiresAt: hold ? hold.expiresAt.toISOString() : null,
    remainingSeconds,
    serverTime: now.toISOString(),
    supportedPaymentMethods: SUPPORTED_PAYMENT_METHODS,
    paymentEligible: isActiveUnexpiredHold,
    onlinePaymentAvailable: isOnlinePaymentConfigured(),
    ineligibilityReason,
  };
}

export async function createStudentPaymentOrder(
  userId: string,
  bookingId: string,
  input: {
    paymentMethod?: "UPI" | "CARD" | "NET_BANKING" | "WALLET";
    idempotencyKey?: string;
  }
) {
  const { keyId, keySecret } = getRazorpayCredentials();
  const student = await getAuthenticatedStudentRecord(userId);
  await expireOverdueReservationsForStudent(student.id);

  const booking = await prisma.seatBooking.findUnique({
    where: { id: bookingId },
    include: paymentBookingInclude,
  });

  if (!booking) {
    throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
  }

  if (booking.studentId !== student.id) {
    throw new AppError("You do not have permission to initiate payment for this booking", 403, "FORBIDDEN");
  }

  if (
    booking.status === BookingStatus.CONFIRMED ||
    booking.payments.some((p) => p.status === PaymentStatus.CAPTURED)
  ) {
    throw new AppError("Booking is already paid and confirmed", 409, "PAYMENT_ALREADY_COMPLETED");
  }

  const now = new Date();
  const hold = booking.seatHold;
  if (
    booking.status !== BookingStatus.PENDING_PAYMENT ||
    !hold ||
    hold.status !== SeatHoldStatus.ACTIVE ||
    hold.expiresAt <= now
  ) {
    throw new AppError(
      "Cannot create payment order because the temporary seat block has expired or been cancelled",
      409,
      "RESERVATION_EXPIRED_OR_INACTIVE"
    );
  }

  const feeBreakdown = await resolveBookingFeeSnapshot(booking);

  if (input.idempotencyKey) {
    const existingIdempotent = booking.payments.find(
      (p) => p.idempotencyKey === input.idempotencyKey && p.razorpayOrderId
    );
    if (existingIdempotent && existingIdempotent.razorpayOrderId) {
      return {
        paymentId: existingIdempotent.id,
        bookingId: booking.id,
        bookingReference: booking.bookingCode,
        razorpayOrderId: existingIdempotent.razorpayOrderId,
        razorpayKeyId: keyId,
        amount: Number(existingIdempotent.amount),
        amountPaise: Math.round(Number(existingIdempotent.amount) * 100),
        currency: existingIdempotent.currency,
        expiresAt: hold.expiresAt.toISOString(),
        remainingSeconds: Math.max(0, Math.floor((hold.expiresAt.getTime() - now.getTime()) / 1000)),
        serverTime: now.toISOString(),
        idempotentReplay: true,
      };
    }
  }

  const existingOpenOrder = booking.payments.find(
    (p) =>
      p.status === PaymentStatus.CREATED &&
      Boolean(p.razorpayOrderId) &&
      Number(p.amount) === feeBreakdown.totalAmount
  );

  if (existingOpenOrder && existingOpenOrder.razorpayOrderId) {
    return {
      paymentId: existingOpenOrder.id,
      bookingId: booking.id,
      bookingReference: booking.bookingCode,
      razorpayOrderId: existingOpenOrder.razorpayOrderId,
      razorpayKeyId: keyId,
      amount: Number(existingOpenOrder.amount),
      amountPaise: Math.round(Number(existingOpenOrder.amount) * 100),
      currency: existingOpenOrder.currency,
      expiresAt: hold.expiresAt.toISOString(),
      remainingSeconds: Math.max(0, Math.floor((hold.expiresAt.getTime() - now.getTime()) / 1000)),
      serverTime: now.toISOString(),
      idempotentReplay: true,
    };
  }

  const course = booking.seatQuota.course;
  const amountPaise = Math.round(feeBreakdown.totalAmount * 100);
  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString("base64");

  const gatewayResponse = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${authHeader}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: booking.bookingCode,
      notes: {
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        studentId: student.id,
        collegeId: course.collegeId,
        courseId: course.id,
      },
    }),
  });

  if (!gatewayResponse.ok) {
    const errorBody = await gatewayResponse.text().catch(() => "");
    throw new AppError(
      "Failed to create payment order with payment gateway",
      502,
      "PAYMENT_GATEWAY_ORDER_FAILED",
      { status: gatewayResponse.status, detail: errorBody.slice(0, 300) }
    );
  }

  const orderData = (await gatewayResponse.json()) as { id?: string };
  if (!orderData.id) {
    throw new AppError(
      "Invalid response returned by payment gateway",
      502,
      "PAYMENT_GATEWAY_INVALID_RESPONSE"
    );
  }

  const payment = await prisma.payment.create({
    data: {
      bookingId: booking.id,
      studentId: student.id,
      amount: feeBreakdown.totalAmount,
      currency: "INR",
      status: PaymentStatus.CREATED,
      razorpayOrderId: orderData.id,
      idempotencyKey: input.idempotencyKey ?? randomUUID(),
      metadata: {
        bookingFee: feeBreakdown.bookingFee,
        convenienceFee: feeBreakdown.convenienceFee,
        totalAmount: feeBreakdown.totalAmount,
        paymentMethod: input.paymentMethod ?? null,
      },
    },
  });

  await prisma.auditLog.create({
    data: {
      actorUserId: userId,
      action: "STUDENT_PAYMENT_ORDER_CREATED",
      entityType: "Payment",
      entityId: payment.id,
      metadata: {
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        razorpayOrderId: orderData.id,
        amount: feeBreakdown.totalAmount,
        paymentMethod: input.paymentMethod ?? null,
      },
    },
  });

  return {
    paymentId: payment.id,
    bookingId: booking.id,
    bookingReference: booking.bookingCode,
    razorpayOrderId: orderData.id,
    razorpayKeyId: keyId,
    amount: feeBreakdown.totalAmount,
    amountPaise,
    currency: "INR",
    expiresAt: hold.expiresAt.toISOString(),
    remainingSeconds: Math.max(0, Math.floor((hold.expiresAt.getTime() - now.getTime()) / 1000)),
    serverTime: now.toISOString(),
    idempotentReplay: false,
  };
}

export async function verifyStudentPayment(
  userId: string,
  bookingId: string,
  input: StudentPaymentVerificationInput
) {
  const { keySecret } = getRazorpayCredentials();
  const student = await getAuthenticatedStudentRecord(userId);

  const booking = await prisma.seatBooking.findUnique({
    where: { id: bookingId },
    include: paymentBookingInclude,
  });

  if (!booking) {
    throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
  }

  if (booking.studentId !== student.id) {
    throw new AppError("You do not have permission to verify payment for this booking", 403, "FORBIDDEN");
  }

  // Idempotent duplicate callback handling when already captured/confirmed for the same payment/order
  const alreadyCaptured = booking.payments.find(
    (p) =>
      p.status === PaymentStatus.CAPTURED &&
      (p.razorpayPaymentId === input.razorpayPaymentId ||
        p.razorpayOrderId === input.razorpayOrderId)
  );

  if (alreadyCaptured && booking.status === BookingStatus.CONFIRMED) {
    return {
      bookingId: booking.id,
      bookingReference: booking.bookingCode,
      status: booking.status,
      paymentId: alreadyCaptured.id,
      paymentStatus: alreadyCaptured.status,
      paymentReference: alreadyCaptured.razorpayPaymentId ?? alreadyCaptured.id,
      amountPaid: Number(alreadyCaptured.amount),
      currency: alreadyCaptured.currency,
      confirmedAt: booking.confirmedAt?.toISOString() ?? null,
      idempotentReplay: true,
    };
  }

  const targetPayment = booking.payments.find(
    (p) => p.razorpayOrderId === input.razorpayOrderId
  );

  if (!targetPayment) {
    throw new AppError(
      "Payment order does not match this booking",
      400,
      "PAYMENT_ORDER_MISMATCH"
    );
  }

  const isSignatureValid = verifyRazorpaySignature(
    input.razorpayOrderId,
    input.razorpayPaymentId,
    input.razorpaySignature,
    keySecret
  );

  if (!isSignatureValid) {
    const existingMeta = parseJsonMeta(targetPayment.metadata);
    if (targetPayment.status === PaymentStatus.CREATED) {
      await prisma.payment.update({
        where: { id: targetPayment.id },
        data: {
          status: PaymentStatus.FAILED,
          metadata: {
            ...existingMeta,
            failureReason: "INVALID_SIGNATURE",
          },
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorUserId: userId,
        action: "STUDENT_PAYMENT_SIGNATURE_FAILED",
        entityType: "Payment",
        entityId: targetPayment.id,
        metadata: {
          bookingId: booking.id,
          razorpayOrderId: input.razorpayOrderId,
        },
      },
    });

    await createStudentNotification({
      userId,
      type: "PAYMENT_FAILED",
      title: "Payment verification failed",
      message: `Payment signature verification failed for booking ${booking.bookingCode}. Please retry before your reservation expires.`,
      relatedEntityType: "SeatBooking",
      relatedEntityId: booking.id,
    });

    throw new AppError("Invalid payment signature", 400, "INVALID_PAYMENT_SIGNATURE");
  }

  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const freshBooking = await tx.seatBooking.findUnique({
      where: { id: booking.id },
      include: {
        seatQuota: {
          include: {
            course: {
              include: { college: true },
            },
          },
        },
        seatHold: true,
      },
    });

    const freshHold = freshBooking?.seatHold ?? null;
    if (
      !freshBooking ||
      freshBooking.status !== BookingStatus.PENDING_PAYMENT ||
      !freshHold ||
      freshHold.status !== SeatHoldStatus.ACTIVE ||
      freshHold.expiresAt <= now
    ) {
      const existingMeta = parseJsonMeta(targetPayment.metadata);
      await tx.payment.update({
        where: { id: targetPayment.id },
        data: {
          status: PaymentStatus.FAILED,
          razorpayPaymentId: input.razorpayPaymentId,
          razorpaySignature: input.razorpaySignature,
          metadata: {
            ...existingMeta,
            failureReason: "RESERVATION_EXPIRED_BEFORE_VERIFICATION",
            needsManualReconciliation: true,
          },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: "STUDENT_PAYMENT_EXPIRED_RACE_DETECTED",
          entityType: "SeatBooking",
          entityId: booking.id,
          metadata: {
            paymentId: targetPayment.id,
            razorpayOrderId: input.razorpayOrderId,
            razorpayPaymentId: input.razorpayPaymentId,
          },
        },
      });

      throw new AppError(
        "Your temporary seat reservation expired before payment could be confirmed. The seat was not confirmed; contact support if money was debited.",
        409,
        "RESERVATION_EXPIRED_PAYMENT_REJECTED"
      );
    }

    const holdConverted = await tx.seatHold.updateMany({
      where: {
        id: freshHold.id,
        status: SeatHoldStatus.ACTIVE,
        expiresAt: { gt: now },
      },
      data: {
        status: SeatHoldStatus.CONVERTED,
      },
    });

    if (holdConverted.count !== 1) {
      throw new AppError(
        "Your temporary seat reservation expired during payment verification.",
        409,
        "RESERVATION_EXPIRED_PAYMENT_REJECTED"
      );
    }

    await tx.seatQuota.updateMany({
      where: {
        id: freshHold.seatQuotaId,
        heldSeats: { gte: SEATS_PER_BOOKING },
      },
      data: {
        heldSeats: { decrement: SEATS_PER_BOOKING },
        bookedSeats: { increment: SEATS_PER_BOOKING },
        version: { increment: 1 },
      },
    });

    await tx.seatBooking.updateMany({
      where: {
        id: freshBooking.id,
        status: BookingStatus.PENDING_PAYMENT,
      },
      data: {
        status: BookingStatus.CONFIRMED,
        confirmedAt: now,
      },
    });

    const existingMeta = parseJsonMeta(targetPayment.metadata);
    const updatedPayment = await tx.payment.update({
      where: { id: targetPayment.id },
      data: {
        status: PaymentStatus.CAPTURED,
        razorpayPaymentId: input.razorpayPaymentId,
        razorpaySignature: input.razorpaySignature,
        paidAt: now,
        metadata: {
          ...existingMeta,
          paymentMethod: input.paymentMethod ?? existingMeta.paymentMethod ?? null,
        },
      },
    });

    const freshCourse = freshBooking.seatQuota.course;
    const freshCollege = freshCourse.college;

    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "STUDENT_PAYMENT_VERIFIED",
        entityType: "SeatBooking",
        entityId: freshBooking.id,
        metadata: {
          paymentId: updatedPayment.id,
          bookingCode: freshBooking.bookingCode,
          razorpayOrderId: input.razorpayOrderId,
          razorpayPaymentId: input.razorpayPaymentId,
          amount: Number(updatedPayment.amount),
          paidAt: now.toISOString(),
        },
      },
    });

    await createStudentNotification(
      {
        userId,
        type: "BOOKING_CONFIRMED",
        title: "Booking confirmed",
        message: `Seat at ${freshCollege.name} confirmed. Booking ID ${freshBooking.bookingCode}`,
        relatedEntityType: "SeatBooking",
        relatedEntityId: freshBooking.id,
        deduplicateKey: `BOOKING_CONFIRMED_${freshBooking.id}`,
        metadata: {
          bookingCode: freshBooking.bookingCode,
          collegeName: freshCollege.name,
          courseName: freshCourse.name,
        },
      },
      tx
    );

    return {
      bookingId: freshBooking.id,
      bookingReference: freshBooking.bookingCode,
      status: BookingStatus.CONFIRMED,
      paymentId: updatedPayment.id,
      paymentStatus: updatedPayment.status,
      paymentReference: updatedPayment.razorpayPaymentId ?? updatedPayment.id,
      amountPaid: Number(updatedPayment.amount),
      currency: updatedPayment.currency,
      confirmedAt: now.toISOString(),
      idempotentReplay: false,
    };
  });

  return result;
}

export async function getStudentBookingReceipt(
  userId: string,
  bookingId: string
): Promise<StudentReceiptData> {
  const student = await getAuthenticatedStudentRecord(userId);

  const booking = await prisma.seatBooking.findUnique({
    where: { id: bookingId },
    include: paymentBookingInclude,
  });

  if (!booking) {
    throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
  }

  if (booking.studentId !== student.id) {
    throw new AppError("You do not have permission to view this receipt", 403, "FORBIDDEN");
  }

  const capturedPayment = booking.payments.find((p) => p.status === PaymentStatus.CAPTURED);
  if (booking.status !== BookingStatus.CONFIRMED || !capturedPayment) {
    throw new AppError(
      "Receipt is available only for confirmed and paid bookings",
      409,
      "RECEIPT_NOT_AVAILABLE"
    );
  }

  const quota = booking.seatQuota;
  const course = quota.course;
  const college = course.college;
  const meta = parseJsonMeta(capturedPayment.metadata);
  const feeFallback = computeQuotaFeeBreakdown(
    (quota as { bookingFee?: Prisma.Decimal | null }).bookingFee,
    course.bookingFee
  );
  const bookingFee =
    typeof meta.bookingFee === "number" ? meta.bookingFee : feeFallback.bookingFee;
  const convenienceFee =
    typeof meta.convenienceFee === "number"
      ? meta.convenienceFee
      : bookingFee > 0
        ? CONVENIENCE_FEE_INR
        : 0;
  const paymentMethod =
    typeof meta.paymentMethod === "string" ? meta.paymentMethod : null;

  return {
    receiptNumber: `RCPT-${booking.bookingCode}`,
    bookingId: booking.id,
    bookingReference: booking.bookingCode,
    bookingStatus: booking.status,
    studentId: student.id,
    studentName: student.user.fullName,
    collegeName: college.name,
    collegeLocation: `${college.city}, ${college.state}`,
    courseName: course.name,
    seatCategory: formatQuotaCategoryName(quota.quotaType),
    academicYear: quota.academicYear,
    seatCount: SEATS_PER_BOOKING,
    bookingFee,
    convenienceFee,
    totalPaid: Number(capturedPayment.amount),
    currency: "INR",
    paymentReference: capturedPayment.razorpayPaymentId ?? capturedPayment.id,
    paymentOrderId: capturedPayment.razorpayOrderId,
    paymentMethod,
    paymentDate: (capturedPayment.paidAt ?? capturedPayment.createdAt).toISOString(),
    pdfAvailable: true,
    pdfNote: "Append ?format=pdf to download this receipt as application/pdf.",
  };
}

export async function generateStudentReceiptPdfBuffer(
  userId: string,
  bookingId: string
): Promise<{
  filename: string;
  buffer: Buffer;
  receipt: StudentReceiptData;
}> {
  const receipt = await getStudentBookingReceipt(userId, bookingId);

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", (err: Error) => reject(err));

    doc.fontSize(20).font("Helvetica-Bold").text("SeatBlock", { align: "left" });
    doc.fontSize(12).font("Helvetica").text("Official Seat Booking Receipt", { align: "left" });
    doc.moveDown(0.75);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke("#CCCCCC");
    doc.moveDown(1);

    const rows: Array<[string, string]> = [
      ["Receipt Number", receipt.receiptNumber],
      ["Booking Reference", receipt.bookingReference],
      ["Booking Status", receipt.bookingStatus],
      ["Student Name", receipt.studentName],
      ["College Name", `${receipt.collegeName} (${receipt.collegeLocation})`],
      ["Course Name", receipt.courseName],
      [
        "Seat Category",
        receipt.academicYear ? `${receipt.seatCategory} (${receipt.academicYear})` : receipt.seatCategory,
      ],
      ["Seats Reserved", String(receipt.seatCount)],
      ["Booking Amount", `${receipt.currency} ${receipt.bookingFee.toFixed(2)}`],
      ["Convenience Fee", `${receipt.currency} ${receipt.convenienceFee.toFixed(2)}`],
      ["Total Paid", `${receipt.currency} ${receipt.totalPaid.toFixed(2)}`],
      ["Payment Method", receipt.paymentMethod ?? "Online"],
      ["Payment Reference", receipt.paymentReference],
      ["Payment Date", receipt.paymentDate],
    ];

    for (const [label, value] of rows) {
      doc.font("Helvetica-Bold").fontSize(10).text(`${label}:`, { continued: true, width: 170 });
      doc.font("Helvetica").fontSize(10).text(` ${value}`);
      doc.moveDown(0.35);
    }

    doc.moveDown(1);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke("#CCCCCC");
    doc.moveDown(0.75);
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#555555")
      .text(
        "This is a system-generated receipt based on verified booking and payment records in SeatBlock.",
        { align: "left" }
      );

    doc.end();
  });

  return {
    filename: `SeatBlock-Receipt-${receipt.bookingReference}.pdf`,
    buffer,
    receipt,
  };
}
