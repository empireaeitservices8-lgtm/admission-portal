import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "../config/database";
import { env } from "../config/env";
import { blacklistAccessToken } from "../config/redis";
import { AppError } from "../utils/appError";
import {
  generateSecureToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "./password.service";
import { issueStudentOtp, verifyStudentOtp } from "./otp.service";
import {
  issueTokenPair,
  revokeAllUserRefreshTokens,
  revokeRefreshToken,
  rotateRefreshToken,
  signStudentRegistrationToken,
} from "./token.service";

function normalizePhone(phone: string): string {
  return phone.replace(/[\s()-]/g, "").trim();
}

function buildPhoneLookupCandidates(rawPhone: string): string[] {
  const trimmed = rawPhone.trim();
  const normalized = normalizePhone(rawPhone);
  const candidates = new Set<string>();
  if (normalized) candidates.add(normalized);
  if (trimmed) candidates.add(trimmed);

  // Match 10-digit vs +91/91-prefixed existing records cleanly without false positives
  if (/^\d{10}$/.test(normalized)) {
    candidates.add(`+91${normalized}`);
    candidates.add(`91${normalized}`);
  } else {
    const inMatch = normalized.match(/^\+?91(\d{10})$/);
    if (inMatch) {
      if (inMatch[1] !== undefined) {
        candidates.add(inMatch[1]);
      }
      candidates.add(`+91${inMatch[1]}`);
      candidates.add(`91${inMatch[1]}`);
    }
  }

  return Array.from(candidates);
}
function sanitizeUser(user: {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  emailVerified: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  managedColleges?: Array<{ id: string; name: string; code: string }>;
  consultancyStaff?: Array<{
    id: string;
    designation: string;
    isActive: boolean;
    consultancy: { id: string; name: string; code: string; isActive: boolean };
  }>;
  studentProfile?: {
    id: string;
    state?: string | null;
    district?: string | null;
    preferredCourse?: string | null;
  } | null;
}) {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    emailVerified: user.emailVerified,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    college: user.managedColleges?.[0] ?? null,
    consultancy: user.consultancyStaff?.[0]?.consultancy ?? null,
    designation: user.consultancyStaff?.[0]?.designation ?? null,
    studentId: user.studentProfile?.id ?? null,
    state: user.studentProfile?.state ?? null,
    district: user.studentProfile?.district ?? null,
    preferredCourse: user.studentProfile?.preferredCourse ?? null,
  };
}

export async function registerStudent(
  verifiedPhone: string,
  input: {
    fullName: string;
    email?: string;
    password?: string;
    state?: string;
    district?: string;
    preferredCourse?: string;
    termsAccepted?: boolean;
    dateOfBirth?: string;
    gender?: string;
    category?: string;
    guardianName?: string;
    guardianPhone?: string;
    address?: string;
  }
) {
  const email = input.email?.trim().toLowerCase() || undefined;
  const phone = normalizePhone(verifiedPhone);
  const phoneCandidates = verifiedPhone ? buildPhoneLookupCandidates(verifiedPhone) : [];

  if (!phone) {
    throw new AppError("Verified phone number is required", 400, "MISSING_CREDENTIALS");
  }

  if (phoneCandidates.length > 0) {
    const existingPhone = await prisma.user.findFirst({
      where: {
        OR: phoneCandidates.map((candidate) => ({ phone: candidate })),
      },
      select: { id: true },
    });
    if (existingPhone) {
      throw new AppError(
        "This mobile number is already registered. Please log in.",
        409,
        "PHONE_ALREADY_REGISTERED"
      );
    }
  }

  if (email) {
    const existingEmail = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingEmail) {
      throw new AppError(
        "This email address is already registered.",
        409,
        "EMAIL_ALREADY_REGISTERED"
      );
    }
  }

  const passwordHash = input.password ? await hashPassword(input.password) : null;

  let user;
  try {
    user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: email ?? null,
          phone,
          passwordHash,
          fullName: input.fullName,
          role: UserRole.STUDENT,
          isActive: true,
        },
      });

      await tx.student.create({
        data: {
          userId: createdUser.id,
          state: input.state ?? null,
          district: input.district ?? null,
          preferredCourse: input.preferredCourse ?? null,
          termsAcceptedAt: input.termsAccepted ? new Date() : null,
          dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
          gender: input.gender ?? null,
          category: input.category ?? null,
          guardianName: input.guardianName ?? null,
          guardianPhone: input.guardianPhone ?? null,
          address: input.address ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: createdUser.id,
          action: "STUDENT_REGISTERED",
          entityType: "User",
          entityId: createdUser.id,
        },
      });

      return tx.user.findUniqueOrThrow({
        where: { id: createdUser.id },
        include: {
          studentProfile: {
            select: { id: true, state: true, district: true, preferredCourse: true },
          },
        },
      });
    });
  } catch (err) {
    const isP2002 =
      (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") ||
      (typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: unknown }).code === "P2002");

    if (isP2002) {
      const metaBlob = `${JSON.stringify((err as { meta?: unknown }).meta ?? "")} ${
        err instanceof Error ? err.message : ""
      }`.toLowerCase();

      if (metaBlob.includes("phone") && !metaBlob.includes("email")) {
        throw new AppError(
          "This mobile number is already registered. Please log in.",
          409,
          "PHONE_ALREADY_REGISTERED"
        );
      }
      if (metaBlob.includes("email") && !metaBlob.includes("phone")) {
        throw new AppError(
          "This email address is already registered.",
          409,
          "EMAIL_ALREADY_REGISTERED"
        );
      }

      if (phoneCandidates.length > 0 && typeof prisma.user?.findFirst === "function") {
        const dupPhone = await prisma.user.findFirst({
          where: { OR: phoneCandidates.map((candidate) => ({ phone: candidate })) },
          select: { id: true },
        });
        if (dupPhone) {
          throw new AppError(
            "This mobile number is already registered. Please log in.",
            409,
            "PHONE_ALREADY_REGISTERED"
          );
        }
      }

      if (email && typeof prisma.user?.findUnique === "function") {
        const dupEmail = await prisma.user.findUnique({
          where: { email },
          select: { id: true },
        });
        if (dupEmail) {
          throw new AppError(
            "This email address is already registered.",
            409,
            "EMAIL_ALREADY_REGISTERED"
          );
        }
      }

      throw new AppError(
        phone
          ? "This mobile number is already registered. Please log in."
          : "This email address is already registered.",
        409,
        phone ? "PHONE_ALREADY_REGISTERED" : "EMAIL_ALREADY_REGISTERED"
      );
    }

    throw err;
  }

  const tokens = await issueTokenPair(user);

  return {
    phone,
    token: tokens.accessToken,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresIn: tokens.expiresIn,
  };
}

export async function registerConsultancy(input: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  consultancyName: string;
  consultancyCode: string;
  registrationNo: string;
  consultancyEmail?: string;
  consultancyPhone?: string;
  city: string;
  state: string;
}) {
  const consultancyEmail = input.consultancyEmail ?? input.email;
  const consultancyPhone = input.consultancyPhone ?? input.phone;

  const [existingUser, existingConsultancy] = await Promise.all([
    prisma.user.findFirst({
      where: {
        OR: [{ email: input.email }, { phone: input.phone }],
      },
    }),
    prisma.consultancy.findFirst({
      where: {
        OR: [
          { code: input.consultancyCode.toUpperCase() },
          { email: consultancyEmail },
          ...(input.registrationNo ? [{ registrationNo: input.registrationNo }] : []),
        ],
      },
    }),
  ]);

  if (existingUser) {
    throw new AppError(
      "A user with this email or phone already exists",
      409,
      "USER_EXISTS"
    );
  }
  if (existingConsultancy) {
    throw new AppError(
      "A consultancy with this code, email, or registration number already exists",
      409,
      "CONSULTANCY_EXISTS"
    );
  }

  const passwordHash = await hashPassword(input.password);

  const result = await prisma.$transaction(async (tx) => {
    // Consultancy accounts remain pending (isActive: false) until Super Admin approval
    const user = await tx.user.create({
      data: {
        email: input.email,
        phone: input.phone,
        passwordHash,
        fullName: input.fullName,
        role: UserRole.CONSULTANCY_ADMIN,
        isActive: false,
      },
    });

    const consultancy = await tx.consultancy.create({
      data: {
        name: input.consultancyName,
        code: input.consultancyCode.toUpperCase(),
        registrationNo: input.registrationNo ?? null,
        email: consultancyEmail,
        phone: consultancyPhone,
        city: input.city,
        state: input.state,
        isActive: false,
      },
    });

    await tx.consultancyStaff.create({
      data: {
        consultancyId: consultancy.id,
        userId: user.id,
        designation: "Consultancy Admin",
        isActive: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "CONSULTANCY_REGISTRATION_SUBMITTED",
        entityType: "Consultancy",
        entityId: consultancy.id,
      },
    });

    return { user, consultancy };
  });

  return {
    status: "PENDING_APPROVAL",
    message: "Consultancy registration submitted and is pending Super Admin approval",
    user: {
      id: result.user.id,
      email: result.user.email,
      fullName: result.user.fullName,
      role: result.user.role,
      isActive: result.user.isActive,
    },
    consultancy: {
      id: result.consultancy.id,
      name: result.consultancy.name,
      code: result.consultancy.code,
      isActive: result.consultancy.isActive,
    },
  };
}

export async function registerCollege(input: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  collegeName: string;
  collegeCode?: string;
  city: string;
  state: string;
  country?: string;
  accreditation?: string;
  website?: string;
}) {
  const generatedCode = (() => {
    const prefix = input.collegeName
      .replace(/[^a-zA-Z0-9\s]/g, "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 3)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("");
    const cityPart = input.city
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 3)
      .toUpperCase();
    const suffix = String(Date.now() % 10000).padStart(4, "0");
    return `${prefix || "COL"}-${cityPart || "IND"}-${suffix}`.slice(0, 50);
  })();

  const code = (input.collegeCode?.trim() || generatedCode).toUpperCase();

  const [existingUser, existingCollege] = await Promise.all([
    prisma.user.findFirst({
      where: {
        OR: [{ email: input.email }, { phone: input.phone }],
      },
    }),
    prisma.college.findUnique({
      where: { code },
    }),
  ]);

  if (existingUser) {
    throw new AppError(
      "A user with this email or phone already exists",
      409,
      "USER_EXISTS"
    );
  }
  if (existingCollege) {
    throw new AppError(
      `A college with code ${code} already exists`,
      409,
      "COLLEGE_EXISTS"
    );
  }

  const passwordHash = await hashPassword(input.password);

  const result = await prisma.$transaction(async (tx) => {
    // College accounts remain pending (isActive: false) until Super Admin approval
    const user = await tx.user.create({
      data: {
        email: input.email,
        phone: input.phone,
        passwordHash,
        fullName: input.fullName,
        role: UserRole.COLLEGE_ADMIN,
        isActive: false,
      },
    });

    const college = await tx.college.create({
      data: {
        name: input.collegeName,
        code,
        city: input.city,
        state: input.state,
        country: input.country?.trim() || "India",
        accreditation: input.accreditation?.trim() || null,
        website: input.website?.trim() || null,
        isActive: false,
        adminUserId: user.id,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "COLLEGE_REGISTRATION_SUBMITTED",
        entityType: "College",
        entityId: college.id,
      },
    });

    return { user, college };
  });

  return {
    status: "PENDING_APPROVAL",
    message: "College registration submitted and is pending Super Admin approval",
    user: {
      id: result.user.id,
      email: result.user.email,
      fullName: result.user.fullName,
      role: result.user.role,
      isActive: result.user.isActive,
    },
    college: {
      id: result.college.id,
      name: result.college.name,
      code: result.college.code,
      isActive: result.college.isActive,
    },
  };
}

export async function login(
  input: { email: string; password: string; role?: UserRole },
  expectedRoles?: UserRole[]
) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: {
      managedColleges: { select: { id: true, name: true, code: true, isActive: true } },
      consultancyStaff: {
        where: { isActive: true },
        include: {
          consultancy: { select: { id: true, name: true, code: true, isActive: true } },
        },
        take: 1,
      },
      studentProfile: { select: { id: true } },
    },
  });

  if (!user || !user.passwordHash) {
    throw new AppError("Invalid email or password", 401, "INVALID_CREDENTIALS");
  }

  const passwordMatches = await verifyPassword(input.password, user.passwordHash);
  if (!passwordMatches) {
    throw new AppError("Invalid email or password", 401, "INVALID_CREDENTIALS");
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

  const allowedRoles = expectedRoles ?? (input.role ? [input.role] : undefined);
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    throw new AppError(
      "This account does not have access to the selected login portal",
      403,
      "ROLE_MISMATCH"
    );
  }

  if (!user.isActive) {
    if (
      (user.role === UserRole.CONSULTANCY_ADMIN || user.role === UserRole.CONSULTANCY_STAFF) &&
      user.consultancyStaff[0]?.consultancy.isActive === false
    ) {
      throw new AppError(
        user.role === UserRole.CONSULTANCY_ADMIN && !user.lastLoginAt
          ? "Your consultancy account is pending Super Admin approval"
          : "Your consultancy has been suspended or is pending Super Admin approval",
        403,
        user.role === UserRole.CONSULTANCY_ADMIN && !user.lastLoginAt
          ? "PENDING_APPROVAL"
          : "CONSULTANCY_INACTIVE"
      );
    }
    if (
      user.role === UserRole.COLLEGE_ADMIN &&
      user.managedColleges[0]?.isActive === false
    ) {
      throw new AppError(
        "Your college account is pending Super Admin approval",
        403,
        "PENDING_APPROVAL"
      );
    }
    throw new AppError("Your account has been deactivated", 403, "ACCOUNT_INACTIVE");
  }

  if (
    user.role === UserRole.COLLEGE_ADMIN &&
    user.managedColleges[0] &&
    !user.managedColleges[0].isActive
  ) {
    throw new AppError(
      "Your college is currently inactive or pending approval",
      403,
      "COLLEGE_INACTIVE"
    );
  }

  if (
    (user.role === UserRole.CONSULTANCY_ADMIN || user.role === UserRole.CONSULTANCY_STAFF) &&
    user.consultancyStaff[0]?.consultancy &&
    !user.consultancyStaff[0].consultancy.isActive
  ) {
    throw new AppError(
      "Your consultancy is currently inactive or pending approval",
      403,
      "CONSULTANCY_INACTIVE"
    );
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const tokens = await issueTokenPair(user);

  return {
    user: sanitizeUser(user),
    ...tokens,
  };
}

export async function requestStudentOtpLogin(input: { phone: string }) {
  const normalizedPhone = normalizePhone(input.phone);
  const user = await prisma.user.findFirst({
    where: {
      role: UserRole.STUDENT,
      OR: [
        { phone: normalizedPhone },
        ...(input.phone !== normalizedPhone ? [{ phone: input.phone }] : []),
      ],
    },
  });

  if (user && !user.isActive) {
    throw new AppError("Your account has been deactivated", 403, "ACCOUNT_INACTIVE");
  }

  if (env.NODE_ENV === "production") {
    throw new AppError(
      "SMS provider is not configured for production OTP delivery",
      503,
      "SMS_NOT_CONFIGURED"
    );
  }

  const { otp, expiresInSeconds } = await issueStudentOtp(normalizedPhone);

  if (user) {
    await prisma.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "STUDENT_OTP_REQUESTED",
        entityType: "User",
        entityId: user.id,
        metadata: { channel: "SMS" },
      },
    });
  }

  return {
    phone: normalizedPhone,
    expiresIn: expiresInSeconds,
    developmentOtp: otp,
  };
}

export async function verifyStudentOtpLogin(input: { phone: string; otp: string }) {
  const normalizedPhone = normalizePhone(input.phone);
  const verification = await verifyStudentOtp(normalizedPhone, input.otp);

  if (!verification.valid) {
    if (verification.reason === "TOO_MANY_ATTEMPTS") {
      throw new AppError("Maximum OTP attempts exceeded.", 429, "OTP_ATTEMPTS_EXCEEDED");
    }
    if (verification.reason === "OTP_EXPIRED") {
      throw new AppError(
        "OTP has expired. Please request a new OTP.",
        400,
        "OTP_EXPIRED"
      );
    }
    if (verification.reason === "OTP_NOT_FOUND") {
      throw new AppError(
        "OTP not found. Please request a new OTP.",
        400,
        "OTP_NOT_FOUND"
      );
    }
    throw new AppError(
      "Invalid OTP. Please enter the correct OTP.",
      400,
      "INVALID_OTP"
    );
  }

  const user = await prisma.user.findFirst({
    where: {
      role: UserRole.STUDENT,
      OR: [
        { phone: normalizedPhone },
        ...(input.phone !== normalizedPhone ? [{ phone: input.phone }] : []),
      ],
    },
    include: {
      managedColleges: { select: { id: true, name: true, code: true, isActive: true } },
      consultancyStaff: {
        where: { isActive: true },
        include: {
          consultancy: { select: { id: true, name: true, code: true, isActive: true } },
        },
        take: 1,
      },
      studentProfile: {
        select: { id: true, state: true, district: true, preferredCourse: true },
      },
    },
  });

  if (!user || !user.studentProfile) {
    const regToken = signStudentRegistrationToken(normalizedPhone);
    return {
      isRegister: false,
      message: "OTP verified successfully. Please complete registration.",
      data: {
        phone: normalizedPhone,
        token: regToken.token,
      },
    };
  }

  if (!user.isActive) {
    throw new AppError("Your account has been deactivated", 403, "ACCOUNT_INACTIVE");
  }

  const updatedUser = await prisma.user.update({
    where: { id: user.id },
    data: {
      lastLoginAt: new Date(),
    },
    include: {
      managedColleges: { select: { id: true, name: true, code: true, isActive: true } },
      consultancyStaff: {
        where: { isActive: true },
        include: {
          consultancy: { select: { id: true, name: true, code: true, isActive: true } },
        },
        take: 1,
      },
      studentProfile: {
        select: { id: true, state: true, district: true, preferredCourse: true },
      },
    },
  });

  await prisma.auditLog.create({
    data: {
      actorUserId: user.id,
      action: "STUDENT_OTP_LOGIN",
      entityType: "User",
      entityId: user.id,
    },
  });

  const tokens = await issueTokenPair(updatedUser);

  return {
    isRegister: true,
    message: "OTP verified successfully",
    data: {
      phone: normalizedPhone,
      token: tokens.accessToken,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
    },
  };
}

export async function refreshSession(rawRefreshToken: string) {
  const rotated = await rotateRefreshToken(rawRefreshToken);

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: rotated.user.id },
    include: {
      managedColleges: { select: { id: true, name: true, code: true, isActive: true } },
      consultancyStaff: {
        where: { isActive: true },
        include: {
          consultancy: { select: { id: true, name: true, code: true, isActive: true } },
        },
        take: 1,
      },
      studentProfile: { select: { id: true } },
    },
  });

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

  return {
    user: sanitizeUser(user),
    accessToken: rotated.accessToken,
    refreshToken: rotated.refreshToken,
    expiresIn: rotated.expiresIn,
  };
}

export async function logout(params: {
  userId?: string;
  tokenJti?: string;
  tokenExp?: number;
  refreshToken?: string;
}) {
  if (params.refreshToken) {
    await revokeRefreshToken(params.refreshToken);
  } else if (params.userId) {
    await revokeAllUserRefreshTokens(params.userId);
  }

  if (params.tokenJti && params.tokenExp) {
    const ttlSeconds = Math.max(0, params.tokenExp - Math.floor(Date.now() / 1000));
    await blacklistAccessToken(params.tokenJti, ttlSeconds);
  }

  return { loggedOut: true };
}

export async function forgotPassword(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !user.isActive) {
    return {
      message: "If an active account exists with that email, a reset link has been issued.",
    };
  }

  const rawToken = generateSecureToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(
    Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000
  );

  await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorUserId: user.id,
      action: "PASSWORD_RESET_REQUESTED",
      entityType: "User",
      entityId: user.id,
    },
  });

  return {
    message: "If an active account exists with that email, a reset link has been issued.",
    ...(env.NODE_ENV !== "production" ? { resetToken: rawToken } : {}),
  };
}

export async function resetPassword(input: { token: string; newPassword: string }) {
  const tokenHash = hashToken(input.token);

  const resetRecord = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt < new Date()) {
    throw new AppError("Invalid or expired password reset token", 400, "INVALID_RESET_TOKEN");
  }

  const passwordHash = await hashPassword(input.newPassword);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: resetRecord.userId },
      data: { passwordHash },
    }),
    prisma.passwordResetToken.update({
      where: { id: resetRecord.id },
      data: { usedAt: new Date() },
    }),
    prisma.refreshToken.updateMany({
      where: { userId: resetRecord.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: resetRecord.userId,
        action: "PASSWORD_RESET_COMPLETED",
        entityType: "User",
        entityId: resetRecord.userId,
      },
    }),
  ]);

  return { message: "Password has been reset successfully" };
}

export async function changePassword(
  userId: string,
  input: { currentPassword: string; newPassword: string }
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError("User not found", 404, "USER_NOT_FOUND");
  }

  if (!user.passwordHash) {
    throw new AppError("Password login is not configured for this account", 400, "PASSWORD_NOT_SET");
  }

  const matches = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!matches) {
    throw new AppError("Current password is incorrect", 400, "INVALID_CURRENT_PASSWORD");
  }

  const passwordHash = await hashPassword(input.newPassword);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    }),
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: userId,
        action: "PASSWORD_CHANGED",
        entityType: "User",
        entityId: userId,
      },
    }),
  ]);

  return { message: "Password updated successfully" };
}

export async function getCurrentUser(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      managedColleges: { select: { id: true, name: true, code: true, isActive: true } },
      consultancyStaff: {
        where: { isActive: true },
        include: {
          consultancy: { select: { id: true, name: true, code: true, isActive: true } },
        },
        take: 1,
      },
      studentProfile: {
        select: { id: true, state: true, district: true, preferredCourse: true },
      },
    },
  });

  if (!user) {
    throw new AppError("User not found", 404, "USER_NOT_FOUND");
  }

  return sanitizeUser(user);
}

export async function updateProfile(
  userId: string,
  input: {
    fullName?: string;
    phone?: string | null;
    email?: string | null;
    state?: string | null;
    district?: string | null;
    preferredCourse?: string | null;
  }
) {
  const normalizedPhone =
    input.phone === undefined
      ? undefined
      : input.phone === null
        ? null
        : normalizePhone(input.phone);

  if (normalizedPhone) {
    const existing = await prisma.user.findFirst({
      where: { phone: normalizedPhone, NOT: { id: userId } },
    });
    if (existing) {
      throw new AppError("Phone number is already in use", 409, "PHONE_EXISTS");
    }
  }

  const normalizedEmail =
    input.email === undefined
      ? undefined
      : input.email === null
        ? null
        : input.email.trim().toLowerCase();

  if (normalizedEmail) {
    const existingEmail = await prisma.user.findFirst({
      where: { email: normalizedEmail, NOT: { id: userId } },
    });
    if (existingEmail) {
      throw new AppError("Email is already in use", 409, "EMAIL_EXISTS");
    }
  }

  const hasStudentFields =
    input.state !== undefined ||
    input.district !== undefined ||
    input.preferredCourse !== undefined;

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
      ...(normalizedPhone !== undefined ? { phone: normalizedPhone } : {}),
      ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
      ...(hasStudentFields
        ? {
            studentProfile: {
              update: {
                ...(input.state !== undefined ? { state: input.state } : {}),
                ...(input.district !== undefined ? { district: input.district } : {}),
                ...(input.preferredCourse !== undefined
                  ? { preferredCourse: input.preferredCourse }
                  : {}),
              },
            },
          }
        : {}),
    },
    include: {
      managedColleges: { select: { id: true, name: true, code: true, isActive: true } },
      consultancyStaff: {
        where: { isActive: true },
        include: {
          consultancy: { select: { id: true, name: true, code: true, isActive: true } },
        },
        take: 1,
      },
      studentProfile: {
        select: { id: true, state: true, district: true, preferredCourse: true },
      },
    },
  });

  return sanitizeUser(updated);
}

