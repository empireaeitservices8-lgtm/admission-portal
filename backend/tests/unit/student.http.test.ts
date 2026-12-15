import assert from "node:assert/strict";
import type { Server } from "node:http";
import { after, afterEach, before, describe, it } from "node:test";
import {
  BookingStatus,
  NotificationChannel,
  NotificationStatus,
  PaymentStatus,
  QuotaType,
  SeatHoldStatus,
  UserRole,
} from "@prisma/client";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/config/database.js";
import { signAccessToken } from "../../src/services/token.service.js";

let server: Server;
let baseUrl = "";
const restorers: Array<() => void> = [];
const originalRazorpayId = process.env.RAZORPAY_KEY_ID;
const originalRazorpaySecret = process.env.RAZORPAY_KEY_SECRET;

function mockPrismaDelegate(key: keyof typeof prisma, mockValue: unknown) {
  const original = Object.getOwnPropertyDescriptor(prisma, key);
  Object.defineProperty(prisma, key, {
    value: mockValue,
    configurable: true,
    writable: true,
  });
  restorers.push(() => {
    if (original) {
      Object.defineProperty(prisma, key, original);
    }
  });
}

function mockPrismaMethod(key: "$transaction" | "$queryRaw" | "$executeRaw", fn: unknown) {
  const original = Object.getOwnPropertyDescriptor(prisma, key);
  Object.defineProperty(prisma, key, {
    value: fn,
    configurable: true,
    writable: true,
  });
  restorers.push(() => {
    if (original) {
      Object.defineProperty(prisma, key, original);
    }
  });
}

async function httpJson(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
) {
  const res = await fetch(`${baseUrl}/api/v1${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const json = (await res.json()) as {
    success: boolean;
    message?: string;
    code?: string;
    data?: Record<string, unknown>;
    pagination?: Record<string, unknown>;
  };
  return { status: res.status, json };
}

function mockAuthenticatedStudentUser(userId = "user-http-1", studentId = "stu-http-1") {
  mockPrismaDelegate("user", {
    findUnique: async () => ({
      id: userId,
      email: "anjali.http@seatblock.test",
      fullName: "Anjali S",
      phone: "9876543210",
      role: UserRole.STUDENT,
      isActive: true,
      emailVerified: true,
      managedColleges: [],
      consultancyStaff: [],
      studentProfile: {
        id: studentId,
        dateOfBirth: null,
        gender: null,
        category: "General Merit",
        guardianName: null,
        guardianPhone: null,
        address: null,
        state: "Kerala",
        district: "Ernakulam",
        preferredCourse: "B.Sc. Nursing",
        termsAcceptedAt: new Date(),
        academicScore: null,
      },
    }),
  });
  return signAccessToken({
    id: userId,
    email: "anjali.http@seatblock.test",
    role: UserRole.STUDENT,
  }).token;
}

before(async () => {
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (addr && typeof addr === "object") {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterEach(() => {
  while (restorers.length > 0) {
    restorers.pop()?.();
  }
  if (originalRazorpayId === undefined) {
    delete process.env.RAZORPAY_KEY_ID;
  } else {
    process.env.RAZORPAY_KEY_ID = originalRazorpayId;
  }
  if (originalRazorpaySecret === undefined) {
    delete process.env.RAZORPAY_KEY_SECRET;
  } else {
    process.env.RAZORPAY_KEY_SECRET = originalRazorpaySecret;
  }
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("Mounted /api/v1/student Express HTTP Integration (Mocked DB)", () => {
  it("rejects unauthenticated requests with 401 UNAUTHORIZED", async () => {
    const res = await httpJson("/student/dashboard");
    assert.equal(res.status, 401);
    assert.equal(res.json.success, false);
  });

  it("mounts /api/v1/student/dashboard and /api/v1/auth/me without breaking auth regression", async () => {
    const token = mockAuthenticatedStudentUser();

    mockPrismaDelegate("student", {
      findUnique: async () => ({
        id: "stu-http-1",
        userId: "user-http-1",
        preferredCourse: "B.Sc. Nursing",
        state: "Kerala",
        district: "Ernakulam",
        category: "General Merit",
        user: {
          id: "user-http-1",
          fullName: "Anjali S",
          email: "anjali.http@seatblock.test",
          phone: "9876543210",
          isActive: true,
        },
      }),
    });
    mockPrismaDelegate("seatHold", { findMany: async () => [] });
    mockPrismaDelegate("course", {
      findFirst: async () => ({ id: "crs-1", name: "B.Sc. Nursing" }),
    });
    mockPrismaDelegate("college", {
      count: async () => 2,
      findMany: async () => [
        {
          id: "col-1",
          state: "Kerala",
          district: "Ernakulam",
          city: "Kochi",
          courses: [{ name: "B.Sc. Nursing", code: "BSCN" }],
        },
        {
          id: "col-2",
          state: "kerala",
          district: "ernakulam",
          city: "Aluva",
          courses: [{ name: "Bachelor of Science in Nursing", code: "BSN" }],
        },
      ],
    });
    mockPrismaDelegate("notification", { count: async () => 3 });

    const dashRes = await httpJson("/student/dashboard", { token });
    assert.equal(dashRes.status, 200);
    assert.equal(dashRes.json.success, true);
    assert.equal((dashRes.json.data?.student as { initials: string }).initials, "AS");
    assert.equal(dashRes.json.data?.unreadNotificationCount, 3);

    const authMeRes = await httpJson("/auth/me", { token });
    assert.equal(authMeRes.status, 200);
    assert.equal(authMeRes.json.success, true);
  });

  it("returns deferred payment gateway error 503 on payment order while payment summary returns fees", async () => {
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    const token = mockAuthenticatedStudentUser();
    const future = new Date(Date.now() + 10 * 60_000);

    mockPrismaDelegate("student", {
      findUnique: async () => ({
        id: "stu-http-1",
        userId: "user-http-1",
        preferredCourse: "B.Sc. Nursing",
        state: "Kerala",
        district: "Ernakulam",
        category: "General Merit",
        user: { id: "user-http-1", fullName: "Anjali S", email: null, phone: "9876543210", isActive: true },
      }),
    });
    mockPrismaDelegate("seatHold", { findMany: async () => [] });
    mockPrismaDelegate("seatBooking", {
      findUnique: async () => ({
        id: "bkg-http-1",
        bookingCode: "SBK2026001234",
        studentId: "stu-http-1",
        status: BookingStatus.PENDING_PAYMENT,
        seatQuota: {
          quotaType: QuotaType.GENERAL,
          course: {
            bookingFee: 500,
            name: "B.Sc. Nursing",
            college: { name: "St. Joseph's", city: "Ernakulam", state: "Kerala" },
          },
        },
        seatHold: {
          id: "hold-1",
          status: SeatHoldStatus.ACTIVE,
          expiresAt: future,
        },
        payments: [],
      }),
    });
    mockPrismaDelegate("auditLog", { findFirst: async () => null });

    const summary = await httpJson("/student/bookings/bkg-http-1/payment-summary", { token });
    assert.equal(summary.status, 200);
    assert.equal(summary.json.data?.totalAmount, 520);
    assert.equal(summary.json.data?.onlinePaymentAvailable, false);
    assert.equal(summary.json.data?.paymentEligible, true);

    const orderAttempt = await httpJson("/student/bookings/bkg-http-1/payment/order", {
      method: "POST",
      token,
      body: { paymentMethod: "UPI" },
    });
    assert.equal(orderAttempt.status, 503);
    assert.equal(orderAttempt.json.success, false);
    assert.equal(orderAttempt.json.code, "PAYMENT_GATEWAY_NOT_CONFIGURED");
    assert.equal(orderAttempt.json.message, "Online payment is currently unavailable.");
  });

  it("handles concurrent seat block conflict (409), active-reservations route priority, and saved-colleges", async () => {
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    const token = mockAuthenticatedStudentUser();
    const now = new Date();
    const start = new Date(now.getTime() - 86400000);
    const end = new Date(now.getTime() + 86400000);

    mockPrismaDelegate("student", {
      findUnique: async () => ({
        id: "stu-http-1",
        userId: "user-http-1",
        preferredCourse: "B.Sc. Nursing",
        state: "Kerala",
        district: "Ernakulam",
        category: "General Merit",
        user: { id: "user-http-1", fullName: "Anjali S", email: null, phone: "9876543210", isActive: true },
      }),
    });
    mockPrismaDelegate("seatHold", { findMany: async () => [] });
    mockPrismaDelegate("seatQuota", {
      findUnique: async () => ({
        id: "q-http-1",
        courseId: "crs-1",
        academicYear: "2026-27",
        quotaType: QuotaType.GENERAL,
        availableSeats: 0,
        course: {
          id: "crs-1",
          name: "B.Sc. Nursing",
          code: "BSCN",
          isActive: true,
          bookingFee: 500,
          collegeId: "col-1",
          college: {
            id: "col-1",
            name: "St. Joseph's",
            code: "SJCN",
            city: "Ernakulam",
            state: "Kerala",
            isActive: true,
            admissionStartDate: start,
            admissionEndDate: end,
          },
        },
      }),
    });
    mockPrismaMethod("$transaction", async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        seatBooking: { findFirst: async () => null },
        seatQuota: { updateMany: async () => ({ count: 0 }) },
      })
    );

    const conflict = await httpJson("/student/bookings/block", {
      method: "POST",
      token,
      body: { seatQuotaId: "q-http-1" },
    });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.json.code, "SEAT_UNAVAILABLE");

    // Static route /bookings/active-reservations must not be swallowed by /bookings/:bookingId
    mockPrismaDelegate("seatBooking", { findMany: async () => [] });
    const active = await httpJson("/student/bookings/active-reservations", { token });
    assert.equal(active.status, 200);
    assert.equal(active.json.data?.paymentSupported, false);
    assert.deepEqual(active.json.data?.reservations, []);

    // Notification static routes before :notificationId
    mockPrismaDelegate("notification", {
      count: async () => 1,
      updateMany: async () => ({ count: 1 }),
      findMany: async () => [
        {
          id: "n-1",
          userId: "user-http-1",
          channel: NotificationChannel.IN_APP,
          title: "Seat temporarily blocked",
          message: "Blocked for 15 minutes",
          status: NotificationStatus.SENT,
          metadata: { type: "SEAT_BLOCKED" },
          sentAt: now,
          readAt: null,
          createdAt: now,
        },
      ],
    });
    const notifList = await httpJson("/student/notifications", { token });
    assert.equal(notifList.status, 200);
    assert.equal(notifList.json.data?.unreadCount, 1);

    const readAll = await httpJson("/student/notifications/read-all", { method: "PATCH", token });
    assert.equal(readAll.status, 200);
    assert.equal(readAll.json.data?.updatedCount, 1);

    // Saved colleges via prisma.savedCollege delegate & actual saved count on profile statistics
    mockPrismaDelegate("savedCollege", {
      count: async () => 1,
      findMany: async () => [
        {
          id: "sc-http-1",
          studentId: "stu-http-1",
          collegeId: "col-1",
          createdAt: now,
          college: {
            id: "col-1",
            name: "St. Joseph's",
            code: "SJCN",
            managementType: "PRIVATE",
            locationMapUrl: "https://maps.app.goo.gl/example",
            state: "Kerala",
            district: "Ernakulam",
            city: "Ernakulam",
            country: "India",
            isActive: true,
            admissionStartDate: start,
            admissionEndDate: end,
            courses: [
              {
                id: "crs-1",
                seatQuotas: [{ availableSeats: 12 }],
              },
            ],
          },
        },
      ],
    });
    const saved = await httpJson("/student/saved-colleges", { token });
    assert.equal(saved.status, 200);
    assert.equal((saved.json.data as unknown as Array<{ locationMapUrl: string }>)[0]?.locationMapUrl, "https://maps.app.goo.gl/example");

    mockPrismaDelegate("seatBooking", { count: async () => 2 });
    mockPrismaDelegate("seatHold", { findMany: async () => [], count: async () => 0 });
    const stats = await httpJson("/student/profile/statistics", { token });
    assert.equal(stats.status, 200);
    assert.equal(
      (stats.json.data?.statistics as { savedColleges: number }).savedColleges,
      1
    );
    assert.equal(
      (stats.json.data?.statistics as { pastBookings: number }).pastBookings,
      0
    );
  });

  it("supports college listing nearest fallback disclosure, seat quota fees, and booking details timeline", async () => {
    const token = mockAuthenticatedStudentUser();
    const now = new Date();
    const start = new Date(now.getTime() - 86400000);
    const end = new Date(now.getTime() + 86400000);

    mockPrismaDelegate("student", {
      findUnique: async () => ({
        id: "stu-http-1",
        userId: "user-http-1",
        preferredCourse: "B.Sc. Nursing",
        state: "Kerala",
        district: "Ernakulam",
        category: "General Merit",
        user: { id: "user-http-1", fullName: "Anjali S", email: null, phone: "9876543210", isActive: true },
      }),
    });
    mockPrismaDelegate("savedCollege", {
      findMany: async () => [{ collegeId: "col-http-1" }],
    });
    mockPrismaDelegate("college", {
      count: async () => 1,
      findMany: async () => [
        {
          id: "col-http-1",
          name: "Alpha Nursing College",
          code: "ANC",
          managementType: "PRIVATE",
          affiliatedUniversity: "KUHS",
          locationMapUrl: "https://maps.app.goo.gl/alpha",
          state: "Kerala",
          district: "Ernakulam",
          city: "Kochi",
          country: "India",
          address: "Main Road, Kochi",
          pincode: "682001",
          isActive: true,
          admissionStartDate: start,
          admissionEndDate: end,
          courses: [
            {
              id: "crs-1",
              name: "B.Sc. Nursing",
              code: "BSCN",
              description: "Undergraduate nursing",
              degreeType: "UG",
              durationYears: 4,
              tuitionFee: 80000,
              bookingFee: 500,
              department: { id: "dep-1", name: "Nursing", code: "NUR" },
              seatQuotas: [{ quotaType: QuotaType.RESERVED, academicYear: "2026-27", availableSeats: 10 }],
            },
          ],
        },
      ],
    });

    const listRes = await httpJson(
      "/student/colleges?managementType=PRIVATE&district=Ernakulam&sortBy=nearest",
      { token }
    );
    assert.equal(listRes.status, 200);
    assert.ok(listRes.json.message?.includes("distance sorting is unavailable"));
    const items = listRes.json.data as unknown as Array<{
      locationMapUrl: string;
      distanceKm: number | null;
      isSaved: boolean;
    }>;
    assert.equal(items[0]?.locationMapUrl, "https://maps.app.goo.gl/alpha");
    assert.equal(items[0]?.distanceKm, null);
    assert.equal(items[0]?.isSaved, true);

    const futureHold = new Date(now.getTime() + 12 * 60_000);
    mockPrismaDelegate("seatHold", { findMany: async () => [] });
    mockPrismaDelegate("auditLog", {
      findMany: async () => [
        {
          entityId: "bkg-detail-1",
          metadata: { bookingFee: 250, convenienceFee: 20, totalAmount: 270 },
        },
      ],
    });
    mockPrismaDelegate("seatBooking", {
      findUnique: async () => ({
        id: "bkg-detail-1",
        bookingCode: "SBK2026001122",
        studentId: "stu-http-1",
        status: BookingStatus.PENDING_PAYMENT,
        bookedAt: now,
        confirmedAt: null,
        cancelledAt: null,
        seatHold: {
          id: "hold-1",
          status: SeatHoldStatus.ACTIVE,
          createdAt: now,
          expiresAt: futureHold,
        },
        seatQuota: {
          quotaType: QuotaType.RESERVED,
          academicYear: "2026-27",
          bookingFee: 250,
          course: {
            id: "crs-1",
            name: "B.Sc. Nursing",
            code: "BSCN",
            bookingFee: 500,
            college: {
              id: "col-http-1",
              name: "Alpha Nursing College",
              code: "ANC",
              district: "Ernakulam",
              city: "Kochi",
              state: "Kerala",
              country: "India",
              address: "Main Road, Kochi",
              website: "https://alpha.example",
              officialPhone: "+91-484-1111111",
              officialEmail: "office@alpha.example",
              locationMapUrl: "https://maps.app.goo.gl/alpha",
              admissionEndDate: end,
            },
          },
        },
        payments: [],
        application: null,
      }),
    });

    const detailRes = await httpJson("/student/bookings/bkg-detail-1", { token });
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.json.data?.categoryName, "Reserved");
    assert.equal(detailRes.json.data?.totalAmount, 270);
    assert.equal(detailRes.json.data?.locationMapUrl, "https://maps.app.goo.gl/alpha");
    assert.equal(
      (detailRes.json.data?.collegeContact as { officialPhone: string }).officialPhone,
      "+91-484-1111111"
    );
    const timelineEvents = (detailRes.json.data?.timeline as Array<{ event: string }>).map(
      (t) => t.event
    );
    assert.deepEqual(timelineEvents, ["SEAT_BLOCKED", "PAYMENT_PENDING"]);
  });

  it("returns receipt over HTTP for isolated confirmed payment fixture", async () => {
    const token = mockAuthenticatedStudentUser();

    mockPrismaDelegate("student", {
      findUnique: async () => ({
        id: "stu-http-1",
        userId: "user-http-1",
        preferredCourse: "B.Sc. Nursing",
        state: "Kerala",
        district: "Ernakulam",
        category: "General Merit",
        user: { id: "user-http-1", fullName: "Anjali S", email: null, phone: "9876543210", isActive: true },
      }),
    });
    mockPrismaDelegate("seatBooking", {
      findUnique: async () => ({
        id: "bkg-paid-http",
        bookingCode: "SBK2026000987",
        studentId: "stu-http-1",
        status: BookingStatus.CONFIRMED,
        seatQuota: {
          quotaType: QuotaType.GENERAL,
          academicYear: "2026-27",
          course: {
            name: "B.Sc. Nursing",
            bookingFee: 500,
            college: { name: "St. Joseph's", city: "Ernakulam", state: "Kerala" },
          },
        },
        seatHold: { id: "hold-paid" },
        payments: [
          {
            id: "pay-1",
            status: PaymentStatus.CAPTURED,
            amount: 520,
            razorpayOrderId: "order_fixture",
            razorpayPaymentId: "pay_fixture",
            paidAt: new Date("2026-12-11T05:00:00Z"),
            createdAt: new Date("2026-12-11T04:55:00Z"),
            metadata: { bookingFee: 500, convenienceFee: 20, paymentMethod: "UPI" },
          },
        ],
      }),
    });

    const receipt = await httpJson("/student/bookings/bkg-paid-http/receipt", { token });
    assert.equal(receipt.status, 200);
    assert.equal(receipt.json.data?.receiptNumber, "RCPT-SBK2026000987");
    assert.equal(receipt.json.data?.bookingStatus, BookingStatus.CONFIRMED);
    assert.equal(receipt.json.data?.pdfAvailable, true);

    const pdfRes = await fetch(`${baseUrl}/api/v1/student/bookings/bkg-paid-http/receipt?format=pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get("content-type"), "application/pdf");
    assert.equal(
      pdfRes.headers.get("content-disposition"),
      'attachment; filename="SeatBlock-Receipt-SBK2026000987.pdf"'
    );
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBytes.subarray(0, 5).toString("utf8"), "%PDF-");
  });

  it("returns normalized states, districts, permanent BSc Nursing dashboard card, and matching college listing over HTTP", async () => {
    const token = mockAuthenticatedStudentUser();

    mockPrismaDelegate("student", {
      findUnique: async () => ({
        id: "stu-http-1",
        userId: "user-http-1",
        preferredCourse: "Engineering",
        state: "Kerala",
        district: "Ernakulam",
        category: "General Merit",
        user: {
          id: "user-http-1",
          fullName: "Anjali S",
          email: null,
          phone: "9876543210",
          isActive: true,
        },
      }),
    });
    mockPrismaDelegate("seatHold", { findMany: async () => [] });
    mockPrismaDelegate("course", { findFirst: async () => ({ id: "crs-eng", name: "Engineering" }) });
    mockPrismaDelegate("notification", { count: async () => 0 });
    mockPrismaDelegate("savedCollege", { findMany: async () => [] });
    mockPrismaDelegate("college", {
      count: async () => 2,
      findMany: async () => [
        {
          id: "col-1",
          name: "St. Joseph's College of Nursing",
          code: "SJCN",
          managementType: "PRIVATE",
          affiliatedUniversity: "KUHS",
          locationMapUrl: null,
          state: "kerala",
          district: "ernakulam",
          city: "Kochi",
          country: "India",
          address: "MG Road",
          pincode: "682011",
          isActive: true,
          admissionStartDate: null,
          admissionEndDate: null,
          courses: [
            {
              id: "c1",
              name: "B.Sc. Nursing",
              code: "BSCN",
              description: null,
              degreeType: "UG",
              durationYears: 4,
              tuitionFee: 80000,
              bookingFee: 500,
              department: null,
              seatQuotas: [],
            },
          ],
        },
        {
          id: "col-2",
          name: "Amrita School of Nursing",
          code: "ASN",
          managementType: "PRIVATE",
          affiliatedUniversity: "KUHS",
          locationMapUrl: null,
          state: " KERALA ",
          district: "ERNAKULAM",
          city: "Aluva",
          country: "India",
          address: "NH Bypass",
          pincode: "683101",
          isActive: true,
          admissionStartDate: null,
          admissionEndDate: null,
          courses: [
            {
              id: "c2",
              name: "Bachelor of Science in Nursing",
              code: "BSN",
              description: null,
              degreeType: "UG",
              durationYears: 4,
              tuitionFee: 90000,
              bookingFee: 500,
              department: null,
              seatQuotas: [],
            },
          ],
        },
      ],
    });

    const statesRes = await httpJson("/student/states", { token });
    assert.equal(statesRes.status, 200);
    assert.deepEqual(statesRes.json.data, [{ id: "kerala", name: "Kerala" }]);

    const districtsRes = await httpJson("/student/districts?state=kerala", { token });
    assert.equal(districtsRes.status, 200);
    assert.deepEqual(districtsRes.json.data, [
      { id: "ernakulam", name: "Ernakulam", state: "Kerala" },
    ]);

    const dashRes = await httpJson("/student/dashboard", { token });
    assert.equal(dashRes.status, 200);
    const cards = dashRes.json.data?.cards as {
      preferredCourse: { title: string; subtitle: string; courseName: string; collegeCount: number };
    };
    assert.equal(cards.preferredCourse.title, "BSc Nursing");
    assert.equal(cards.preferredCourse.subtitle, "Colleges near you");
    assert.equal(cards.preferredCourse.collegeCount, 2);

    const listRes = await httpJson(
      "/student/colleges?state=KERALA&district=Ernakulam&courseName=BSC%20NURSING",
      { token }
    );
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.pagination?.total, cards.preferredCourse.collegeCount);
  });
});
