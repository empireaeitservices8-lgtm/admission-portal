import crypto from "node:crypto";
import jwt, { type SignOptions } from "jsonwebtoken";
import type { UserRole } from "@prisma/client";
import { env } from "../config/env";
import { prisma } from "../config/database";
import { AppError } from "../utils/appError";
import { hashToken } from "./password.service";
import type {
  JwtAccessPayload,
  JwtRefreshPayload,
  JwtStudentRegistrationPayload,
} from "../types/auth.types";

function parseDurationToMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration.trim());
  if (!match) {
    return 7 * 24 * 60 * 60 * 1000;
  }
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * (multipliers[unit ?? "d"] ?? 86400000);
}

export function signAccessToken(user: {
  id: string;
  email: string | null;
  role: UserRole;
}): { token: string; jti: string; expiresIn: string } {
  const jti = crypto.randomUUID();
  const payload: JwtAccessPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    jti,
    type: "access",
  };
  const token = jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
  });
  return { token, jti, expiresIn: env.JWT_EXPIRES_IN };
}

export function signRefreshToken(userId: string): {
  token: string;
  jti: string;
  expiresAt: Date;
} {
  const jti = crypto.randomUUID();
  const payload: JwtRefreshPayload = {
    sub: userId,
    jti,
    type: "refresh",
  };
  const token = jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions["expiresIn"],
  });
  const expiresAt = new Date(Date.now() + parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN));
  return { token, jti, expiresAt };
}

export function verifyAccessToken(token: string): JwtAccessPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtAccessPayload;
    if (decoded.type !== "access" || !decoded.sub || !decoded.jti) {
      throw new AppError("Invalid access token", 401, "INVALID_TOKEN");
    }
    return decoded;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError("Access token expired", 401, "TOKEN_EXPIRED");
    }
    throw new AppError("Invalid access token", 401, "INVALID_TOKEN");
  }
}

export function verifyRefreshToken(token: string): JwtRefreshPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtRefreshPayload;
    if (decoded.type !== "refresh" || !decoded.sub || !decoded.jti) {
      throw new AppError("Invalid refresh token", 401, "INVALID_REFRESH_TOKEN");
    }
    return decoded;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError("Refresh token expired", 401, "REFRESH_TOKEN_EXPIRED");
    }
    throw new AppError("Invalid refresh token", 401, "INVALID_REFRESH_TOKEN");
  }
}

export function signStudentRegistrationToken(phone: string): {
  token: string;
  expiresIn: string;
} {
  const jti = crypto.randomUUID();
  const payload: JwtStudentRegistrationPayload = {
    phone,
    purpose: "student_registration",
    jti,
    type: "registration",
  };
  const expiresIn = "15m";
  const token = jwt.sign(payload, env.JWT_SECRET, { expiresIn });
  return { token, expiresIn };
}

export function verifyStudentRegistrationToken(token: string): JwtStudentRegistrationPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtStudentRegistrationPayload;
    if (
      decoded.type !== "registration" ||
      decoded.purpose !== "student_registration" ||
      !decoded.phone ||
      !decoded.jti
    ) {
      throw new AppError("Invalid registration token", 401, "INVALID_REGISTRATION_TOKEN");
    }
    return decoded;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      "Invalid or expired registration token",
      401,
      "INVALID_REGISTRATION_TOKEN"
    );
  }
}

export async function issueTokenPair(user: {
  id: string;
  email: string | null;
  role: UserRole;
}) {
  const access = signAccessToken(user);
  const refresh = signRefreshToken(user.id);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refresh.token),
      expiresAt: refresh.expiresAt,
    },
  });

  return {
    accessToken: access.token,
    refreshToken: refresh.token,
    expiresIn: access.expiresIn,
  };
}

export async function rotateRefreshToken(rawRefreshToken: string) {
  const decoded = verifyRefreshToken(rawRefreshToken);
  const tokenHash = hashToken(rawRefreshToken);

  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: {
      user: true,
    },
  });

  if (!existing) {
    throw new AppError("Refresh token not recognized", 401, "INVALID_REFRESH_TOKEN");
  }

  // Reuse detection: if a previously revoked refresh token is presented, revoke all user sessions
  if (existing.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { userId: existing.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new AppError(
      "Refresh token reuse detected. All sessions have been revoked.",
      401,
      "TOKEN_REUSE_DETECTED"
    );
  }

  if (existing.expiresAt < new Date()) {
    await prisma.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });
    throw new AppError("Refresh token expired", 401, "REFRESH_TOKEN_EXPIRED");
  }

  if (!existing.user.isActive || existing.user.id !== decoded.sub) {
    throw new AppError("Account is inactive or token mismatch", 403, "ACCOUNT_INACTIVE");
  }

  const access = signAccessToken(existing.user);
  const nextRefresh = signRefreshToken(existing.user.id);

  await prisma.$transaction([
    prisma.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    }),
    prisma.refreshToken.create({
      data: {
        userId: existing.user.id,
        tokenHash: hashToken(nextRefresh.token),
        expiresAt: nextRefresh.expiresAt,
      },
    }),
  ]);

  return {
    user: existing.user,
    accessToken: access.token,
    refreshToken: nextRefresh.token,
    expiresIn: access.expiresIn,
  };
}

export async function revokeRefreshToken(rawRefreshToken: string): Promise<void> {
  const tokenHash = hashToken(rawRefreshToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllUserRefreshTokens(userId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

