import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { UserRole } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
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

