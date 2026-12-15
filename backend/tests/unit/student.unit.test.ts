import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  BookingStatus,
  NotificationChannel,
  NotificationStatus,
  PaymentStatus,
  QuotaType,
  SeatHoldStatus,
} from "@prisma/client";
import { prisma } from "../../src/config/database.js";
import * as studentBookingService from "../../src/services/studentBooking.service.js";
import * as studentBookingExpiryService from "../../src/services/studentBookingExpiry.service.js";
import * as studentCollegeService from "../../src/services/studentCollege.service.js";
import * as studentDashboardService from "../../src/services/studentDashboard.service.js";
import * as studentNotificationService from "../../src/services/studentNotification.service.js";
import * as studentPaymentService from "../../src/services/studentPayment.service.js";
import * as studentSavedCollegeService from "../../src/services/studentSavedCollege.service.js";
import {
  blockStudentSeatSchema,
  listStudentCollegesQuerySchema,
  updateStudentPreferencesSchema,
} from "../../src/validators/student.validator.js";

type RestoreFn = () => void;
const restorers: RestoreFn[] = [];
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

function mockPrismaMethod(
  key: "$transaction" | "$queryRaw" | "$executeRaw",
  fn: unknown
) {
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

afterEach(() => {
  while (restorers.length > 0) {
    const restore = restorers.pop();
    restore?.();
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

function createMockStudentRecord(overrides?: Partial<{
  id: string;
  userId: string;
  preferredCourse: string | null;
  state: string | null;
  district: string | null;
  category: string | null;
}>) {
  return {
    id: overrides?.id ?? "stu-1",
    userId: overrides?.userId ?? "user-1",
    preferredCourse:
      overrides?.preferredCourse === undefined ? "B.Tech" : overrides.preferredCourse,
    state: overrides?.state === undefined ? "Kerala" : overrides.state,
    district: overrides?.district === undefined ? "Ernakulam" : overrides.district,
    category: overrides?.category === undefined ? "General Merit" : overrides.category,
    user: {
      id: overrides?.userId ?? "user-1",
      fullName: "Anjali S",
      email: "anjali@example.com",
      phone: "9876543210",
      isActive: true,
    },
  };
}

describe("Student Backend - Validators & Geographic Helpers", () => {
  it("validates query pairs for latitude/longitude and rejects single coordinate", () => {
    const invalid = listStudentCollegesQuerySchema.safeParse({
      query: { latitude: "9.98" },
    });
    assert.equal(invalid.success, false);

    const valid = listStudentCollegesQuerySchema.safeParse({
      query: { latitude: "9.9816", longitude: "76.2999", admissionOpen: "true" },
    });
    assert.equal(valid.success, true);
  });

  it("validates blockSeat payload requires seatQuotaId or college/course/category", () => {
    const invalid = blockStudentSeatSchema.safeParse({ body: { collegeId: "col-1" } });
    assert.equal(invalid.success, false);

    const valid = blockStudentSeatSchema.safeParse({
      body: { collegeId: "col-1", courseId: "crs-1", quotaType: QuotaType.GENERAL },
    });
    assert.equal(valid.success, true);
  });

  it("rejects empty preference updates", () => {
    const res = updateStudentPreferencesSchema.safeParse({ body: {} });
    assert.equal(res.success, false);
  });

  it("calculates straight-line Haversine distance accurately and returns null for missing coords", () => {
    const missing = studentCollegeService.calculateHaversineDistanceKm(9.98, 76.29, null, null);
    assert.equal(missing, null);

    // Kochi (9.9312, 76.2673) to Aluva (10.1004, 76.3570) is ~21.2 km
    const km = studentCollegeService.calculateHaversineDistanceKm(
      9.9312,
      76.2673,
      10.1004,
      76.357
    );
    assert.ok(km !== null && km > 18 && km < 25);
  });

  it("maps QuotaType.RESERVED separately from SCHOLARSHIP and resolves RESERVED filter", () => {
    assert.equal(studentCollegeService.formatQuotaCategoryName(QuotaType.RESERVED), "Reserved");
    assert.equal(studentCollegeService.formatQuotaCategoryName(QuotaType.SCHOLARSHIP), "Scholarship");
    assert.equal(studentCollegeService.resolveQuotaTypeFilter("RESERVED"), QuotaType.RESERVED);
    assert.equal(studentCollegeService.resolveQuotaTypeFilter("RESERVED_SC_ST"), QuotaType.RESERVED);
    assert.equal(studentCollegeService.resolveQuotaTypeFilter("SCHOLARSHIP"), QuotaType.SCHOLARSHIP);
  });
});

describe("Student Backend - Dashboard & College Discovery", () => {
  it("always returns permanent BSc Nursing second card regardless of preferredCourse and preserves student preferredCourse", async () => {
    for (const pref of ["Engineering", "BCA", "MBA", "BSc Nursing"]) {
      mockPrismaDelegate("student", {
        findUnique: async () =>
          createMockStudentRecord({ preferredCourse: pref, state: "Kerala", district: "Ernakulam" }),
      });
      mockPrismaDelegate("seatHold", {
        findMany: async () => [],
      });
      mockPrismaDelegate("course", {
        findFirst: async () => ({ id: `crs-${pref}`, name: pref }),
      });

      const capturedFindWheres: Array<Record<string, unknown>> = [];
      let callIndex = 0;
      mockPrismaDelegate("college", {
        count: async () => {
          callIndex += 1;
          if (callIndex === 1) return 4; // admissionStarted
          return 1; // nriSeats
        },
        findMany: async (args: { where: Record<string, unknown> }) => {
          capturedFindWheres.push(args.where);
          return [
            {
              id: "col-1",
              state: "Kerala",
              district: "Ernakulam",
              city: "Kochi",
              courses: [
                { name: "B.Sc. Nursing", code: "BSCN" },
                { name: "BSc-Nursing", code: "BSCN2" }, // duplicate within same college -> counted once
              ],
            },
            {
              id: "col-2",
              state: " kerala ",
              district: "ERNAKULAM",
              city: "Aluva",
              courses: [{ name: "Bachelor of Science in Nursing", code: "BSN1" }],
            },
            {
              id: "col-3-excluded",
              state: "Kerala",
              district: "Ernakulam",
              city: "Kochi",
              courses: [
                { name: "MSc Nursing", code: "MSCN" },
                { name: "Post Basic BSc Nursing", code: "PBBSCN" },
                { name: "GNM", code: "GNM" },
                { name: "Diploma in Nursing", code: "DNUR" },
              ],
            },
          ];
        },
      });
      mockPrismaDelegate("notification", {
        count: async () => 3,
      });

      const dashboard = await studentDashboardService.getStudentDashboard("user-1", {});
      assert.equal(dashboard.student.initials, "AS");
      assert.equal(dashboard.preferredCourse?.name, pref);
      assert.deepEqual(Object.keys(dashboard.cards), [
        "admissionStarted",
        "preferredCourse",
        "nriSeats",
      ]);
      assert.equal(dashboard.cards.admissionStarted.collegeCount, 4);
      assert.equal(dashboard.cards.preferredCourse.title, "BSc Nursing");
      assert.equal(dashboard.cards.preferredCourse.subtitle, "Colleges near you");
      assert.equal(dashboard.cards.preferredCourse.courseName, "BSc Nursing");
      assert.equal(dashboard.cards.preferredCourse.collegeCount, 2);
      assert.equal(dashboard.cards.nriSeats.collegeCount, 1);
      assert.equal(dashboard.unreadNotificationCount, 3);

      const bscWhere = capturedFindWheres[0]?.courses as {
        some: { OR: Array<{ name?: { contains: string }; code?: { contains: string } }> };
      };
      const patterns = bscWhere.some.OR.map((item) => item.name?.contains ?? item.code?.contains);
      assert.ok(patterns.includes("nursing"));
    }
  });

  it("updates BSc Nursing card count when location changes, returns 0 when none exist, and matches equivalent course names in college listing", async () => {
    mockPrismaDelegate("student", {
      findUnique: async () =>
        createMockStudentRecord({ preferredCourse: "MBA", state: "Kerala", district: "Ernakulam" }),
    });
    mockPrismaDelegate("seatHold", { findMany: async () => [] });
    mockPrismaDelegate("course", { findFirst: async () => ({ id: "crs-mba", name: "MBA" }) });
    mockPrismaDelegate("notification", { count: async () => 0 });

    const seenStates: Array<unknown> = [];
    mockPrismaDelegate("college", {
      count: async (args: { where: { state?: unknown } }) => {
        seenStates.push(args.where.state);
        return 0;
      },
      findMany: async (args: { where: { state?: unknown } }) => {
        seenStates.push(args.where.state);
        return [];
      },
    });

    const dashOtherLocation = await studentDashboardService.getStudentDashboard("user-1", {
      state: "Karnataka",
      district: "Bengaluru",
    });
    assert.deepEqual(dashOtherLocation.location, { state: "Karnataka", district: "Bengaluru" });
    assert.equal(dashOtherLocation.cards.preferredCourse.title, "BSc Nursing");
    assert.equal(dashOtherLocation.cards.preferredCourse.collegeCount, 0);
    assert.ok(
      seenStates.some(
        (item) =>
          typeof item === "object" &&
          item !== null &&
          "contains" in item &&
          (item as { contains: string }).contains === "karnataka"
      )
    );

    // Verify GET /student/colleges?courseName=BSc Nursing filters all equivalent BSc Nursing variants
    mockPrismaDelegate("savedCollege", { findMany: async () => [] });
    let capturedCollegeWhere: Record<string, unknown> | undefined;
    mockPrismaDelegate("college", {
      count: async () => 0,
      findMany: async (args: { where: Record<string, unknown> }) => {
        capturedCollegeWhere = args.where;
        return [];
      },
    });

    await studentCollegeService.listStudentColleges("user-1", {
      courseName: "BSc Nursing",
      state: "kerala",
      district: "ernakulam",
      page: 1,
      limit: 10,
    });
    const cFilter = (
      capturedCollegeWhere?.courses as {
        some: { OR: Array<{ name?: { contains: string }; code?: { contains: string } }> };
      }
    ).some.OR;
    const listPatterns = cFilter.map((entry) => entry.name?.contains ?? entry.code?.contains);
    assert.ok(listPatterns.includes("nursing"));
  });

  it("filters colleges by availability and excludes CONSULTANCY quota from seat categories", async () => {
    const now = new Date();
    const past = new Date(now.getTime() - 86400000);
    const future = new Date(now.getTime() + 86400000);

    mockPrismaDelegate("college", {
      findUnique: async () => ({
        id: "col-1",
        name: "St. Joseph's College of Nursing",
        isActive: true,
        admissionStartDate: past,
        admissionEndDate: future,
      }),
    });
    mockPrismaDelegate("course", {
      findFirst: async () => ({
        id: "crs-1",
        name: "B.Sc. Nursing",
        code: "BSCN",
        bookingFee: 500,
        seatQuotas: [
          {
            id: "q-gen",
            quotaType: QuotaType.GENERAL,
            academicYear: "2026-27",
            totalSeats: 60,
            availableSeats: 28,
            heldSeats: 2,
            bookedSeats: 30,
            bookingFee: null, // fallback to Course.bookingFee (500)
          },
          {
            id: "q-nri",
            quotaType: QuotaType.NRI,
            academicYear: "2026-27",
            totalSeats: 20,
            availableSeats: 0,
            heldSeats: 0,
            bookedSeats: 20,
            bookingFee: 1000, // category-specific fee override
          },
          {
            id: "q-res",
            quotaType: QuotaType.RESERVED,
            academicYear: "2026-27",
            totalSeats: 15,
            availableSeats: 10,
            heldSeats: 0,
            bookedSeats: 5,
            bookingFee: 0, // explicit 0 fee preserved (convenienceFee = 0)
          },
        ],
      }),
    });

    const seats = await studentCollegeService.getStudentCourseSeats("col-1", "crs-1");
    assert.equal(seats.categories.length, 3);
    assert.equal(seats.categories[0]?.bookingFee, 500);
    assert.equal(seats.categories[0]?.convenienceFee, 20);
    assert.equal(seats.categories[0]?.totalAmount, 520);
    assert.equal(seats.categories[0]?.feeSource, "COURSE");
    assert.equal(seats.categories[0]?.canBook, true);
    assert.equal(seats.categories[1]?.bookingFee, 1000);
    assert.equal(seats.categories[1]?.totalAmount, 1020);
    assert.equal(seats.categories[1]?.status, "FULL");
    assert.equal(seats.categories[1]?.isFull, true);
    assert.equal(seats.categories[1]?.canBook, false);
    assert.equal(seats.categories[2]?.categoryName, "Reserved");
    assert.equal(seats.categories[2]?.bookingFee, 0);
    assert.equal(seats.categories[2]?.convenienceFee, 0);
    assert.equal(seats.categories[2]?.totalAmount, 0);
    assert.equal(seats.categories[2]?.feeSource, "QUOTA");
  });

  it("integrates real College metadata, locationMapUrl, Course description, and facilities in details", async () => {
    const now = new Date();
    const past = new Date(now.getTime() - 86400000);
    const future = new Date(now.getTime() + 86400000);

    mockPrismaDelegate("student", {
      findUnique: async () => createMockStudentRecord(),
    });
    mockPrismaDelegate("savedCollege", {
      findUnique: async () => ({ id: "sc-1" }),
    });
    mockPrismaDelegate("college", {
      findUnique: async () => ({
        id: "col-meta-1",
        name: "St. Joseph's College of Nursing",
        code: "SJCN",
        description: "Premier nursing college with hospital attachments.",
        managementType: "PRIVATE",
        district: "Ernakulam",
        city: "Kochi",
        state: "Kerala",
        country: "India",
        address: "MG Road, Ernakulam",
        pincode: "682011",
        locationMapUrl: "https://maps.app.goo.gl/exampleCollege",
        affiliatedUniversity: "KUHS",
        approvalInfo: "INC Approved",
        accreditation: "NAAC A+",
        facilities: ["Library", "Hostel", "Clinical training"],
        officialPhone: "+91-484-2222222",
        officialEmail: "admissions@stjoseph.example",
        website: "https://stjoseph.example",
        isActive: true,
        admissionStartDate: past,
        admissionEndDate: future,
        departments: [{ id: "dep-1", name: "Nursing", code: "NUR" }],
        courses: [
          {
            id: "crs-1",
            name: "B.Sc. Nursing",
            code: "BSCN",
            description: "4-year undergraduate nursing program.",
            degreeType: "UG",
            departmentId: "dep-1",
            department: { id: "dep-1", name: "Nursing", code: "NUR" },
            durationYears: 4,
            intakeCapacity: 60,
            tuitionFee: 85000,
            bookingFee: 500,
            seatQuotas: [
              { id: "q-1", academicYear: "2026-27", quotaType: QuotaType.GENERAL, totalSeats: 60, availableSeats: 18 },
            ],
          },
        ],
      }),
    });

    const details = await studentCollegeService.getStudentCollegeDetails("user-1", "col-meta-1", {});
    assert.equal(details.college.managementType, "PRIVATE");
    assert.equal(details.college.district, "Ernakulam");
    assert.equal(details.college.pincode, "682011");
    assert.equal(details.college.locationMapUrl, "https://maps.app.goo.gl/exampleCollege");
    assert.equal(details.college.affiliatedUniversity, "KUHS");
    assert.equal(details.college.approvalInfo, "INC Approved");
    assert.deepEqual(details.facilities, ["Library", "Hostel", "Clinical training"]);
    assert.equal(details.contact.officialPhone, "+91-484-2222222");
    assert.equal(details.selectedCourse?.description, "4-year undergraduate nursing program.");
    assert.equal(details.studentContext.isSaved, true);
  });

  it("deduplicates states and districts case-insensitively with lowercase IDs, formatted names, and sorted output", async () => {
    mockPrismaDelegate("college", {
      findMany: async () => [
        { state: "tamil   nadu" },
        { state: "kerala" },
        { state: "Kerala" },
        { state: "KERALA" },
        { state: " Kerala" },
        { state: "kerala " },
        { state: "JAMMU AND KASHMIR" },
        { state: "TAMIL NADU" },
        { state: "" },
        { state: "   " },
        { state: null as unknown as string },
      ],
    });

    const states = await studentDashboardService.getAvailableStates();
    assert.deepEqual(states, [
      { id: "jammu and kashmir", name: "Jammu and Kashmir" },
      { id: "kerala", name: "Kerala" },
      { id: "tamil nadu", name: "Tamil Nadu" },
    ]);

    let capturedDistrictWhere: Record<string, unknown> | undefined;
    mockPrismaDelegate("college", {
      findMany: async (args: { where: Record<string, unknown> }) => {
        capturedDistrictWhere = args.where;
        return [
          { state: "KERALA", district: "trivandrum", city: "Trivandrum" },
          { state: " kerala ", district: "Ernakulam", city: "Kochi" },
          { state: "Kerala", district: "ERNAKULAM ", city: "Kochi" },
          { state: "tamil nadu", district: "Chennai", city: "Chennai" },
          { state: "kerala", district: "   ", city: "" },
        ];
      },
    });

    const districts = await studentDashboardService.getDistrictsByState({ state: "kerala" });
    assert.deepEqual(capturedDistrictWhere?.state, { contains: "kerala" });
    assert.deepEqual(districts, [
      { id: "ernakulam", name: "Ernakulam", state: "Kerala" },
      { id: "trivandrum", name: "Trivandrum", state: "Kerala" },
    ]);
  });

  it("applies case-insensitive trimmed state and district filters across courses and colleges", async () => {
    let capturedCourseWhere: Record<string, unknown> | undefined;
    mockPrismaDelegate("course", {
      findMany: async (args: { where: Record<string, unknown> }) => {
        capturedCourseWhere = args.where;
        return [];
      },
    });

    await studentDashboardService.getAvailableCoursesForStudents({
      state: " Kerala ",
      district: " ERNAKULAM ",
      page: 1,
      limit: 20,
    });
    const collegeRelation = capturedCourseWhere?.college as Record<string, unknown>;
    assert.deepEqual(collegeRelation.state, { contains: "kerala" });
    assert.deepEqual(collegeRelation.OR, [
      { district: { contains: "ernakulam" } },
      { city: { contains: "ernakulam" } },
    ]);

    mockPrismaDelegate("student", {
      findUnique: async () => createMockStudentRecord(),
    });
    mockPrismaDelegate("savedCollege", {
      findMany: async () => [],
    });

    const capturedCollegeWheres: Array<Record<string, unknown>> = [];
    mockPrismaDelegate("college", {
      count: async () => 1,
      findMany: async (args: { where: Record<string, unknown> }) => {
        capturedCollegeWheres.push(args.where);
        return [
          {
            id: "col-kerala-1",
            name: "Alpha Nursing College",
            code: "ANC",
            managementType: "PRIVATE",
            affiliatedUniversity: "KUHS",
            locationMapUrl: null,
            state: "Kerala",
            district: "Ernakulam",
            city: "Kochi",
            country: "India",
            address: null,
            pincode: null,
            isActive: true,
            admissionStartDate: null,
            admissionEndDate: null,
            courses: [],
          },
        ];
      },
    });

    for (const variant of ["kerala", "Kerala", "KERALA", " Kerala "]) {
      await studentCollegeService.listStudentColleges("user-1", {
        state: variant,
        district: "Ernakulam",
        page: 1,
        limit: 10,
      });
    }

    assert.equal(capturedCollegeWheres.length, 4);
    for (const where of capturedCollegeWheres) {
      assert.deepEqual(where.state, { contains: "kerala" });
    }
  });
});

describe("Student Backend - Atomic Seat Blocking, Expiry & Release", () => {
  it("blocks a seat with 15-minute expiry and computes fee breakdown", async () => {
    const now = new Date();
    const start = new Date(now.getTime() - 86400000);
    const end = new Date(now.getTime() + 86400000);

    mockPrismaDelegate("student", {
      findUnique: async () => createMockStudentRecord(),
    });
    mockPrismaDelegate("seatHold", {
      findMany: async () => [],
    });
    mockPrismaDelegate("seatQuota", {
      findFirst: async () => ({
        id: "quota-1",
        courseId: "crs-1",
        academicYear: "2026-27",
        quotaType: QuotaType.GENERAL,
        availableSeats: 5,
        course: {
          id: "crs-1",
          name: "B.Sc. Nursing",
          code: "BSCN",
          isActive: true,
          bookingFee: 500,
          collegeId: "col-1",
          college: {
            id: "col-1",
            name: "St. Joseph's College of Nursing",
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

    mockPrismaMethod("$transaction", async (cb: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        seatBooking: {
          findFirst: async () => null,
          create: async (args: { data: { bookingCode: string; bookedAt: Date } }) => ({
            id: "bkg-1",
            bookingCode: args.data.bookingCode,
            status: BookingStatus.PENDING_PAYMENT,
            bookedAt: args.data.bookedAt,
            confirmedAt: null,
            cancelledAt: null,
            seatQuota: {
              id: "quota-1",
              quotaType: QuotaType.GENERAL,
              academicYear: "2026-27",
              course: {
                id: "crs-1",
                name: "B.Sc. Nursing",
                code: "BSCN",
                bookingFee: 500,
                college: {
                  id: "col-1",
                  name: "St. Joseph's College of Nursing",
                  code: "SJCN",
                  city: "Ernakulam",
                  state: "Kerala",
                  admissionEndDate: end,
                },
                department: null,
              },
            },
            seatHold: {
              id: "hold-1",
              status: SeatHoldStatus.ACTIVE,
              createdAt: args.data.bookedAt,
              expiresAt: new Date(args.data.bookedAt.getTime() + 15 * 60 * 1000),
            },
            payments: [],
            application: null,
          }),
        },
        seatQuota: {
          updateMany: async () => ({ count: 1 }),
        },
        seatHold: {
          create: async (args: { data: { expiresAt: Date } }) => ({
            id: "hold-1",
            expiresAt: args.data.expiresAt,
          }),
        },
        auditLog: {
          create: async () => ({ id: "aud-1" }),
        },
        notification: {
          findMany: async () => [],
          create: async () => ({ id: "notif-1" }),
        },
      };
      return cb(tx);
    });

    const res = await studentBookingService.blockStudentSeat("user-1", {
      collegeId: "col-1",
      courseId: "crs-1",
      quotaType: QuotaType.GENERAL,
    });

    assert.equal(res.bookingId, "bkg-1");
    assert.ok(res.bookingReference.startsWith("SBK"));
    assert.equal(res.displayStatus, "BLOCKED");
    assert.equal(res.bookingFee, 500);
    assert.equal(res.convenienceFee, 20);
    assert.equal(res.totalAmount, 520);
    assert.ok(res.remainingSeconds >= 895 && res.remainingSeconds <= 900);
  });

  it("prevents double booking with 409 SEAT_UNAVAILABLE when atomic update count is 0", async () => {
    const now = new Date();
    const start = new Date(now.getTime() - 86400000);
    const end = new Date(now.getTime() + 86400000);

    mockPrismaDelegate("student", {
      findUnique: async () => createMockStudentRecord(),
    });
    mockPrismaDelegate("seatHold", { findMany: async () => [] });
    mockPrismaDelegate("seatQuota", {
      findFirst: async () => ({
        id: "quota-1",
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
            name: "St. Joseph's College of Nursing",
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

    mockPrismaMethod("$transaction", async (cb: (tx: unknown) => Promise<unknown>) => {
      return cb({
        seatBooking: { findFirst: async () => null },
        seatQuota: { updateMany: async () => ({ count: 0 }) },
      });
    });

    await assert.rejects(
      () =>
        studentBookingService.blockStudentSeat("user-1", {
          collegeId: "col-1",
          courseId: "crs-1",
          quotaType: QuotaType.GENERAL,
        }),
      (err: unknown) => {
        const appErr = err as { statusCode?: number; code?: string };
        return appErr.statusCode === 409 && appErr.code === "SEAT_UNAVAILABLE";
      }
    );
  });

  it("blocks CONSULTANCY quota direct student booking with 403", async () => {
    mockPrismaDelegate("student", {
      findUnique: async () => createMockStudentRecord(),
    });
    mockPrismaDelegate("seatHold", { findMany: async () => [] });
    mockPrismaDelegate("seatQuota", {
      findUnique: async () => ({
        id: "quota-c",
        courseId: "crs-1",
        academicYear: "2026-27",
        quotaType: QuotaType.CONSULTANCY,
        availableSeats: 5,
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
            code: "SJ",
            city: "Ernakulam",
            state: "Kerala",
            isActive: true,
            admissionStartDate: new Date(Date.now() - 10000),
            admissionEndDate: new Date(Date.now() + 100000),
          },
        },
      }),
    });

    await assert.rejects(
      () => studentBookingService.blockStudentSeat("user-1", { seatQuotaId: "quota-c" }),
      (err: unknown) => (err as { statusCode?: number }).statusCode === 403
    );
  });

  it("expires overdue hold atomically, restores 1 seat, and skips confirmed/paid holds", async () => {
    const expiredAt = new Date(Date.now() - 60_000);
    let quotaRestoredCount = 0;

    mockPrismaDelegate("seatHold", {
      findMany: async () => [{ id: "hold-expired" }, { id: "hold-paid" }],
    });

    mockPrismaMethod("$transaction", async (cb: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        seatHold: {
          findUnique: async ({ where }: { where: { id: string } }) => {
            if (where.id === "hold-paid") {
              return {
                id: "hold-paid",
                status: SeatHoldStatus.ACTIVE,
                expiresAt: expiredAt,
                seatQuotaId: "q-1",
                student: { id: "stu-1", userId: "user-1" },
                seatQuota: {
                  course: { college: { name: "Test College" } },
                },
                booking: {
                  id: "bkg-paid",
                  bookingCode: "SBK2026000002",
                  status: BookingStatus.CONFIRMED,
                  payments: [{ status: PaymentStatus.CAPTURED }],
                },
              };
            }
            return {
              id: "hold-expired",
              status: SeatHoldStatus.ACTIVE,
              expiresAt: expiredAt,
              seatQuotaId: "q-1",
              student: { id: "stu-1", userId: "user-1" },
              seatQuota: {
                course: { college: { name: "Test College" } },
              },
              booking: {
                id: "bkg-exp",
                bookingCode: "SBK2026000001",
                status: BookingStatus.PENDING_PAYMENT,
                payments: [],
              },
            };
          },
          updateMany: async () => ({ count: 1 }),
        },
        seatBooking: {
          updateMany: async () => ({ count: 1 }),
        },
        seatQuota: {
          updateMany: async () => {
            quotaRestoredCount += 1;
            return { count: 1 };
          },
        },
        auditLog: {
          create: async () => ({ id: "aud-1" }),
        },
        notification: {
          findMany: async () => [],
          create: async () => ({ id: "notif-1" }),
        },
      };
      return cb(tx);
    });

    const result = await studentBookingExpiryService.expireOverdueReservationsForStudent("stu-1");
    assert.equal(result.expiredHoldCount, 1);
    assert.equal(result.expiredBookingCount, 1);
    assert.equal(result.restoredSeatsCount, 1);
    assert.equal(quotaRestoredCount, 1);
    assert.deepEqual(result.expiredBookingIds, ["bkg-exp"]);
  });

  it("prevents another student from releasing someone else's booking (403)", async () => {
    mockPrismaDelegate("student", {
      findUnique: async () => createMockStudentRecord({ id: "stu-attacker", userId: "user-2" }),
    });
    mockPrismaDelegate("seatHold", { findMany: async () => [] });
    mockPrismaMethod("$transaction", async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        seatBooking: {
          findUnique: async () => ({
            id: "bkg-1",
            studentId: "stu-victim",
            status: BookingStatus.PENDING_PAYMENT,
            seatQuota: {
              course: {
                college: { id: "col-1", name: "C1" },
              },
            },
            seatHold: null,
            payments: [],
          }),
        },
      })
    );

    await assert.rejects(
      () => studentBookingService.releaseStudentSeatBooking("user-2", "bkg-1"),
      (err: unknown) => (err as { statusCode?: number }).statusCode === 403
    );
  });
});

describe("Student Backend - Payment Signature, Race Condition & Receipt", () => {
  it("verifies Razorpay HMAC-SHA256 signatures accurately", () => {
    const secret = "test_rzp_secret_123";
    const sig = studentPaymentService.computeRazorpaySignature("order_1", "pay_1", secret);
    assert.equal(
      studentPaymentService.verifyRazorpaySignature("order_1", "pay_1", sig, secret),
      true
    );
    assert.equal(
      studentPaymentService.verifyRazorpaySignature("order_1", "pay_1", `${sig}x`, secret),
      false
    );
  });

  it("verifies valid payment atomically and confirms booking + sends notification", async () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_123";
    process.env.RAZORPAY_KEY_SECRET = "test_secret_xyz";

    const future = new Date(Date.now() + 10 * 60_000);
    const sig = studentPaymentService.computeRazorpaySignature(
      "order_abc",
      "pay_xyz",
      process.env.RAZORPAY_KEY_SECRET
    );

    mockPrismaDelegate("student", {
      findUnique: async () => createMockStudentRecord(),
    });
    mockPrismaDelegate("seatBooking", {
      findUnique: async () => ({
        id: "bkg-1",
        bookingCode: "SBK2026001234",
        studentId: "stu-1",
        status: BookingStatus.PENDING_PAYMENT,
        confirmedAt: null,
        seatQuota: {
          quotaType: QuotaType.GENERAL,
          course: {
            id: "crs-1",
            name: "B.Sc. Nursing",
            college: { id: "col-1", name: "St. Joseph's" },
          },
        },
        seatHold: {
          id: "hold-1",
          status: SeatHoldStatus.ACTIVE,
          expiresAt: future,
          seatQuotaId: "q-1",
        },
        payments: [
          {
            id: "pay-row-1",
            status: PaymentStatus.CREATED,
            razorpayOrderId: "order_abc",
            razorpayPaymentId: null,
            amount: 520,
            currency: "INR",
            metadata: { bookingFee: 500, convenienceFee: 20 },
            createdAt: new Date(),
          },
        ],
      }),
    });

    mockPrismaMethod("$transaction", async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        seatBooking: {
          findUnique: async () => ({
            id: "bkg-1",
            bookingCode: "SBK2026001234",
            status: BookingStatus.PENDING_PAYMENT,
            seatQuota: {
              course: {
                name: "B.Sc. Nursing",
                college: { name: "St. Joseph's" },
              },
            },
            seatHold: {
              id: "hold-1",
              status: SeatHoldStatus.ACTIVE,
              expiresAt: future,
              seatQuotaId: "q-1",
            },
          }),
          updateMany: async () => ({ count: 1 }),
        },
        seatHold: { updateMany: async () => ({ count: 1 }) },
        seatQuota: { updateMany: async () => ({ count: 1 }) },
        payment: {
          update: async () => ({
            id: "pay-row-1",
            status: PaymentStatus.CAPTURED,
            razorpayPaymentId: "pay_xyz",
            amount: 520,
            currency: "INR",
          }),
        },
        auditLog: { create: async () => ({ id: "aud-1" }) },
        notification: {
          findMany: async () => [],
          create: async () => ({ id: "notif-1" }),
        },
      })
    );

    const verified = await studentPaymentService.verifyStudentPayment("user-1", "bkg-1", {
      razorpayOrderId: "order_abc",
      razorpayPaymentId: "pay_xyz",
      razorpaySignature: sig,
      paymentMethod: "UPI",
    });

    assert.equal(verified.status, BookingStatus.CONFIRMED);
    assert.equal(verified.paymentStatus, PaymentStatus.CAPTURED);
    assert.equal(verified.amountPaid, 520);
    assert.equal(verified.idempotentReplay, false);
  });

  it("rejects payment verification with 409 when hold expired right before payment callback", async () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_123";
    process.env.RAZORPAY_KEY_SECRET = "test_secret_xyz";

    const past = new Date(Date.now() - 5_000);
    const sig = studentPaymentService.computeRazorpaySignature(
      "order_abc",
      "pay_xyz",
      process.env.RAZORPAY_KEY_SECRET
    );

    mockPrismaDelegate("student", {
      findUnique: async () => createMockStudentRecord(),
    });
    mockPrismaDelegate("seatBooking", {
      findUnique: async () => ({
        id: "bkg-1",
        bookingCode: "SBK2026001234",
        studentId: "stu-1",
        status: BookingStatus.PENDING_PAYMENT,
        confirmedAt: null,
        seatQuota: {
          quotaType: QuotaType.GENERAL,
          course: {
            id: "crs-1",
            name: "B.Sc. Nursing",
            college: { id: "col-1", name: "St. Joseph's" },
          },
        },
        seatHold: {
          id: "hold-1",
          status: SeatHoldStatus.ACTIVE,
          expiresAt: past,
          seatQuotaId: "q-1",
        },
        payments: [
          {
            id: "pay-row-1",
            status: PaymentStatus.CREATED,
            razorpayOrderId: "order_abc",
            razorpayPaymentId: null,
            amount: 520,
            currency: "INR",
            metadata: {},
            createdAt: new Date(),
          },
        ],
      }),
    });

    let markedFailed = false;
    mockPrismaMethod("$transaction", async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        seatBooking: {
          findUnique: async () => ({
            id: "bkg-1",
            bookingCode: "SBK2026001234",
            status: BookingStatus.PENDING_PAYMENT,
            seatQuota: {
              course: { college: { name: "St. Joseph's" } },
            },
            seatHold: { id: "hold-1", status: SeatHoldStatus.ACTIVE, expiresAt: past },
          }),
        },
        payment: {
          update: async () => {
            markedFailed = true;
            return { id: "pay-row-1" };
          },
        },
        auditLog: { create: async () => ({ id: "aud-1" }) },
      })
    );

    await assert.rejects(
      () =>
        studentPaymentService.verifyStudentPayment("user-1", "bkg-1", {
          razorpayOrderId: "order_abc",
          razorpayPaymentId: "pay_xyz",
          razorpaySignature: sig,
        }),
      (err: unknown) => {
        const appErr = err as { statusCode?: number; code?: string };
        return (
          appErr.statusCode === 409 &&
          appErr.code === "RESERVATION_EXPIRED_PAYMENT_REJECTED"
        );
      }
    );
    assert.equal(markedFailed, true);
  });

  it("blocks receipt generation for unpaid bookings and builds structured receipt for confirmed bookings", async () => {
    mockPrismaDelegate("student", {
      findUnique: async () => createMockStudentRecord(),
    });
    mockPrismaDelegate("seatBooking", {
      findUnique: async () => ({
        id: "bkg-1",
        bookingCode: "SBK2026001234",
        studentId: "stu-1",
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
        seatHold: { id: "hold-1" },
        payments: [
          {
            id: "pay-1",
            status: PaymentStatus.CAPTURED,
            amount: 520,
            razorpayOrderId: "order_abc",
            razorpayPaymentId: "pay_xyz",
            paidAt: new Date("2026-12-11T05:00:00Z"),
            createdAt: new Date("2026-12-11T04:55:00Z"),
            metadata: { bookingFee: 500, convenienceFee: 20, paymentMethod: "UPI" },
          },
        ],
      }),
    });

    const receipt = await studentPaymentService.getStudentBookingReceipt("user-1", "bkg-1");
    assert.equal(receipt.receiptNumber, "RCPT-SBK2026001234");
    assert.equal(receipt.bookingStatus, BookingStatus.CONFIRMED);
    assert.equal(receipt.totalPaid, 520);
    assert.equal(receipt.paymentMethod, "UPI");
    assert.equal(receipt.pdfAvailable, true);

    const pdf = await studentPaymentService.generateStudentReceiptPdfBuffer("user-1", "bkg-1");
    assert.equal(pdf.filename, "SeatBlock-Receipt-SBK2026001234.pdf");
    assert.ok(Buffer.isBuffer(pdf.buffer));
    assert.equal(pdf.buffer.subarray(0, 5).toString("utf8"), "%PDF-");
  });
});

describe("Student Backend - Notifications & Saved Colleges", () => {
  it("prevents marking another student's notification as read", async () => {
    mockPrismaDelegate("notification", {
      findUnique: async () => ({
        id: "notif-1",
        userId: "other-user",
        channel: NotificationChannel.IN_APP,
        status: NotificationStatus.SENT,
        readAt: null,
      }),
    });

    await assert.rejects(
      () => studentNotificationService.markNotificationAsRead("user-1", "notif-1"),
      (err: unknown) => (err as { statusCode?: number }).statusCode === 403
    );
  });

  it("saves a college, handles duplicates idempotently, removes it, and returns real profile statistics", async () => {
    const savedAt = new Date("2026-12-11T05:00:00Z");

    mockPrismaDelegate("college", {
      findUnique: async () => ({
        id: "col-1",
        name: "St. Joseph's",
        isActive: true,
      }),
    });
    mockPrismaDelegate("savedCollege", {
      findUnique: async () => null,
      create: async () => ({ id: "sc-1", studentId: "stu-1", collegeId: "col-1", createdAt: savedAt }),
      deleteMany: async () => ({ count: 1 }),
      count: async () => 5,
    });

    const saved = await studentSavedCollegeService.saveCollegeForStudent("stu-1", "col-1");
    assert.equal(saved.saved, true);
    assert.equal(saved.alreadySaved, false);

    mockPrismaDelegate("savedCollege", {
      findUnique: async () => ({ id: "sc-1", createdAt: savedAt }),
      deleteMany: async () => ({ count: 1 }),
      count: async () => 5,
    });
    const dup = await studentSavedCollegeService.saveCollegeForStudent("stu-1", "col-1");
    assert.equal(dup.alreadySaved, true);

    const removed = await studentSavedCollegeService.unsaveCollegeForStudent("stu-1", "col-1");
    assert.equal(removed.saved, false);

    mockPrismaDelegate("student", {
      findUnique: async () => createMockStudentRecord(),
    });
    mockPrismaDelegate("seatHold", {
      findMany: async () => [],
      count: async () => 1,
    });
    mockPrismaDelegate("seatBooking", {
      count: async () => 3,
    });
    mockPrismaDelegate("notification", {
      count: async () => 4,
    });

    const stats = await studentDashboardService.getStudentProfileStatistics("user-1");
    assert.equal(stats.statistics.totalBookings, 3);
    assert.equal(stats.statistics.activeBookings, 3);
    assert.equal(stats.statistics.pastBookings, 0);
    assert.equal(stats.statistics.savedColleges, 5);
    assert.equal(stats.statistics.unreadNotifications, 4);
  });

  it("prevents overlapping runs in the background student expiry scheduler and cleans up on stop", async () => {
    let releaseFirstRun: (() => void) | null = null;
    const firstRunBlocker = new Promise<void>((resolve) => {
      releaseFirstRun = resolve;
    });

    mockPrismaDelegate("seatHold", {
      findMany: async () => {
        await firstRunBlocker;
        return [];
      },
    });

    const run1Promise = studentBookingExpiryService.runStudentExpiryCycle();
    const run2 = await studentBookingExpiryService.runStudentExpiryCycle();
    assert.equal(run2.skipped, true);

    releaseFirstRun?.();
    const run1 = await run1Promise;
    assert.equal(run1.skipped, false);

    const stop = studentBookingExpiryService.startStudentExpiryScheduler(60_000, {
      runOnStart: false,
    });
    stop();
  });
});
