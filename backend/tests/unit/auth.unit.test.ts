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
import { registerStudentSchema } from "../../src/validators/auth.validator";
import {
  generateSecureToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "../../src/services/password.service";
import {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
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

  it("issues and verifies single-use 6-digit student OTPs", async () => {
    const { otp } = await issueStudentOtp("stu_otp_1");
    assert.match(otp, /^\d{6}$/);

    const wrong = await verifyStudentOtp("stu_otp_1", "000000");
    if (otp !== "000000") {
      assert.equal(wrong.valid, false);
      assert.equal(wrong.reason, "MISMATCH");
    }

    const ok = await verifyStudentOtp("stu_otp_1", otp);
    assert.equal(ok.valid, true);

    // Single-use: second verification must fail
    const reused = await verifyStudentOtp("stu_otp_1", otp);
    assert.equal(reused.valid, false);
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

describe("Student Mobile OTP (123456) & Profile Registration (Mocked DB)", () => {
  const originalDescriptors = {
    user: Object.getOwnPropertyDescriptor(prisma, "user"),
    auditLog: Object.getOwnPropertyDescriptor(prisma, "auditLog"),
    refreshToken: Object.getOwnPropertyDescriptor(prisma, "refreshToken"),
    $transaction: Object.getOwnPropertyDescriptor(prisma, "$transaction"),
  };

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

  it("validates Screen 3 profile registration payload without password and with optional email", () => {
    const parsed = registerStudentSchema.safeParse({
      body: {
        fullName: "Anjali S",
        phone: "9876543210",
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
      assert.equal(parsed.data.body.phone, "9876543210");
      assert.equal(parsed.data.body.state, "Kerala");
      assert.equal(parsed.data.body.district, "Ernakulam");
      assert.equal(parsed.data.body.preferredCourse, "B.Sc. Nursing");
    }

    const rejectedPhone = registerStudentSchema.safeParse({
      body: {
        fullName: "Anjali S",
        phone: "+91 98765 43210",
        termsAccepted: true,
      },
    });
    assert.equal(rejectedPhone.success, false);

    const rejectedTerms = registerStudentSchema.safeParse({
      body: {
        fullName: "Anjali S",
        phone: "9876543210",
        termsAccepted: false,
      },
    });
    assert.equal(rejectedTerms.success, false);
  });

  it("allows OTP request for unregistered phone with 123456 and returns USER_NOT_FOUND on verify", async () => {
    mockPrismaDelegates({
      user: { findFirst: async () => null },
    });

    const otpReq = await requestStudentOtpLogin({ phone: "+91 98765 43210" });
    assert.equal(otpReq.message, "OTP sent successfully");
    assert.equal(otpReq.devOtp, "123456");

    await assert.rejects(
      () => verifyStudentOtpLogin({ phone: "+91 98765 43210", otp: "123456" }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 404 &&
        err.code === "USER_NOT_FOUND"
    );
  });

  it("logs in a registered student with OTP 123456", async () => {
    const now = new Date();
    const mockStudentUser = {
      id: "stu_user_1",
      email: null,
      phone: "+919876543210",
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
      studentProfile: { id: "stu_prof_1" },
    };

    mockPrismaDelegates({
      user: {
        findFirst: async () => mockStudentUser,
        update: async () => ({ ...mockStudentUser, lastLoginAt: now }),
      },
      auditLog: { create: async () => ({ id: "audit_1" }) },
      refreshToken: { create: async () => ({ id: "rt_1" }) },
    });

    const otpReq = await requestStudentOtpLogin({ phone: "+91 98765 43210" });
    assert.equal(otpReq.devOtp, "123456");

    const loginRes = await verifyStudentOtpLogin({
      phone: "+91 98765 43210",
      otp: "123456",
    });
    assert.equal(loginRes.user.id, "stu_user_1");
    assert.equal(loginRes.user.phone, "+919876543210");
    assert.ok(loginRes.accessToken);
    assert.ok(loginRes.refreshToken);
  });

  it("registers a student with Screen 3 fields and normalized phone", async () => {
    const now = new Date();
    let capturedUserCreate: Record<string, unknown> | undefined;
    let capturedStudentCreate: Record<string, unknown> | undefined;

    const createdUser = {
      id: "stu_user_2",
      email: null,
      phone: "+919876543210",
      passwordHash: null,
      fullName: "Anjali S",
      role: UserRole.STUDENT,
      isActive: true,
      emailVerified: false,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
      studentProfile: { id: "stu_prof_2" },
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

    const result = await registerStudent({
      fullName: "Anjali S",
      phone: "+91 98765 43210",
      state: "Kerala",
      district: "Ernakulam",
      preferredCourse: "B.Sc. Nursing",
      termsAccepted: true,
    });

    assert.equal(capturedUserCreate?.phone, "+919876543210");
    assert.equal(capturedUserCreate?.email, null);
    assert.equal(capturedUserCreate?.passwordHash, null);
    assert.equal(capturedStudentCreate?.state, "Kerala");
    assert.equal(capturedStudentCreate?.district, "Ernakulam");
    assert.equal(capturedStudentCreate?.preferredCourse, "B.Sc. Nursing");
    assert.ok(capturedStudentCreate?.termsAcceptedAt instanceof Date);
    assert.equal(result.user.id, "stu_user_2");
    assert.ok(result.accessToken);
    assert.ok(result.refreshToken);
  });
});

