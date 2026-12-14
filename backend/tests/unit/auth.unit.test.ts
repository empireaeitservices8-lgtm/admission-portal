import { afterEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { Prisma, UserRole } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { createApp } from "../../src/app";
import { prisma } from "../../src/config/database";
import {
  login,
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

  it("rejects duplicate mobile number with 409 PHONE_ALREADY_REGISTERED and checks +91 variants", async () => {
    let capturedPhoneWhere: unknown = null;
    let txCalled = false;

    mockPrismaDelegates({
      user: {
        findFirst: async (args: { where: unknown }) => {
          capturedPhoneWhere = args.where;
          return { id: "existing_phone_user" };
        },
        findUnique: async () => null,
      },
      $transaction: async () => {
        txCalled = true;
        throw new Error("Should not enter transaction on duplicate phone");
      },
    });

    await assert.rejects(
      () =>
        registerStudent({
          fullName: "Duplicate Phone Student",
          phone: "9876543210",
          termsAccepted: true,
        }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 409 &&
        err.code === "PHONE_ALREADY_REGISTERED" &&
        err.message === "This mobile number is already registered. Please log in."
    );

    assert.equal(txCalled, false);
    const orList = (capturedPhoneWhere as { OR: Array<{ phone: string }> }).OR.map(
      (entry) => entry.phone
    );
    assert.ok(orList.includes("9876543210"));
    assert.ok(orList.includes("+919876543210"));
  });

  it("rejects duplicate optional email with 409 EMAIL_ALREADY_REGISTERED while allowing multiple email-less students", async () => {
    const phones = new Set<string>();
    const emails = new Set<string>(["taken@example.com"]);
    let seq = 1;

    mockPrismaDelegates({
      user: {
        // findFirst: async (args: { where: { OR: Array<{ phone: string }> } }) => {
        //   const hit = args.OR.some((c) => phones.has(c.phone));
        //   return hit ? { id: "existing_u" } : null;
        // },
        findFirst: async (args: { where: { OR: Array<{ phone: string }> } }) => {
  const hit = args.where.OR.some((c) => phones.has(c.phone));
  return hit ? { id: "existing_u" } : null;
},
        findUnique: async (args: { where: { email?: string } }) => {
          return args.where.email && emails.has(args.where.email) ? { id: "existing_e" } : null;
        },
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const idx = seq++;
        let stagedPhone: string | null = null;
        const createdUser = {
          id: `stu_noemail_${idx}`,
          email: null as string | null,
          phone: "",
          passwordHash: null,
          fullName: `Student ${idx}`,
          role: UserRole.STUDENT,
          isActive: true,
          emailVerified: false,
          lastLoginAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          studentProfile: { id: `prof_${idx}` },
        };
        const tx = {
          user: {
            create: async (args: { data: { phone: string | null; fullName: string } }) => {
              stagedPhone = args.data.phone;
              createdUser.phone = args.data.phone ?? "";
              createdUser.fullName = args.data.fullName;
              return createdUser;
            },
            findUniqueOrThrow: async () => createdUser,
          },
          student: { create: async () => ({ id: `prof_${idx}` }) },
          auditLog: { create: async () => ({ id: `aud_${idx}` }) },
        };
        const res = await fn(tx);
        if (stagedPhone) phones.add(stagedPhone);
        return res;
      },
      refreshToken: { create: async () => ({ id: "rt_multi" }) },
    });

    // Two distinct students without emails both register cleanly
    const s1 = await registerStudent({ fullName: "Student One", phone: "9000000001", termsAccepted: true });
    const s2 = await registerStudent({ fullName: "Student Two", phone: "9000000002", termsAccepted: true });
    assert.equal(s1.user.email, null);
    assert.equal(s2.user.email, null);

    // Different mobile number with already-registered email rejected with 409 EMAIL_ALREADY_REGISTERED
    await assert.rejects(
      () =>
        registerStudent({
          fullName: "Duplicate Email Student",
          phone: "9000000003",
          email: "TAKEN@example.com",
          termsAccepted: true,
        }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 409 &&
        err.code === "EMAIL_ALREADY_REGISTERED" &&
        err.message === "This email address is already registered."
    );
  });

  it("maps concurrent Prisma P2002 unique constraint races to 409 without leaking orphan Student records", async () => {
    // 1. Concurrent phone race (adapter omits target -> fallback DB check finds phone winner)
    mockPrismaDelegates({
      user: {
        findFirst: async () => null,
        findUnique: async () => null,
      },
      $transaction: async () => {
        // Simulate concurrent winner already committed before P2002 fires
        mockPrismaDelegates({
          user: {
            findFirst: async () => ({ id: "winner_user" }),
            findUnique: async () => null,
          },
        });
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
          code: "P2002",
          clientVersion: "7.10.1",
        });
      },
    });

    await assert.rejects(
      () =>
        registerStudent({
          fullName: "Concurrent Phone",
          phone: "9111111111",
          email: "race-unique@example.com",
          termsAccepted: true,
        }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 409 &&
        err.code === "PHONE_ALREADY_REGISTERED"
    );

    // 2. Concurrent email race via P2002 meta.target
    mockPrismaDelegates({
      user: {
        findFirst: async () => null,
        findUnique: async () => null,
      },
      $transaction: async () => {
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
          code: "P2002",
          clientVersion: "7.10.1",
          meta: { target: ["users_email_key"] },
        });
      },
    });

    await assert.rejects(
      () =>
        registerStudent({
          fullName: "Concurrent Email",
          phone: "9222222222",
          email: "concurrent@example.com",
          termsAccepted: true,
        }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 409 &&
        err.code === "EMAIL_ALREADY_REGISTERED"
    );
  });

  it("returns exact HTTP 409 response on POST /api/v1/auth/register/student duplicate and preserves admin login", async () => {
    const adminHash = await hashPassword("AdminPass@123");
    const now = new Date();
    mockPrismaDelegates({
      user: {
        findFirst: async () => ({ id: "dup_http_user" }),
        findUnique: async () => ({
          id: "admin_1",
          email: "admin@seatblock.edu",
          phone: null,
          passwordHash: adminHash,
          fullName: "College Admin",
          role: UserRole.COLLEGE_ADMIN,
          isActive: true,
          emailVerified: true,
          lastLoginAt: null,
          createdAt: now,
          updatedAt: now,
          managedColleges: [],
          consultancyStaff: [],
          studentProfile: null,
        }),
        update: async () => ({
          id: "admin_1",
          email: "admin@seatblock.edu",
          phone: null,
          passwordHash: adminHash,
          fullName: "College Admin",
          role: UserRole.COLLEGE_ADMIN,
          isActive: true,
          emailVerified: true,
          lastLoginAt: now,
          createdAt: now,
          updatedAt: now,
          managedColleges: [],
          consultancyStaff: [],
          studentProfile: null,
        }),
      },
      auditLog: { create: async () => ({ id: "aud_adm" }) },
      refreshToken: { create: async () => ({ id: "rt_adm" }) },
    });

    const app = createApp();
    const server = await new Promise<import("node:http").Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
      const addr = server.address() as { port: number };
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/v1/auth/register/student`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "HTTP Dup Student",
          phone: "9876543210",
          termsAccepted: true,
        }),
      });
      assert.equal(res.status, 409);
      const json = (await res.json()) as { success: boolean; code: string; message: string };
      assert.equal(json.success, false);
      assert.equal(json.code, "PHONE_ALREADY_REGISTERED");
      assert.equal(json.message, "This mobile number is already registered. Please log in.");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    // Admin password-based login remains unaffected
    const adminLogin = await login(
      { email: "admin@seatblock.edu", password: "AdminPass@123" },
      [UserRole.COLLEGE_ADMIN]
    );
    assert.equal(adminLogin.user.role, UserRole.COLLEGE_ADMIN);
    assert.ok(adminLogin.accessToken);
  });
});

