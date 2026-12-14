import { afterEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { UserRole } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "../../src/config/database";
import {
  registerStudent,
  requestStudentOtpLogin,
  verifyStudentOtpLogin,
} from "../../src/services/auth.service";
import {
  registerStudentSchema,
  studentOtpVerifySchema,
} from "../../src/validators/auth.validator";
import {
  generateSecureToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "../../src/services/password.service";
import {
  signAccessToken,
  signRefreshToken,
  signStudentRegistrationToken,
  verifyAccessToken,
  verifyRefreshToken,
  verifyStudentRegistrationToken,
} from "../../src/services/token.service";
import { issueStudentOtp, verifyStudentOtp } from "../../src/services/otp.service";
import {
  authorize,
  requireCollegeAccess,
  requireConsultancyAccess,
  requireSelfOrRoles,
} from "../../src/middlewares/auth.middleware";
import type { AuthenticatedUser } from "../../src/types/auth.types";
import { AppError } from "../../src/utils/appError";

function makeMockUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    id: "user_1",
    email: "test@seatblock.edu",
    fullName: "Test User",
    phone: null,
    role: UserRole.STUDENT,
    isActive: true,
    emailVerified: true,
    tokenJti: "jti_1",
    collegeIds: [],
    consultancyId: null,
    studentId: null,
    ...overrides,
  };
}

function runMiddleware(
  mw: (req: Request, res: Response, next: NextFunction) => void,
  req: Partial<Request>
): unknown {
  let capturedErr: unknown = null;
  mw(req as Request, {} as Response, (err?: unknown) => {
    capturedErr = err ?? null;
  });
  return capturedErr;
}

describe("Password & Token Services", () => {
  it("hashes and verifies passwords securely", async () => {
    const hash = await hashPassword("StrongPass@123");
    assert.notEqual(hash, "StrongPass@123");
    assert.equal(await verifyPassword("StrongPass@123", hash), true);
    assert.equal(await verifyPassword("WrongPass@123", hash), false);
  });

  it("generates and hashes opaque tokens deterministically", () => {
    const token = generateSecureToken(24);
    assert.equal(token.length, 48);
    assert.equal(hashToken(token), hashToken(token));
    assert.notEqual(hashToken(token), token);
  });

  it("signs and verifies access & refresh JWTs", () => {
    const access = signAccessToken({
      id: "u_123",
      email: "admin@seatblock.edu",
      role: UserRole.SUPER_ADMIN,
    });
    const decodedAccess = verifyAccessToken(access.token);
    assert.equal(decodedAccess.sub, "u_123");
    assert.equal(decodedAccess.role, UserRole.SUPER_ADMIN);
    assert.equal(decodedAccess.type, "access");

    const refresh = signRefreshToken("u_123");
    const decodedRefresh = verifyRefreshToken(refresh.token);
    assert.equal(decodedRefresh.sub, "u_123");
    assert.equal(decodedRefresh.type, "refresh");
  });

  it("rejects refresh token passed as access token", () => {
    const refresh = signRefreshToken("u_123");
    assert.throws(() => verifyAccessToken(refresh.token), AppError);
  });

  it("rejects student_registration JWT on access token verification", () => {
    const reg = signStudentRegistrationToken("9876543210");
    const decoded = verifyStudentRegistrationToken(reg.token);
    assert.equal(decoded.purpose, "student_registration");
    assert.equal(decoded.phone, "9876543210");
    assert.throws(() => verifyAccessToken(reg.token), AppError);
  });

  it("validates 4-digit OTP schema and rejects 3, 5, 6, and non-numeric OTPs", () => {
    assert.equal(
      studentOtpVerifySchema.safeParse({ body: { phone: "9876543210", otp: "1234" } }).success,
      true
    );
    for (const invalid of ["123", "12345", "123456", "abcd", "12ab"]) {
      assert.equal(
        studentOtpVerifySchema.safeParse({ body: { phone: "9876543210", otp: invalid } }).success,
        false,
        `Expected ${invalid} to be rejected`
      );
    }
  });
});

describe("RBAC & Resource Scope Middlewares", () => {
  it("authorize allows permitted roles and rejects others", () => {
    const mw = authorize(UserRole.SUPER_ADMIN, UserRole.COLLEGE_ADMIN);
    assert.equal(
      runMiddleware(mw, { user: makeMockUser({ role: UserRole.SUPER_ADMIN }) }),
      null
    );
    const err = runMiddleware(mw, { user: makeMockUser({ role: UserRole.STUDENT }) });
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, 403);
  });

  it("requireCollegeAccess restricts College Admin to assigned colleges", () => {
    const mw = requireCollegeAccess("collegeId");

    // Super Admin bypasses
    assert.equal(
      runMiddleware(mw, {
        user: makeMockUser({ role: UserRole.SUPER_ADMIN }),
        params: { collegeId: "col_999" },
      }),
      null
    );

    // Assigned college allowed
    assert.equal(
      runMiddleware(mw, {
        user: makeMockUser({ role: UserRole.COLLEGE_ADMIN, collegeIds: ["col_1"] }),
        params: { collegeId: "col_1" },
        query: {},
        body: {},
      }),
      null
    );

    // Unassigned college denied
    const err = runMiddleware(mw, {
      user: makeMockUser({ role: UserRole.COLLEGE_ADMIN, collegeIds: ["col_1"] }),
      params: { collegeId: "col_2" },
      query: {},
      body: {},
    });
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, 403);
  });

  it("requireConsultancyAccess restricts Consultancy users to own consultancy", () => {
    const mw = requireConsultancyAccess("consultancyId");

    assert.equal(
      runMiddleware(mw, {
        user: makeMockUser({
          role: UserRole.CONSULTANCY_ADMIN,
          consultancyId: "con_1",
        }),
        params: { consultancyId: "con_1" },
        query: {},
        body: {},
      }),
      null
    );

    const err = runMiddleware(mw, {
      user: makeMockUser({
        role: UserRole.CONSULTANCY_STAFF,
        consultancyId: "con_1",
      }),
      params: { consultancyId: "con_2" },
      query: {},
      body: {},
    });
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, 403);
  });

  it("requireSelfOrRoles permits self or privileged role", () => {
    const mw = requireSelfOrRoles(UserRole.SUPER_ADMIN);
    assert.equal(
      runMiddleware(mw, {
        user: makeMockUser({ id: "u_1", role: UserRole.STUDENT }),
        params: { id: "u_1" },
      }),
      null
    );
    const err = runMiddleware(mw, {
      user: makeMockUser({ id: "u_1", role: UserRole.STUDENT }),
      params: { id: "u_2" },
    });
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, 403);
  });
});

describe("Student Mobile OTP (1234) & Profile Registration (Mocked DB)", () => {
  const originalDescriptors = {
    user: Object.getOwnPropertyDescriptor(prisma, "user"),
    studentOtp: Object.getOwnPropertyDescriptor(prisma, "studentOtp"),
    auditLog: Object.getOwnPropertyDescriptor(prisma, "auditLog"),
    refreshToken: Object.getOwnPropertyDescriptor(prisma, "refreshToken"),
    $transaction: Object.getOwnPropertyDescriptor(prisma, "$transaction"),
  };

  function createInMemoryStudentOtpDelegate() {
    type Row = {
      id: string;
      phone: string;
      otpHash: string;
      attempts: number;
      expiresAt: Date;
      usedAt: Date | null;
      createdAt: Date;
    };
    const rows: Row[] = [];
    return {
      rows,
      count: async ({ where }: { where: { phone: string; createdAt?: { gte: Date } } }) =>
        rows.filter(
          (r) =>
            r.phone === where.phone &&
            (!where.createdAt?.gte || r.createdAt >= where.createdAt.gte)
        ).length,
      updateMany: async ({
        where,
        data,
      }: {
        where: { id?: string; phone?: string; usedAt?: null };
        data: { usedAt?: Date; attempts?: number };
      }) => {
        let count = 0;
        for (const r of rows) {
          if (where.id && r.id !== where.id) continue;
          if (where.phone && r.phone !== where.phone) continue;
          if (where.usedAt === null && r.usedAt !== null) continue;
          if (data.usedAt !== undefined) r.usedAt = data.usedAt;
          if (data.attempts !== undefined) r.attempts = data.attempts;
          count++;
        }
        return { count };
      },
      create: async ({
        data,
      }: {
        data: { phone: string; otpHash: string; attempts: number; expiresAt: Date };
      }) => {
        const row: Row = {
          id: `otp_${rows.length + 1}`,
          phone: data.phone,
          otpHash: data.otpHash,
          attempts: data.attempts,
          expiresAt: data.expiresAt,
          usedAt: null,
          createdAt: new Date(),
        };
        rows.push(row);
        return row;
      },
      findFirst: async ({
        where,
      }: {
        where: { phone: string; usedAt: null };
      }) => {
        const matching = rows.filter(
          (r) => r.phone === where.phone && r.usedAt === null
        );
        return matching[matching.length - 1] ?? null;
      },
    };
  }

  function mockPrismaDelegates(overrides: Record<string, unknown>) {
    for (const [key, value] of Object.entries(overrides)) {
      Object.defineProperty(prisma, key, {
        value,
        configurable: true,
        writable: true,
      });
    }
  }

  afterEach(() => {
    mock.restoreAll();
    for (const [key, desc] of Object.entries(originalDescriptors)) {
      if (desc) {
        Object.defineProperty(prisma, key, desc);
      } else {
        delete (prisma as unknown as Record<string, unknown>)[key];
      }
    }
  });

  it("validates profile registration payload without password and with optional email", () => {
    const parsed = registerStudentSchema.safeParse({
      body: {
        fullName: "Anjali S",
        email: "",
        state: "Kerala",
        district: "Ernakulam",
        preferredCourse: "B.Sc. Nursing",
        termsAccepted: true,
      },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.email, undefined);
      assert.equal(parsed.data.body.state, "Kerala");
      assert.equal(parsed.data.body.district, "Ernakulam");
      assert.equal(parsed.data.body.preferredCourse, "B.Sc. Nursing");
    }

    const rejectedTerms = registerStudentSchema.safeParse({
      body: {
        fullName: "Anjali S",
        termsAccepted: false,
      },
    });
    assert.equal(rejectedTerms.success, false);
  });

  it("issues bcrypt-hashed 1234 OTP, enforces single-use, expiry, and max attempts", async () => {
    const otpDelegate = createInMemoryStudentOtpDelegate();
    mockPrismaDelegates({
      studentOtp: otpDelegate,
      $transaction: async (ops: unknown) => (Array.isArray(ops) ? Promise.all(ops) : ops),
    });

    const issued = await issueStudentOtp("9876543210");
    assert.equal(issued.otp, "1234");
    assert.equal(otpDelegate.rows.length, 1);
    assert.notEqual(otpDelegate.rows[0]!.otpHash, "1234");

    const mismatch = await verifyStudentOtp("9876543210", "9999");
    assert.equal(mismatch.valid, false);
    if (!mismatch.valid) assert.equal(mismatch.reason, "MISMATCH");

    const ok = await verifyStudentOtp("9876543210", "1234");
    assert.equal(ok.valid, true);
    const reused = await verifyStudentOtp("9876543210", "1234");
    assert.equal(reused.valid, false);
    if (!reused.valid) assert.equal(reused.reason, "OTP_NOT_FOUND");

    await issueStudentOtp("9876543210");
    otpDelegate.rows[otpDelegate.rows.length - 1]!.expiresAt = new Date(Date.now() - 1000);
    const expired = await verifyStudentOtp("9876543210", "1234");
    assert.equal(expired.valid, false);
    if (!expired.valid) assert.equal(expired.reason, "OTP_EXPIRED");

    await issueStudentOtp("9876543210");
    for (let i = 0; i < 4; i++) {
      const res = await verifyStudentOtp("9876543210", "0000");
      assert.equal(res.valid, false);
      if (!res.valid) assert.equal(res.reason, "MISMATCH");
    }
    const fifth = await verifyStudentOtp("9876543210", "0000");
    assert.equal(fifth.valid, false);
    if (!fifth.valid) assert.equal(fifth.reason, "TOO_MANY_ATTEMPTS");
  });

  it("returns isRegister: false and student_registration JWT for unregistered phone", async () => {
    const otpDelegate = createInMemoryStudentOtpDelegate();
    mockPrismaDelegates({
      user: { findFirst: async () => null },
      studentOtp: otpDelegate,
      $transaction: async (ops: unknown) => (Array.isArray(ops) ? Promise.all(ops) : ops),
    });

    const otpReq = await requestStudentOtpLogin({ phone: "9876543210" });
    assert.equal(otpReq.phone, "9876543210");
    assert.equal(otpReq.expiresIn, 300);
    assert.equal(otpReq.developmentOtp, "1234");

    const verifyRes = await verifyStudentOtpLogin({ phone: "9876543210", otp: "1234" });
    assert.equal(verifyRes.isRegister, false);
    assert.equal(verifyRes.data.phone, "9876543210");
    const decoded = verifyStudentRegistrationToken(verifyRes.data.token);
    assert.equal(decoded.purpose, "student_registration");
    assert.equal(decoded.phone, "9876543210");
    assert.throws(() => verifyAccessToken(verifyRes.data.token), AppError);
  });

  it("returns isRegister: true and student JWT for registered phone", async () => {
    const now = new Date();
    const otpDelegate = createInMemoryStudentOtpDelegate();
    const mockStudentUser = {
      id: "stu_user_1",
      email: null,
      phone: "9876543210",
      passwordHash: null,
      fullName: "Anjali S",
      role: UserRole.STUDENT,
      isActive: true,
      emailVerified: false,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
      managedColleges: [],
      consultancyStaff: [],
      studentProfile: {
        id: "stu_prof_1",
        state: "Kerala",
        district: "Ernakulam",
        preferredCourse: "B.Sc. Nursing",
      },
    };

    mockPrismaDelegates({
      user: {
        findFirst: async () => mockStudentUser,
        update: async () => ({ ...mockStudentUser, lastLoginAt: now }),
      },
      studentOtp: otpDelegate,
      auditLog: { create: async () => ({ id: "audit_1" }) },
      refreshToken: { create: async () => ({ id: "rt_1" }) },
      $transaction: async (ops: unknown) => (Array.isArray(ops) ? Promise.all(ops) : ops),
    });

    const otpReq = await requestStudentOtpLogin({ phone: "9876543210" });
    assert.equal(otpReq.developmentOtp, "1234");

    const loginRes = await verifyStudentOtpLogin({
      phone: "9876543210",
      otp: "1234",
    });
    assert.equal(loginRes.isRegister, true);
    assert.equal(loginRes.data.phone, "9876543210");
    assert.ok(loginRes.data.token);
    assert.deepEqual(Object.keys(loginRes.data), ["phone", "token"]);
  });

  it("registers a student using verified phone from registration token", async () => {
    const now = new Date();
    let capturedUserCreate: Record<string, unknown> | undefined;
    let capturedStudentCreate: Record<string, unknown> | undefined;

    const createdUser = {
      id: "stu_user_2",
      email: null,
      phone: "9876543210",
      passwordHash: null,
      fullName: "Anjali S",
      role: UserRole.STUDENT,
      isActive: true,
      emailVerified: false,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
      studentProfile: {
        id: "stu_prof_2",
        state: "Kerala",
        district: "Ernakulam",
        preferredCourse: "B.Sc. Nursing",
      },
    };

    mockPrismaDelegates({
      user: {
        findUnique: async () => null,
        findFirst: async () => null,
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          user: {
            create: async (args: { data: Record<string, unknown> }) => {
              capturedUserCreate = args.data;
              return createdUser;
            },
            findUniqueOrThrow: async () => createdUser,
          },
          student: {
            create: async (args: { data: Record<string, unknown> }) => {
              capturedStudentCreate = args.data;
              return { id: "stu_prof_2" };
            },
          },
          auditLog: {
            create: async () => ({ id: "audit_2" }),
          },
        };
        return fn(tx);
      },
      refreshToken: { create: async () => ({ id: "rt_2" }) },
    });

    const result = await registerStudent("9876543210", {
      fullName: "Anjali S",
      state: "Kerala",
      district: "Ernakulam",
      preferredCourse: "B.Sc. Nursing",
      termsAccepted: true,
    });

    assert.equal(capturedUserCreate?.phone, "9876543210");
    assert.equal(capturedUserCreate?.email, null);
    assert.equal(capturedUserCreate?.passwordHash, null);
    assert.equal(capturedStudentCreate?.state, "Kerala");
    assert.equal(capturedStudentCreate?.district, "Ernakulam");
    assert.equal(capturedStudentCreate?.preferredCourse, "B.Sc. Nursing");
    assert.ok(capturedStudentCreate?.termsAcceptedAt instanceof Date);
    assert.equal(result.phone, "9876543210");
    assert.ok(result.token);
    assert.deepEqual(Object.keys(result), ["phone", "token"]);
  });
});

