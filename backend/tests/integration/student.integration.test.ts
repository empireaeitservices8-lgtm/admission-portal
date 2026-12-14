import assert from "node:assert/strict";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import {
  BookingStatus,
  CollegeManagementType,
  PaymentStatus,
  QuotaType,
  SeatHoldStatus,
  UserRole,
} from "@prisma/client";

/**
 * Student-Side Backend Live Database Integration Test Suite
 *
 * SAFETY GUARD: Requires an explicit isolated TEST_DATABASE_URL (distinct from shared DATABASE_URL).
 * Never runs against the shared TiDB Cloud development database to prevent polluting shared team data.
 *
 * Run with an isolated MySQL/TiDB test database:
 *   $env:TEST_DATABASE_URL="mysql://user:pass@host:4000/seatblock_student_test"
 *   npx prisma db push   # (using TEST_DATABASE_URL as DATABASE_URL on that isolated DB)
 *   npm run test:integration
 */
const testDbUrl = process.env.TEST_DATABASE_URL?.trim();
const sharedDbUrl = process.env.DATABASE_URL?.trim();
const hasIsolatedTestDb = Boolean(testDbUrl && testDbUrl !== sharedDbUrl);

if (hasIsolatedTestDb && testDbUrl) {
  process.env.DATABASE_URL = testDbUrl;
}

describe(
  "Student Backend Live Database Integration (Isolated TEST_DATABASE_URL)",
  { skip: !hasIsolatedTestDb },
  () => {
    let server: Server;
    let baseUrl = "";
    let prisma: typeof import("../../src/config/database.js").prisma;
    let connectDatabase: typeof import("../../src/config/database.js").connectDatabase;
    let disconnectDatabase: typeof import("../../src/config/database.js").disconnectDatabase;

    const suffix = Date.now().toString(36);
    const phone1 = `91${String(Date.now()).slice(-8)}`;
    const phone2 = `92${String(Date.now()).slice(-8)}`;

    let token1 = "";
    let token2 = "";
    let student1Id = "";
    let student2Id = "";
    let user1Id = "";
    let user2Id = "";
    let collegeId = "";
    let courseId = "";
    let generalQuotaId = "";
    let lastSeatQuotaId = "";
    let fullQuotaId = "";
    let paidBookingId = "";

    async function api(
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
      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("application/pdf")) {
        return {
          status: res.status,
          headers: res.headers,
          pdf: Buffer.from(await res.arrayBuffer()),
          json: null,
        };
      }
      const json = (await res.json()) as {
        success: boolean;
        code?: string;
        message?: string;
        data?: Record<string, unknown>;
        pagination?: Record<string, unknown>;
      };
      return { status: res.status, headers: res.headers, pdf: null, json };
    }

    before(async () => {
      const dbMod = await import("../../src/config/database.js");
      prisma = dbMod.prisma;
      connectDatabase = dbMod.connectDatabase;
      disconnectDatabase = dbMod.disconnectDatabase;

      const { createApp } = await import("../../src/app.js");
      const { signAccessToken } = await import("../../src/services/token.service.js");

      await connectDatabase();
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

      const u1 = await prisma.user.create({
        data: {
          phone: phone1,
          fullName: "Integration Student One",
          role: UserRole.STUDENT,
          isActive: true,
        },
      });
      const s1 = await prisma.student.create({
        data: {
          userId: u1.id,
          state: "Kerala",
          district: "Ernakulam",
          preferredCourse: "B.Sc. Nursing",
          termsAcceptedAt: new Date(),
        },
      });
      user1Id = u1.id;
      student1Id = s1.id;
      token1 = signAccessToken({ id: u1.id, email: null, role: UserRole.STUDENT }).token;

      const u2 = await prisma.user.create({
        data: {
          phone: phone2,
          fullName: "Integration Student Two",
          role: UserRole.STUDENT,
          isActive: true,
        },
      });
      const s2 = await prisma.student.create({
        data: {
          userId: u2.id,
          state: "Kerala",
          district: "Ernakulam",
          preferredCourse: "B.Sc. Nursing",
          termsAcceptedAt: new Date(),
        },
      });
      student2Id = s2.id;
      user2Id = u2.id;
      token2 = signAccessToken({ id: u2.id, email: null, role: UserRole.STUDENT }).token;

      const now = new Date();
      const college = await prisma.college.create({
        data: {
          name: `Test Nursing Institute ${suffix}`,
          code: `TNI_${suffix}`,
          description: "Isolated test college",
          managementType: CollegeManagementType.PRIVATE,
          city: "Kochi",
          district: "Ernakulam",
          state: "Kerala",
          address: "Test Campus Road",
          pincode: "682001",
          locationMapUrl: "https://maps.app.goo.gl/testLocation",
          affiliatedUniversity: "KUHS",
          approvalInfo: "INC Approved",
          facilities: ["Library", "Hostel"],
          officialPhone: "+91-484-9999999",
          officialEmail: `admissions.${suffix}@test.local`,
          isActive: true,
          admissionStartDate: new Date(now.getTime() - 86400_000),
          admissionEndDate: new Date(now.getTime() + 7 * 86400_000),
          departments: {
            create: { name: "Nursing", code: "NUR" },
          },
        },
        include: { departments: true },
      });
      collegeId = college.id;

      const course = await prisma.course.create({
        data: {
          collegeId: college.id,
          departmentId: college.departments[0]?.id,
          name: "B.Sc. Nursing",
          code: `BSCN_${suffix}`,
          description: "Four-year nursing degree",
          degreeType: "UG",
          durationYears: 4,
          intakeCapacity: 100,
          tuitionFee: 85000,
          bookingFee: 500,
          isActive: true,
        },
      });
      courseId = course.id;

      const [qGen, qLast, qFull] = await Promise.all([
        prisma.seatQuota.create({
          data: {
            courseId: course.id,
            academicYear: "2026-27",
            quotaType: QuotaType.GENERAL,
            totalSeats: 10,
            availableSeats: 10,
            bookingFee: null, // uses Course fallback (500)
          },
        }),
        prisma.seatQuota.create({
          data: {
            courseId: course.id,
            academicYear: "2026-27",
            quotaType: QuotaType.NRI,
            totalSeats: 1,
            availableSeats: 1,
            bookingFee: 1000, // category-specific fee
          },
        }),
        prisma.seatQuota.create({
          data: {
            courseId: course.id,
            academicYear: "2026-27",
            quotaType: QuotaType.RESERVED,
            totalSeats: 5,
            availableSeats: 0,
            bookedSeats: 5,
            bookingFee: 0, // explicit zero fee
          },
        }),
      ]);
      generalQuotaId = qGen.id;
      lastSeatQuotaId = qLast.id;
      fullQuotaId = qFull.id;

      // Separate course + quota for verified-payment fixture so student1's active blocking on courseId isn't rejected as duplicate CONFIRMED booking
      const paidCourse = await prisma.course.create({
        data: {
          collegeId: college.id,
          departmentId: college.departments[0]?.id,
          name: "GNM Nursing",
          code: `GNM_${suffix}`,
          description: "Diploma nursing course",
          degreeType: "DIPLOMA",
          durationYears: 3,
          intakeCapacity: 60,
          tuitionFee: 60000,
          bookingFee: 500,
          isActive: true,
        },
      });
      const paidQuota = await prisma.seatQuota.create({
        data: {
          courseId: paidCourse.id,
          academicYear: "2026-27",
          quotaType: QuotaType.GENERAL,
          totalSeats: 10,
          availableSeats: 9,
          bookedSeats: 1,
          bookingFee: 500,
        },
      });

      // Isolated verified-payment fixture for confirmation & PDF receipt tests
      const paidHold = await prisma.seatHold.create({
        data: {
          seatQuotaId: paidQuota.id,
          studentId: s1.id,
          createdByUserId: u1.id,
          status: SeatHoldStatus.CONVERTED,
          idempotencyKey: `fixture-hold-${suffix}`,
          expiresAt: new Date(now.getTime() + 600_000),
        },
      });
      const paidBooking = await prisma.seatBooking.create({
        data: {
          bookingCode: `SBK2026${String(Date.now()).slice(-6)}`,
          seatQuotaId: paidQuota.id,
          seatHoldId: paidHold.id,
          studentId: s1.id,
          createdByUserId: u1.id,
          status: BookingStatus.CONFIRMED,
          idempotencyKey: `fixture-bkg-${suffix}`,
          confirmedAt: now,
        },
      });
      paidBookingId = paidBooking.id;
      await prisma.payment.create({
        data: {
          bookingId: paidBooking.id,
          studentId: s1.id,
          amount: 520,
          currency: "INR",
          status: PaymentStatus.CAPTURED,
          razorpayOrderId: `order_fix_${suffix}`,
          razorpayPaymentId: `pay_fix_${suffix}`,
          idempotencyKey: `fixture-pay-${suffix}`,
          paidAt: now,
          metadata: { bookingFee: 500, convenienceFee: 20, paymentMethod: "UPI" },
        },
      });
    });

    after(async () => {
      if (hasIsolatedTestDb && prisma) {
        try {
          if (collegeId) {
            const studentIds = [student1Id, student2Id].filter(Boolean);
            await prisma.payment.deleteMany({ where: { bookingId: paidBookingId } });
            if (studentIds.length > 0) {
              await prisma.seatBooking.deleteMany({ where: { studentId: { in: studentIds } } });
              await prisma.seatHold.deleteMany({ where: { studentId: { in: studentIds } } });
            }
            await prisma.college.deleteMany({ where: { id: collegeId } });
          }
          if (user1Id || user2Id) {
            await prisma.user.deleteMany({
              where: { id: { in: [user1Id, user2Id].filter(Boolean) } },
            });
          }
        } finally {
          await new Promise<void>((resolve) => server.close(() => resolve()));
          await disconnectDatabase();
        }
      }
    });

    it("covers dashboard, discovery, seat fees, concurrent last-seat lock, release, saved colleges, and PDF receipt", async () => {
      const dash = await api("/student/dashboard", { token: token1 });
      assert.equal(dash.status, 200);
      assert.ok((dash.json?.data?.cards as { nriSeats: { collegeCount: number } }).nriSeats.collegeCount >= 1);

      const details = await api(`/student/colleges/${collegeId}`, { token: token1 });
      assert.equal(details.status, 200);
      assert.equal(
        (details.json?.data?.college as { locationMapUrl: string }).locationMapUrl,
        "https://maps.app.goo.gl/testLocation"
      );

      const seats = await api(`/student/colleges/${collegeId}/courses/${courseId}/seats`, {
        token: token1,
      });
      assert.equal(seats.status, 200);
      const categories = seats.json?.data?.categories as Array<{
        quotaType: string;
        bookingFee: number;
        canBook: boolean;
      }>;
      const reservedCat = categories.find((c) => c.quotaType === "RESERVED");
      assert.equal(reservedCat?.bookingFee, 0);
      assert.equal(reservedCat?.canBook, false);

      // Full quota rejected
      const fullAttempt = await api("/student/bookings/block", {
        method: "POST",
        token: token1,
        body: { seatQuotaId: fullQuotaId },
      });
      assert.equal(fullAttempt.status, 409);

      // General quota uses Course.bookingFee fallback (500 + 20 = 520) and releases cleanly
      const genBlock = await api("/student/bookings/block", {
        method: "POST",
        token: token1,
        body: { seatQuotaId: generalQuotaId, idempotencyKey: `gen-1-${suffix}` },
      });
      assert.equal(genBlock.status, 201);
      assert.equal(genBlock.json?.data?.totalAmount, 520);
      const genBookingId = String(genBlock.json?.data?.bookingId);
      const genRelease = await api(`/student/bookings/${genBookingId}/release`, {
        method: "POST",
        token: token1,
      });
      assert.equal(genRelease.status, 200);

      // Concurrent race on last available NRI seat: only 1 succeeds (201), other gets 409
      const [r1, r2] = await Promise.all([
        api("/student/bookings/block", {
          method: "POST",
          token: token1,
          body: { seatQuotaId: lastSeatQuotaId, idempotencyKey: `race-1-${suffix}` },
        }),
        api("/student/bookings/block", {
          method: "POST",
          token: token2,
          body: { seatQuotaId: lastSeatQuotaId, idempotencyKey: `race-2-${suffix}` },
        }),
      ]);
      const statuses = [r1.status, r2.status].sort();
      assert.deepEqual(statuses, [201, 409]);

      const winnerToken = r1.status === 201 ? token1 : token2;
      const loserToken = r1.status === 201 ? token2 : token1;
      const winnerBookingId = String(
        (r1.status === 201 ? r1 : r2).json?.data?.bookingId
      );

      // Cross-student access rejected (403)
      const forbiddenDetail = await api(`/student/bookings/${winnerBookingId}`, {
        token: loserToken,
      });
      assert.equal(forbiddenDetail.status, 403);

      // Payment order deferred (503)
      const orderDeferred = await api(`/student/bookings/${winnerBookingId}/payment/order`, {
        method: "POST",
        token: winnerToken,
        body: { paymentMethod: "UPI" },
      });
      assert.equal(orderDeferred.status, 503);
      assert.equal(orderDeferred.json?.code, "PAYMENT_GATEWAY_NOT_CONFIGURED");

      // Release seat restores inventory once
      const rel = await api(`/student/bookings/${winnerBookingId}/release`, {
        method: "POST",
        token: winnerToken,
      });
      assert.equal(rel.status, 200);
      assert.equal(rel.json?.data?.seatRestored, true);

      // Saved college save -> duplicate -> list -> delete
      const save1 = await api("/student/saved-colleges", {
        method: "POST",
        token: token1,
        body: { collegeId },
      });
      assert.equal(save1.status, 201);

      const saveDup = await api("/student/saved-colleges", {
        method: "POST",
        token: token1,
        body: { collegeId },
      });
      assert.equal(saveDup.status, 200);

      const del = await api(`/student/saved-colleges/${collegeId}`, {
        method: "DELETE",
        token: token1,
      });
      assert.equal(del.status, 200);

      // Verified-payment fixture receipt (JSON + PDF)
      const jsonRcpt = await api(`/student/bookings/${paidBookingId}/receipt`, { token: token1 });
      assert.equal(jsonRcpt.status, 200);
      assert.equal(jsonRcpt.json?.data?.pdfAvailable, true);

      const pdfRcpt = await api(`/student/bookings/${paidBookingId}/receipt?format=pdf`, {
        token: token1,
      });
      assert.equal(pdfRcpt.status, 200);
      assert.equal(pdfRcpt.pdf?.subarray(0, 5).toString("utf8"), "%PDF-");
    });

    it("enforces live DB seat inventory concurrency across scheduler expiry, shared booking, release, and quota updates", async () => {
      const academicService = await import("../../src/services/academic.service.js");
      const bookingService = await import("../../src/services/booking.service.js");
      const expiryService = await import("../../src/services/studentBookingExpiry.service.js");

      const concQuota = await prisma.seatQuota.create({
        data: {
          courseId,
          academicYear: "2027-28",
          quotaType: QuotaType.MANAGEMENT,
          totalSeats: 5,
          availableSeats: 5,
          heldSeats: 0,
          bookedSeats: 0,
          bookingFee: 750,
        },
      });

      const superActor = {
        userId: user1Id,
        role: UserRole.SUPER_ADMIN,
        email: null,
        fullName: "Test Super",
        collegeIds: [collegeId],
        consultancyId: null,
        studentId: null,
      };

      try {
        // Test 1: 5 -> 4 -> 5 via real expiry batch
        const blocked = await bookingService.blockSeatForStudent(user1Id, student1Id, {
          seatQuotaId: concQuota.id,
          idempotencyKey: `conc-t1-${suffix}`,
        });
        let q = await prisma.seatQuota.findUniqueOrThrow({ where: { id: concQuota.id } });
        assert.equal(q.availableSeats, 4);
        assert.equal(q.heldSeats, 1);

        await prisma.seatHold.update({
          where: { id: blocked.hold!.id },
          data: { expiresAt: new Date(Date.now() - 10_000) },
        });

        // Test 2 & Test 8: Concurrent batch expiry runs restore seat strictly once
        const [e1, e2] = await Promise.all([
          expiryService.expireAllOverdueHoldsBatch(),
          expiryService.expireAllOverdueHoldsBatch(),
        ]);
        assert.equal(e1.expiredHoldCount + e2.expiredHoldCount, 1);
        q = await prisma.seatQuota.findUniqueOrThrow({ where: { id: concQuota.id } });
        assert.equal(q.availableSeats, 5);
        assert.equal(q.heldSeats, 0);

        // Test 3: Scheduler expiry vs shared bookingService.blockSeatForStudent inline cleanup race
        const b3 = await bookingService.blockSeatForStudent(user1Id, student1Id, {
          seatQuotaId: concQuota.id,
          idempotencyKey: `conc-t3a-${suffix}`,
        });
        await prisma.seatHold.update({
          where: { id: b3.hold!.id },
          data: { expiresAt: new Date(Date.now() - 10_000) },
        });
        await Promise.all([
          expiryService.expireAllOverdueHoldsBatch(),
          bookingService.blockSeatForStudent(user2Id, student2Id, {
            seatQuotaId: concQuota.id,
            idempotencyKey: `conc-t3b-${suffix}`,
          }),
        ]);
        q = await prisma.seatQuota.findUniqueOrThrow({ where: { id: concQuota.id } });
        assert.equal(q.availableSeats, 4);
        assert.equal(q.heldSeats, 1);

        // Test 4: Concurrent cancelMyBooking + expiry race on b3b
        const activeHold = await prisma.seatHold.findFirstOrThrow({
          where: { seatQuotaId: concQuota.id, status: SeatHoldStatus.ACTIVE },
        });
        const activeBooking = await prisma.seatBooking.findFirstOrThrow({
          where: { seatHoldId: activeHold.id },
        });
        await prisma.seatHold.update({
          where: { id: activeHold.id },
          data: { expiresAt: new Date(Date.now() - 5_000) },
        });
        await Promise.allSettled([
          bookingService.cancelMyBooking(user2Id, student2Id, activeBooking.id),
          expiryService.expireAllOverdueHoldsBatch(),
        ]);
        q = await prisma.seatQuota.findUniqueOrThrow({ where: { id: concQuota.id } });
        assert.equal(q.availableSeats, 5);
        assert.equal(q.heldSeats, 0);

        // Test 6: Admin updateSeatQuota respects heldSeats and forbids < allocatedSeats
        const b6 = await bookingService.blockSeatForStudent(user1Id, student1Id, {
          seatQuotaId: concQuota.id,
          idempotencyKey: `conc-t6-${suffix}`,
        });
        await assert.rejects(
          () => academicService.updateSeatQuota(superActor, concQuota.id, { totalSeats: 0 }),
          (err: { code?: string }) => err.code === "INVALID_TOTAL_SEATS"
        );
        const updatedQuota = await academicService.updateSeatQuota(superActor, concQuota.id, {
          totalSeats: 8,
        });
        assert.equal(updatedQuota.heldSeats, 1);
        assert.equal(updatedQuota.availableSeats, 7);
        await bookingService.cancelMyBooking(user1Id, student1Id, b6.id);

        // Test 7: Paid booking fixture remains CONFIRMED after scheduler sweep
        await expiryService.expireAllOverdueHoldsBatch();
        const fixtureCheck = await prisma.seatBooking.findUniqueOrThrow({
          where: { id: paidBookingId },
        });
        assert.equal(fixtureCheck.status, BookingStatus.CONFIRMED);

        // Test 9: Real MySQL transaction rollback leaves inventory & holds intact on failure
        const beforeRollback = await prisma.seatQuota.findUniqueOrThrow({ where: { id: concQuota.id } });
        await assert.rejects(() =>
          prisma.$transaction(async (tx) => {
            await tx.seatQuota.updateMany({
              where: { id: concQuota.id, availableSeats: { gte: 1 } },
              data: { availableSeats: { decrement: 1 }, heldSeats: { increment: 1 } },
            });
            await tx.seatHold.create({
              data: {
                seatQuotaId: concQuota.id,
                studentId: student1Id,
                createdByUserId: user1Id,
                status: SeatHoldStatus.ACTIVE,
                idempotencyKey: `rb-hold-${suffix}`,
                expiresAt: new Date(Date.now() + 60_000),
              },
            });
            throw new Error("Simulated transaction abort");
          })
        );
        const afterRollback = await prisma.seatQuota.findUniqueOrThrow({ where: { id: concQuota.id } });
        assert.equal(afterRollback.availableSeats, beforeRollback.availableSeats);
        assert.equal(afterRollback.heldSeats, beforeRollback.heldSeats);
        const leakedHold = await prisma.seatHold.findFirst({
          where: { idempotencyKey: `rb-hold-${suffix}` },
        });
        assert.equal(leakedHold, null);

        // Test 10: Expiry reminder notification (<5 min left) & scheduler cycle notification on expiry
        const bSoon = await bookingService.blockSeatForStudent(user1Id, student1Id, {
          seatQuotaId: concQuota.id,
          idempotencyKey: `conc-t10-${suffix}`,
        });
        await prisma.seatHold.update({
          where: { id: bSoon.hold!.id },
          data: { expiresAt: new Date(Date.now() + 3 * 60_000) },
        });
        const reminderCycle = await expiryService.runStudentExpiryCycle();
        assert.ok(reminderCycle.remindersCreated >= 1);

        await prisma.seatHold.update({
          where: { id: bSoon.hold!.id },
          data: { expiresAt: new Date(Date.now() - 5_000) },
        });
        const expCycle = await expiryService.runStudentExpiryCycle();
        assert.ok((expCycle.expiry?.expiredHoldCount ?? 0) >= 1);
        const afterExpCycle = await prisma.seatQuota.findUniqueOrThrow({ where: { id: concQuota.id } });
        assert.equal(afterExpCycle.availableSeats, 8);
        assert.equal(afterExpCycle.heldSeats, 0);

        // Test 11: Periodic background scheduler interval expires overdue hold automatically without any client call
        await academicService.updateSeatQuota(superActor, concQuota.id, { totalSeats: 5 });
        const bSched = await bookingService.blockSeatForStudent(user2Id, student2Id, {
          seatQuotaId: concQuota.id,
          idempotencyKey: `conc-t11-${suffix}`,
        });
        // Verify default 15-minute reservation window on created hold
        const holdDurationMs = bSched.hold!.expiresAt.getTime() - Date.now();
        assert.ok(holdDurationMs > 14 * 60_000 && holdDurationMs <= 15 * 60_000 + 5_000);

        let qSched = await prisma.seatQuota.findUniqueOrThrow({ where: { id: concQuota.id } });
        assert.equal(qSched.availableSeats, 4);
        assert.equal(qSched.heldSeats, 1);

        await prisma.seatHold.update({
          where: { id: bSched.hold!.id },
          data: { expiresAt: new Date(Date.now() - 2_000) },
        });

        const stopSched = expiryService.startStudentExpiryScheduler(120, { runOnStart: false });
        try {
          await new Promise((resolve) => setTimeout(resolve, 350));
        } finally {
          stopSched();
        }

        qSched = await prisma.seatQuota.findUniqueOrThrow({ where: { id: concQuota.id } });
        assert.equal(qSched.availableSeats, 5);
        assert.equal(qSched.heldSeats, 0);
        const expiredSchedBooking = await prisma.seatBooking.findUniqueOrThrow({ where: { id: bSched.id } });
        assert.equal(expiredSchedBooking.status, BookingStatus.CANCELLED);
        const expiredNotif = await prisma.notification.findFirst({
          where: { userId: user2Id },
          orderBy: { createdAt: "desc" },
        });
        assert.ok(expiredNotif);
      } finally {
        await prisma.notification.deleteMany({
          where: { userId: { in: [user1Id, user2Id] } },
        });
        await prisma.seatBooking.deleteMany({
          where: { seatQuotaId: concQuota.id, studentId: { in: [student1Id, student2Id] } },
        });
        await prisma.seatHold.deleteMany({ where: { seatQuotaId: concQuota.id } });
        await prisma.seatQuota.deleteMany({ where: { id: concQuota.id } });
      }
    });

    it("enforces duplicate phone/email 409 and concurrent registration race safety on live DB", async () => {
      const regPhoneA = `93${String(Date.now()).slice(-8)}`;
      const regPhoneB = `94${String(Date.now()).slice(-8)}`;
      const regPhoneC = `95${String(Date.now()).slice(-8)}`;
      const regEmail = `dup.${suffix}@test.local`;
      const createdUserIds: string[] = [];

      try {
        // 1. Register new student without email or password -> 201 Created
        const reg1 = await api("/auth/register/student", {
          method: "POST",
          body: {
            fullName: "Reg Student A",
            phone: regPhoneA,
            state: "Kerala",
            district: "Ernakulam",
            preferredCourse: "B.Sc. Nursing",
            termsAccepted: true,
          },
        });
        assert.equal(reg1.status, 201);
        const userA = reg1.json?.data?.user as { id: string } | undefined;
        if (userA?.id) createdUserIds.push(userA.id);

        // 2. Second student without email -> 201 Created
        const reg2 = await api("/auth/register/student", {
          method: "POST",
          body: {
            fullName: "Reg Student B",
            phone: regPhoneB,
            termsAccepted: true,
          },
        });
        assert.equal(reg2.status, 201);
        const userB = reg2.json?.data?.user as { id: string } | undefined;
        if (userB?.id) createdUserIds.push(userB.id);

        // 3. Duplicate mobile number -> 409 PHONE_ALREADY_REGISTERED
        const dupPhone = await api("/auth/register/student", {
          method: "POST",
          body: {
            fullName: "Dup Phone",
            phone: regPhoneA,
            termsAccepted: true,
          },
        });
        assert.equal(dupPhone.status, 409);
        assert.equal(dupPhone.json?.code, "PHONE_ALREADY_REGISTERED");

        // 4. Register student with email, then attempt duplicate email with different phone -> 409
        const regC = await api("/auth/register/student", {
          method: "POST",
          body: {
            fullName: "Reg Student C",
            phone: regPhoneC,
            email: regEmail,
            termsAccepted: true,
          },
        });
        assert.equal(regC.status, 201);
        const userC = regC.json?.data?.user as { id: string } | undefined;
        if (userC?.id) createdUserIds.push(userC.id);

        const dupEmail = await api("/auth/register/student", {
          method: "POST",
          body: {
            fullName: "Dup Email",
            phone: `96${String(Date.now()).slice(-8)}`,
            email: regEmail.toUpperCase(),
            termsAccepted: true,
          },
        });
        assert.equal(dupEmail.status, 409);
        assert.equal(dupEmail.json?.code, "EMAIL_ALREADY_REGISTERED");

        // 5. Concurrent duplicate phone registration -> strictly one 201 and one 409
        const racePhone = `97${String(Date.now()).slice(-8)}`;
        const [r1, r2] = await Promise.all([
          api("/auth/register/student", {
            method: "POST",
            body: { fullName: "Race 1", phone: racePhone, termsAccepted: true },
          }),
          api("/auth/register/student", {
            method: "POST",
            body: { fullName: "Race 2", phone: racePhone, termsAccepted: true },
          }),
        ]);
        const raceStatuses = [r1.status, r2.status].sort();
        assert.deepEqual(raceStatuses, [201, 409]);
        const winner = r1.status === 201 ? r1 : r2;
        const loser = r1.status === 201 ? r2 : r1;
        assert.equal(loser.json?.code, "PHONE_ALREADY_REGISTERED");
        const winnerUser = winner.json?.data?.user as { id: string } | undefined;
        if (winnerUser?.id) createdUserIds.push(winnerUser.id);
      } finally {
        if (createdUserIds.length > 0) {
          await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
        }
      }
    });
  }
);
