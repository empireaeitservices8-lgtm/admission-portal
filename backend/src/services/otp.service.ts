import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../config/database";
import { env } from "../config/env";
import { AppError } from "../utils/appError";

const OTP_BCRYPT_ROUNDS = 10;

export function generateOtp(): string {
  if (env.NODE_ENV === "production") {
    if (env.OTP_FIXED_VALUE) {
      throw new Error("Fixed OTP is forbidden in production");
    }
    return crypto.randomInt(1000, 10000).toString();
  }

  if (env.NODE_ENV === "development" || env.NODE_ENV === "test") {
    return env.OTP_FIXED_VALUE ?? "1234";
  }

  return crypto.randomInt(1000, 10000).toString();
}

export async function issueStudentOtp(phone: string): Promise<{
  otp: string;
  expiresInSeconds: number;
}> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - env.OTP_RESEND_WINDOW_MINUTES * 60 * 1000);

  const recentCount = await prisma.studentOtp.count({
    where: {
      phone,
      createdAt: { gte: windowStart },
    },
  });

  if (recentCount >= env.OTP_RESEND_LIMIT) {
    throw new AppError(
      "Too many OTP requests. Please wait before requesting another OTP.",
      429,
      "OTP_RATE_LIMITED"
    );
  }

  const otp = generateOtp();
  const otpHash = await bcrypt.hash(otp, OTP_BCRYPT_ROUNDS);
  const expiresInSeconds = env.OTP_EXPIRY_MINUTES * 60;
  const expiresAt = new Date(now.getTime() + expiresInSeconds * 1000);

  await prisma.$transaction([
    prisma.studentOtp.updateMany({
      where: { phone, usedAt: null },
      data: { usedAt: now },
    }),
    prisma.studentOtp.create({
      data: {
        phone,
        otpHash,
        attempts: 0,
        expiresAt,
      },
    }),
  ]);

  return {
    otp,
    expiresInSeconds,
  };
}

export type OtpVerificationFailureReason =
  | "OTP_NOT_FOUND"
  | "OTP_EXPIRED"
  | "TOO_MANY_ATTEMPTS"
  | "MISMATCH";

export async function verifyStudentOtp(
  phone: string,
  otp: string
): Promise<{ valid: true } | { valid: false; reason: OtpVerificationFailureReason }> {
  const record = await prisma.studentOtp.findFirst({
    where: { phone, usedAt: null },
    orderBy: { createdAt: "desc" },
  });

  if (!record) {
    return { valid: false, reason: "OTP_NOT_FOUND" };
  }

  const now = new Date();
  if (record.expiresAt < now) {
    await prisma.studentOtp.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: now },
    });
    return { valid: false, reason: "OTP_EXPIRED" };
  }

  if (record.attempts >= env.OTP_MAX_ATTEMPTS) {
    await prisma.studentOtp.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: now },
    });
    return { valid: false, reason: "TOO_MANY_ATTEMPTS" };
  }

  const isMatch = await bcrypt.compare(otp, record.otpHash);
  if (!isMatch) {
    const nextAttempts = record.attempts + 1;
    const exhausted = nextAttempts >= env.OTP_MAX_ATTEMPTS;

    await prisma.studentOtp.updateMany({
      where: { id: record.id, usedAt: null },
      data: {
        attempts: nextAttempts,
        ...(exhausted ? { usedAt: now } : {}),
      },
    });

    return {
      valid: false,
      reason: exhausted ? "TOO_MANY_ATTEMPTS" : "MISMATCH",
    };
  }

  // Atomic single-use claim to prevent concurrent verification reuse
  const claimed = await prisma.studentOtp.updateMany({
    where: { id: record.id, usedAt: null },
    data: { usedAt: now },
  });

  if (claimed.count === 0) {
    return { valid: false, reason: "OTP_NOT_FOUND" };
  }

  return { valid: true };
}
