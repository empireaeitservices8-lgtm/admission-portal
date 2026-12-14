import type { NextFunction, Request, Response } from "express";
import { UserRole } from "@prisma/client";
import { prisma } from "../config/database";
import { env } from "../config/env";
import { isAccessTokenBlacklisted } from "../config/redis";
import {
  verifyAccessToken,
  verifyStudentRegistrationToken,
} from "../services/token.service";
import { AppError } from "../utils/appError";

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError("Authorization token required", 401, "UNAUTHORIZED");
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError("Authorization token required", 401, "UNAUTHORIZED");
    }

    const payload = verifyAccessToken(token);

    if (await isAccessTokenBlacklisted(payload.jti)) {
      throw new AppError("Token has been revoked", 401, "TOKEN_REVOKED");
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        managedColleges: { select: { id: true } },
        consultancyStaff: {
          where: { isActive: true },
          select: {
            consultancyId: true,
            consultancy: { select: { isActive: true } },
          },
          take: 1,
        },
        studentProfile: { select: { id: true } },
      },
    });

    if (!user) {
      throw new AppError("User account not found", 401, "UNAUTHORIZED");
    }

    if (!user.isActive) {
      throw new AppError("Account is inactive or pending approval", 403, "ACCOUNT_INACTIVE");
    }

    if (
      !env.CONSULTANCY_ENABLED &&
      (user.role === UserRole.CONSULTANCY_ADMIN || user.role === UserRole.CONSULTANCY_STAFF)
    ) {
      throw new AppError(
        "Consultancy features are currently disabled",
        403,
        "CONSULTANCY_DISABLED"
      );
    }

    if (
      (user.role === UserRole.CONSULTANCY_ADMIN || user.role === UserRole.CONSULTANCY_STAFF) &&
      user.consultancyStaff[0]?.consultancy &&
      !user.consultancyStaff[0].consultancy.isActive
    ) {
      throw new AppError(
        "Your consultancy is currently suspended or pending approval",
        403,
        "CONSULTANCY_INACTIVE"
      );
    }

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      tokenJti: payload.jti,
      tokenExp: payload.exp,
      collegeIds: user.managedColleges.map((c) => c.id),
      consultancyId: user.consultancyStaff[0]?.consultancyId ?? null,
      studentId: user.studentProfile?.id ?? null,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function authenticateStudentRegistration(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError("Registration token required", 401, "UNAUTHORIZED");
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError("Registration token required", 401, "UNAUTHORIZED");
    }

    const payload = verifyStudentRegistrationToken(token);
    req.registrationPhone = payload.phone;
    next();
  } catch (err) {
    next(err);
  }
}

export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError("Authentication required", 401, "UNAUTHORIZED"));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          "You do not have permission to perform this action",
          403,
          "FORBIDDEN"
        )
      );
      return;
    }

    next();
  };
}

export function requireCollegeAccess(paramName = "collegeId") {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError("Authentication required", 401, "UNAUTHORIZED"));
      return;
    }

    if (req.user.role === UserRole.SUPER_ADMIN) {
      next();
      return;
    }

    if (req.user.role !== UserRole.COLLEGE_ADMIN) {
      next(new AppError("College admin access required", 403, "FORBIDDEN"));
      return;
    }

    const rawCollegeParam = req.params[paramName];
    const targetCollegeId =
      (Array.isArray(rawCollegeParam) ? rawCollegeParam[0] : rawCollegeParam) ??
      (req.query[paramName] as string | undefined) ??
      (req.body?.[paramName] as string | undefined);

    if (!targetCollegeId || !req.user.collegeIds.includes(targetCollegeId)) {
      next(
        new AppError(
          "You can only access your assigned college resources",
          403,
          "COLLEGE_SCOPE_FORBIDDEN"
        )
      );
      return;
    }

    next();
  };
}

export function requireConsultancyAccess(paramName = "consultancyId") {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError("Authentication required", 401, "UNAUTHORIZED"));
      return;
    }

    if (req.user.role === UserRole.SUPER_ADMIN) {
      next();
      return;
    }

    if (
      req.user.role !== UserRole.CONSULTANCY_ADMIN &&
      req.user.role !== UserRole.CONSULTANCY_STAFF
    ) {
      next(new AppError("Consultancy access required", 403, "FORBIDDEN"));
      return;
    }

    const rawConsultancyParam = req.params[paramName];
    const targetConsultancyId =
      (Array.isArray(rawConsultancyParam) ? rawConsultancyParam[0] : rawConsultancyParam) ??
      (req.query[paramName] as string | undefined) ??
      (req.body?.[paramName] as string | undefined);

    if (
      targetConsultancyId &&
      req.user.consultancyId !== targetConsultancyId
    ) {
      next(
        new AppError(
          "You can only access your own consultancy resources",
          403,
          "CONSULTANCY_SCOPE_FORBIDDEN"
        )
      );
      return;
    }

    if (!req.user.consultancyId) {
      next(
        new AppError(
          "No active consultancy associated with this account",
          403,
          "CONSULTANCY_SCOPE_FORBIDDEN"
        )
      );
      return;
    }

    next();
  };
}

export function requireSelfOrRoles(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError("Authentication required", 401, "UNAUTHORIZED"));
      return;
    }

    const targetUserId = req.params.id;
    if (targetUserId === req.user.id || roles.includes(req.user.role)) {
      next();
      return;
    }

    next(
      new AppError(
        "You do not have permission to access this user resource",
        403,
        "FORBIDDEN"
      )
    );
  };
}
