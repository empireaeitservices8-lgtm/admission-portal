import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { UserRole } from "@prisma/client";
import { createApp } from "../../src/app";
import { connectDatabase, disconnectDatabase, prisma } from "../../src/config/database";
import { hashPassword } from "../../src/services/password.service";

let server: Server;
let baseUrl = "";
const suffix = Date.now().toString(36);

const studentEmail = `student.${suffix}@seatblock.test`;
const studentPhone = `9${String(Date.now()).slice(-9)}`;
const consultancyAdminEmail = `consultancy.${suffix}@seatblock.test`;
const staffEmail = `staff.${suffix}@seatblock.test`;
const collegeAdminEmail = `collegeadmin.${suffix}@seatblock.test`;
const superAdminEmail = `superadmin.${suffix}@seatblock.test`;
const password = "Password@123";

let studentTokens: { accessToken: string; refreshToken: string };
let superAdminToken = "";
let consultancyId = "";
let consultancyAdminToken = "";
let staffUserId = "";
let createdUserIds: string[] = [];

async function api(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {}
) {
  const res = await fetch(`${baseUrl}/api/v1${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
  const json = (await res.json()) as {
    success: boolean;
    message: string;
    data?: Record<string, unknown>;
    code?: string;
  };
  return { status: res.status, json };
}

before(async () => {
  await connectDatabase();

  const superAdmin = await prisma.user.create({
    data: {
      email: superAdminEmail,
      fullName: "Integration Super Admin",
      passwordHash: await hashPassword(password),
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      emailVerified: true,
    },
  });
  createdUserIds.push(superAdmin.id);

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      if (addr && typeof addr === "object") {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  if (consultancyId) {
    await prisma.consultancy.deleteMany({ where: { id: consultancyId } });
  }
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await prisma.studentOtp.deleteMany({ where: { phone: studentPhone } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await disconnectDatabase();
});

describe("Auth & User Management Integration", () => {
  it("verifies OTP for new student, blocks dashboard with registration token, then registers via /student/register", async () => {
    const otpReq = await api("/auth/student/otp/send", {
      method: "POST",
      body: { phone: studentPhone },
    });
    assert.equal(otpReq.status, 200);
    assert.equal(otpReq.json.data?.developmentOtp, "1234");
    assert.equal(otpReq.json.data?.expiresIn, 300);

    // Reject 3, 5, 6 digit OTPs
    for (const badLen of ["123", "12345", "123456"]) {
      const badLenRes = await api("/auth/student/otp/verify", {
        method: "POST",
        body: { phone: studentPhone, otp: badLen },
      });
      assert.equal(badLenRes.status, 400);
    }

    // Wrong 4-digit OTP -> 400 INVALID_OTP
    const failVerify = await api("/auth/student/otp/verify", {
      method: "POST",
      body: { phone: studentPhone, otp: "9999" },
    });
    assert.equal(failVerify.status, 400);
    assert.equal(failVerify.json.code, "INVALID_OTP");

    // Correct OTP -> isRegister: false + registration token
    const okVerify = await api("/auth/student/otp/verify", {
      method: "POST",
      body: { phone: studentPhone, otp: "1234" },
    });
    assert.equal(okVerify.status, 200);
    assert.equal((okVerify.json as { isRegister?: boolean }).isRegister, false);
    const registrationToken = String(okVerify.json.data?.token);
    assert.ok(registrationToken);

    // Reused OTP must fail
    const reusedVerify = await api("/auth/student/otp/verify", {
      method: "POST",
      body: { phone: studentPhone, otp: "1234" },
    });
    assert.equal(reusedVerify.status, 400);
    assert.equal(reusedVerify.json.code, "OTP_NOT_FOUND");

    // Registration token must NOT access protected dashboard endpoints
    const blockedMe = await api("/auth/me", { token: registrationToken });
    assert.equal(blockedMe.status, 401);

    // Complete registration via /auth/student/register
    const reg = await api("/auth/student/register", {
      method: "POST",
      token: registrationToken,
      body: {
        fullName: "Test Student",
        email: studentEmail,
        state: "Kerala",
        district: "Ernakulam",
        preferredCourse: "B.Sc. Nursing",
        termsAccepted: true,
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.success, true);
    assert.equal(reg.json.data?.phone, studentPhone);
    assert.ok(reg.json.data?.token);
    assert.ok(reg.json.data?.accessToken);
    assert.ok(reg.json.data?.refreshToken);

    studentTokens = {
      accessToken: String(reg.json.data?.accessToken),
      refreshToken: String(reg.json.data?.refreshToken),
    };

    const me = await api("/auth/me", { token: studentTokens.accessToken });
    assert.equal(me.status, 200);
    const meUser = me.json.data as { id: string; email: string; role: string };
    createdUserIds.push(meUser.id);
    assert.equal(meUser.role, UserRole.STUDENT);
    assert.equal(meUser.email, studentEmail);
  });

  it("logs in an existing registered student via /auth/student/otp/request and verify (isRegister: true)", async () => {
    const otpReq = await api("/auth/student/otp/request", {
      method: "POST",
      body: { phone: studentPhone },
    });
    assert.equal(otpReq.status, 200);
    const devOtp = String(otpReq.json.data?.developmentOtp);
    assert.equal(devOtp, "1234");

    const okVerify = await api("/auth/student/otp/verify", {
      method: "POST",
      body: { phone: studentPhone, otp: devOtp },
    });
    assert.equal(okVerify.status, 200);
    assert.equal((okVerify.json as { isRegister?: boolean }).isRegister, true);
    assert.equal(okVerify.json.message, "OTP verified successfully");
    assert.equal(okVerify.json.data?.phone, studentPhone);
    assert.ok(okVerify.json.data?.token);
    assert.ok(okVerify.json.data?.accessToken);
    assert.ok(okVerify.json.data?.refreshToken);

    studentTokens = {
      accessToken: String(okVerify.json.data?.accessToken),
      refreshToken: String(okVerify.json.data?.refreshToken),
    };
  });

  it("rotates student refresh token, rejects invalid refresh token, and detects reuse", async () => {
    // Passing an access token as refreshToken must fail with INVALID_REFRESH_TOKEN
    const invalidRefresh = await api("/auth/refresh", {
      method: "POST",
      body: { refreshToken: studentTokens.accessToken },
    });
    assert.equal(invalidRefresh.status, 401);
    assert.equal(invalidRefresh.json.code, "INVALID_REFRESH_TOKEN");

    // Valid student refresh token returns new accessToken + rotated refreshToken
    const refreshed = await api("/auth/refresh", {
      method: "POST",
      body: { refreshToken: studentTokens.refreshToken },
    });
    assert.equal(refreshed.status, 200);
    assert.ok(refreshed.json.data?.accessToken);
    const nextRefresh = String(refreshed.json.data?.refreshToken);
    assert.notEqual(nextRefresh, studentTokens.refreshToken);

    // Presenting old refresh token again must trigger reuse detection (401)
    const reuse = await api("/auth/refresh", {
      method: "POST",
      body: { refreshToken: studentTokens.refreshToken },
    });
    assert.equal(reuse.status, 401);
    assert.equal(reuse.json.code, "TOKEN_REUSE_DETECTED");
  });

  it("keeps consultancy registration pending until Super Admin approval", async () => {
    const reg = await api("/auth/register/consultancy", {
      method: "POST",
      body: {
        fullName: "Consultancy Owner",
        email: consultancyAdminEmail,
        phone: `99${Date.now().toString().slice(-8)}`,
        password,
        consultancyName: `Global Edu ${suffix}`,
        consultancyCode: `GE${suffix.toUpperCase()}`,
        registrationNo: `REG-${suffix.toUpperCase()}`,
        city: "Bengaluru",
        state: "Karnataka",
      },
    });
    assert.equal(reg.status, 201);
    const user = reg.json.data?.user as { id: string; isActive: boolean };
    const consultancy = reg.json.data?.consultancy as { id: string; isActive: boolean };
    createdUserIds.push(user.id);
    consultancyId = consultancy.id;
    assert.equal(user.isActive, false);
    assert.equal(consultancy.isActive, false);

    // Login before approval must fail with 403
    const blockedLogin = await api("/auth/consultancy/login", {
      method: "POST",
      body: { email: consultancyAdminEmail, password },
    });
    assert.equal(blockedLogin.status, 403);
    assert.equal(blockedLogin.json.code, "PENDING_APPROVAL");

    // Super Admin logs in and approves consultancy
    const saLogin = await api("/auth/super-admin/login", {
      method: "POST",
      body: { email: superAdminEmail, password },
    });
    assert.equal(saLogin.status, 200);
    superAdminToken = String(saLogin.json.data?.accessToken);

    const approve = await api(`/users/consultancies/${consultancyId}/approval`, {
      method: "PATCH",
      token: superAdminToken,
      body: { approved: true },
    });
    assert.equal(approve.status, 200);

    // Now consultancy admin login succeeds
    const allowedLogin = await api("/auth/consultancy/login", {
      method: "POST",
      body: { email: consultancyAdminEmail, password },
    });
    assert.equal(allowedLogin.status, 200);
    consultancyAdminToken = String(allowedLogin.json.data?.accessToken);
  });

  it("allows Consultancy Admin to create and deactivate staff, and blocks Student", async () => {
    const forbidden = await api("/users/consultancy-staff", {
      method: "POST",
      token: studentTokens.accessToken,
      body: {
        fullName: "Unauthorized Staff",
        email: staffEmail,
        password,
      },
    });
    assert.equal(forbidden.status, 403);

    const createStaff = await api("/users/consultancy-staff", {
      method: "POST",
      token: consultancyAdminToken,
      body: {
        fullName: "Counselor One",
        email: staffEmail,
        password,
        designation: "Senior Counselor",
      },
    });
    assert.equal(createStaff.status, 201);
    staffUserId = String((createStaff.json.data as { id: string }).id);
    createdUserIds.push(staffUserId);

    const deactivate = await api(`/users/${staffUserId}/status`, {
      method: "PATCH",
      token: consultancyAdminToken,
      body: { isActive: false, reason: "On leave" },
    });
    assert.equal(deactivate.status, 200);

    const staffLogin = await api("/auth/staff/login", {
      method: "POST",
      body: { email: staffEmail, password },
    });
    assert.equal(staffLogin.status, 403);
  });

  it("allows Super Admin to create College Admin and supports password reset", async () => {
    const createCA = await api("/users/college-admins", {
      method: "POST",
      token: superAdminToken,
      body: {
        fullName: "College Admin One",
        email: collegeAdminEmail,
        password,
      },
    });
    assert.equal(createCA.status, 201);
    createdUserIds.push(String((createCA.json.data as { id: string }).id));

    const forgot = await api("/auth/forgot-password", {
      method: "POST",
      body: { email: collegeAdminEmail },
    });
    assert.equal(forgot.status, 200);
    const resetToken = String(forgot.json.data?.resetToken);

    const newPass = "NewPassword@123";
    const reset = await api("/auth/reset-password", {
      method: "POST",
      body: { token: resetToken, newPassword: newPass },
    });
    assert.equal(reset.status, 200);

    const loginNew = await api("/auth/college-admin/login", {
      method: "POST",
      body: { email: collegeAdminEmail, password: newPass },
    });
    assert.equal(loginNew.status, 200);
  });
});

