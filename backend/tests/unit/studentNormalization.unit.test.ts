import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { QuotaType } from "@prisma/client";
import { prisma } from "../../src/config/database.js";
import * as studentCollegeService from "../../src/services/studentCollege.service.js";
import * as studentDashboardService from "../../src/services/studentDashboard.service.js";
import {
  formatCourseDisplayName,
  formatDisplayName,
  isBscNursingCourse,
  matchesCourseQuery,
  normalizeCourseName,
  normalizeDistrictName,
  normalizeStateName,
  normalizeText,
  resolveCourseAlias,
} from "../../src/utils/normalization.util.js";

type RestoreFn = () => void;
const restorers: RestoreFn[] = [];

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

function buildCollegeFixtures() {
  return [
    {
      id: "col-ern-1",
      name: "St. Joseph's College of Nursing",
      code: "SJCN",
      state: "Kerala",
      district: "Ernakulam",
      city: "Kochi",
      country: "India",
      address: "MG Road",
      pincode: "682011",
      managementType: "PRIVATE",
      affiliatedUniversity: "KUHS",
      locationMapUrl: null,
      isActive: true,
      admissionStartDate: null,
      admissionEndDate: null,
      courses: [
        {
          id: "c-ern-1a",
          name: "B.Sc. Nursing",
          code: "BSCN",
          description: null,
          degreeType: "UG",
          durationYears: 4,
          tuitionFee: 85000,
          bookingFee: 500,
          isActive: true,
          department: null,
          seatQuotas: [{ quotaType: QuotaType.GENERAL, availableSeats: 15, academicYear: "2026-27" }],
        },
        {
          // Second BSc Nursing variation in same college -> must count college only once
          id: "c-ern-1b",
          name: "BSc-Nursing",
          code: "BSCN2",
          description: null,
          degreeType: "UG",
          durationYears: 4,
          tuitionFee: 85000,
          bookingFee: 500,
          isActive: true,
          department: null,
          seatQuotas: [{ quotaType: QuotaType.GENERAL, availableSeats: 10, academicYear: "2026-27" }],
        },
      ],
    },
    {
      id: "col-ern-2",
      name: "Little Flower School & College of Nursing",
      code: "LFCN",
      state: " kerala ",
      district: "ernakulam",
      city: "Angamaly",
      country: "India",
      address: "NH 544",
      pincode: "683572",
      managementType: "PRIVATE",
      affiliatedUniversity: "KUHS",
      locationMapUrl: null,
      isActive: true,
      admissionStartDate: null,
      admissionEndDate: null,
      courses: [
        {
          id: "c-ern-2",
          name: "Bachelor of Science in Nursing",
          code: "BSN",
          description: null,
          degreeType: "UG",
          durationYears: 4,
          tuitionFee: 90000,
          bookingFee: 500,
          isActive: true,
          department: null,
          seatQuotas: [{ quotaType: QuotaType.GENERAL, availableSeats: 12, academicYear: "2026-27" }],
        },
      ],
    },
    {
      id: "col-ern-excluded",
      name: "Ernakulam PG & Diploma Nursing Academy",
      code: "EPNA",
      state: "KERALA",
      district: "ERNAKULAM",
      city: "Kochi",
      country: "India",
      address: "Kakkanad",
      pincode: "682030",
      managementType: "GOVERNMENT",
      affiliatedUniversity: "KUHS",
      locationMapUrl: null,
      isActive: true,
      admissionStartDate: null,
      admissionEndDate: null,
      courses: [
        {
          id: "c-ex-1",
          name: "MSc Nursing",
          code: "MSCN",
          description: null,
          degreeType: "PG",
          durationYears: 2,
          tuitionFee: 70000,
          bookingFee: 500,
          isActive: true,
          department: null,
          seatQuotas: [{ quotaType: QuotaType.GENERAL, availableSeats: 8, academicYear: "2026-27" }],
        },
        {
          id: "c-ex-2",
          name: "Post Basic BSc Nursing",
          code: "PBBSCN",
          description: null,
          degreeType: "UG",
          durationYears: 2,
          tuitionFee: 60000,
          bookingFee: 500,
          isActive: true,
          department: null,
          seatQuotas: [{ quotaType: QuotaType.GENERAL, availableSeats: 8, academicYear: "2026-27" }],
        },
        {
          id: "c-ex-3",
          name: "Diploma in Nursing",
          code: "DNUR",
          description: null,
          degreeType: "Diploma",
          durationYears: 3,
          tuitionFee: 45000,
          bookingFee: 300,
          isActive: true,
          department: null,
          seatQuotas: [{ quotaType: QuotaType.GENERAL, availableSeats: 10, academicYear: "2026-27" }],
        },
      ],
    },
    {
      id: "col-tvm-1",
      name: "Trivandrum Nursing Institute",
      code: "TNI",
      state: "Kerala",
      district: "Thiruvananthapuram",
      city: "Thiruvananthapuram",
      country: "India",
      address: "Medical College PO",
      pincode: "695011",
      managementType: "GOVERNMENT",
      affiliatedUniversity: "KUHS",
      locationMapUrl: null,
      isActive: true,
      admissionStartDate: null,
      admissionEndDate: null,
      courses: [
        {
          id: "c-tvm-1",
          name: "B.Sc. (Nursing)",
          code: "BSCN",
          description: null,
          degreeType: "UG",
          durationYears: 4,
          tuitionFee: 30000,
          bookingFee: 250,
          isActive: true,
          department: null,
          seatQuotas: [{ quotaType: QuotaType.GENERAL, availableSeats: 20, academicYear: "2026-27" }],
        },
      ],
    },
  ];
}

afterEach(() => {
  while (restorers.length > 0) {
    restorers.pop()?.();
  }
});

describe("Student Normalization Utility", () => {
  it("normalizes all 16 BSc Nursing variants to bscnursing / BSc Nursing", () => {
    const variants = [
      "BSc Nursing",
      "BSC Nursing",
      "bsc nursing",
      "Bsc Nursing",
      "B.Sc Nursing",
      "B.Sc. Nursing",
      "B. Sc. Nursing",
      "B Sc Nursing",
      "BSCNURSING",
      "BScNursing",
      "BSc-Nursing",
      "B.Sc.Nursing",
      "B.Sc (Nursing)",
      "B.Sc. (Nursing)",
      "Bachelor of Science in Nursing",
      "Bachelor of Science (Nursing)",
    ];

    for (const v of variants) {
      assert.equal(normalizeCourseName(v), "bscnursing", `Key failed for "${v}"`);
      assert.equal(formatCourseDisplayName(v), "BSc Nursing", `Display failed for "${v}"`);
      assert.equal(isBscNursingCourse(v, null), true, `isBscNursingCourse failed for "${v}"`);
      assert.equal(matchesCourseQuery(v, null, "B.Sc. Nursing"), true);
    }
  });

  it("strictly excludes MSc Nursing, Post Basic BSc Nursing, GNM, ANM, Diploma in Nursing, and BSc Nursing Assistant", () => {
    const excluded = [
      "MSc Nursing",
      "Post Basic BSc Nursing",
      "General Nursing and Midwifery (GNM)",
      "GNM",
      "Auxiliary Nursing and Midwifery (ANM)",
      "ANM",
      "Diploma in Nursing",
      "BSc Nursing Assistant",
    ];

    for (const name of excluded) {
      assert.equal(isBscNursingCourse(name, null), false, `Incorrect match for "${name}"`);
      assert.equal(matchesCourseQuery(name, null, "BSc Nursing"), false);
    }
  });

  it("maps standard course aliases and normalizes whitespace, Unicode spaces, and null/undefined inputs", () => {
    assert.equal(formatCourseDisplayName("B.C.A"), "BCA");
    assert.equal(formatCourseDisplayName("bca"), "BCA");
    assert.equal(formatCourseDisplayName("B C A"), "BCA");
    assert.equal(formatCourseDisplayName("M.B.A"), "MBA");
    assert.equal(formatCourseDisplayName("mba"), "MBA");
    assert.equal(formatCourseDisplayName("BTECH"), "B.Tech");
    assert.equal(formatCourseDisplayName("B Com"), "B.Com");
    assert.equal(formatCourseDisplayName("M Sc"), "MSc");

    assert.equal(resolveCourseAlias("M.B.A").canonicalKey, "mba");
    assert.equal(normalizeText(" \u00A0Tamil\u2003  Nadu\u00A0 "), "Tamil Nadu");
    assert.equal(formatDisplayName("  tamil  nadu "), "Tamil Nadu");
    assert.equal(normalizeCourseName(null), "");
    assert.equal(normalizeCourseName(undefined), "");
    assert.equal(normalizeStateName("  KERALA "), "kerala");
    assert.equal(normalizeDistrictName("\u00A0ERNAKULAM "), "ernakulam");
  });
});

describe("Student Dashboard, States, Districts & College Search Regression Suite", () => {
  it("always returns BSc Nursing as the second card regardless of student preferredCourse while preserving profile preference", async () => {
    for (const pref of ["Engineering", "BCA", "MBA", "BSc Nursing"]) {
      mockPrismaDelegate("student", {
        findUnique: async () => ({
          id: "stu-1",
          userId: "user-1",
          preferredCourse: pref,
          state: "Kerala",
          district: "Ernakulam",
          category: "General Merit",
          user: {
            id: "user-1",
            fullName: "Anjali S",
            phone: "9876543210",
            email: null,
            isActive: true,
          },
        }),
      });
      mockPrismaDelegate("seatHold", { findMany: async () => [] });
      mockPrismaDelegate("course", { findFirst: async () => ({ id: `crs-${pref}`, name: pref }) });
      mockPrismaDelegate("notification", { count: async () => 1 });
      mockPrismaDelegate("college", {
        count: async () => 2,
        findMany: async () => buildCollegeFixtures(),
      });

      const dash = await studentDashboardService.getStudentDashboard("user-1", {});
      assert.deepEqual(Object.keys(dash.cards), [
        "admissionStarted",
        "preferredCourse",
        "nriSeats",
      ]);
      assert.equal(dash.preferredCourse?.name, pref);
      assert.equal(dash.cards.preferredCourse.title, "BSc Nursing");
      assert.equal(dash.cards.preferredCourse.subtitle, "Colleges near you");
      assert.equal(dash.cards.preferredCourse.courseName, "BSc Nursing");
      assert.equal(dash.cards.preferredCourse.collegeCount, 2);
    }
  });

  it("updates BSc Nursing card count on location change and returns 0 when no matching colleges exist", async () => {
    mockPrismaDelegate("student", {
      findUnique: async () => ({
        id: "stu-1",
        userId: "user-1",
        preferredCourse: "Engineering",
        state: "Kerala",
        district: "Ernakulam",
        category: null,
        user: { id: "user-1", fullName: "Anjali S", phone: "9876543210", email: null, isActive: true },
      }),
    });
    mockPrismaDelegate("seatHold", { findMany: async () => [] });
    mockPrismaDelegate("course", { findFirst: async () => ({ id: "crs-eng", name: "Engineering" }) });
    mockPrismaDelegate("notification", { count: async () => 0 });
    mockPrismaDelegate("college", {
      count: async () => 0,
      findMany: async () => buildCollegeFixtures(),
    });

    const dashTvm = await studentDashboardService.getStudentDashboard("user-1", {
      state: "kerala",
      district: "Thiruvananthapuram",
    });
    assert.equal(dashTvm.cards.preferredCourse.collegeCount, 1);

    const dashKarnataka = await studentDashboardService.getStudentDashboard("user-1", {
      state: "Karnataka",
      district: "Bengaluru",
    });
    assert.equal(dashKarnataka.cards.preferredCourse.title, "BSc Nursing");
    assert.equal(dashKarnataka.cards.preferredCourse.collegeCount, 0);
  });

  it("deduplicates states and districts case-insensitively with normalized lowercase IDs and clean display names", async () => {
    mockPrismaDelegate("college", {
      findMany: async () => [
        { state: "kerala", district: "ernakulam", city: "Kochi" },
        { state: "Kerala", district: "Ernakulam", city: "Aluva" },
        { state: " KERALA ", district: " ERNAKULAM ", city: "Kochi" },
        { state: null, district: "  ", city: "  " },
        { state: "  tamil  nadu ", district: "chennai", city: "Chennai" },
      ],
    });

    const states = await studentDashboardService.getAvailableStates();
    assert.deepEqual(states, [
      { id: "kerala", name: "Kerala" },
      { id: "tamil nadu", name: "Tamil Nadu" },
    ]);

    const districts = await studentDashboardService.getDistrictsByState({ stateId: "kerala" });
    assert.deepEqual(districts, [{ id: "ernakulam", name: "Ernakulam", state: "Kerala" }]);
  });

  it("matches state=KERALA, grouped courses, and BSc Nursing college listing counts consistently", async () => {
    const fixtures = buildCollegeFixtures();
    mockPrismaDelegate("student", {
      findUnique: async () => ({
        id: "stu-1",
        userId: "user-1",
        preferredCourse: "Engineering",
        state: "Kerala",
        district: "Ernakulam",
        category: null,
        user: { id: "user-1", fullName: "Anjali S", phone: "9876543210", email: null, isActive: true },
      }),
    });
    mockPrismaDelegate("seatHold", { findMany: async () => [] });
    mockPrismaDelegate("course", { findFirst: async () => ({ id: "crs-eng", name: "Engineering" }) });
    mockPrismaDelegate("notification", { count: async () => 0 });
    mockPrismaDelegate("savedCollege", { findMany: async () => [] });
    mockPrismaDelegate("college", {
      count: async () => 4,
      findMany: async () => fixtures,
    });

    const dashboard = await studentDashboardService.getStudentDashboard("user-1", {
      state: "KERALA",
      district: "ERNAKULAM",
    });

    const listing = await studentCollegeService.listStudentColleges("user-1", {
      state: "KERALA",
      district: "Ernakulam",
      courseName: "BSC NURSING",
      page: 1,
      limit: 10,
    });

    assert.equal(listing.pagination.total, dashboard.cards.preferredCourse.collegeCount);
    assert.deepEqual(
      listing.items.map((i) => i.collegeId).sort(),
      ["col-ern-1", "col-ern-2"]
    );

    const searchByVariant = await studentCollegeService.listStudentColleges("user-1", {
      state: "KERALA",
      search: "st josephs",
      page: 1,
      limit: 10,
    });
    assert.equal(searchByVariant.pagination.total, 1);
    assert.equal(searchByVariant.items[0]?.collegeId, "col-ern-1");

    // Verify GET /student/courses groups all BSc Nursing variants cleanly while keeping MSc Nursing separate
    mockPrismaDelegate("course", {
      findMany: async () => [
        {
          id: "c1",
          collegeId: "col-ern-1",
          name: "B.Sc. Nursing",
          code: "BSCN",
          college: { id: "col-ern-1", name: "St. Joseph's", state: "Kerala", district: "Ernakulam", city: "Kochi" },
          seatQuotas: [{ availableSeats: 10 }],
        },
        {
          id: "c2",
          collegeId: "col-ern-2",
          name: "BSC Nursing",
          code: "BSN",
          college: { id: "col-ern-2", name: "Little Flower", state: "kerala", district: "ernakulam", city: "Angamaly" },
          seatQuotas: [{ availableSeats: 12 }],
        },
        {
          id: "c3",
          collegeId: "col-ern-excluded",
          name: "MSc Nursing",
          code: "MSCN",
          college: { id: "col-ern-excluded", name: "PG Academy", state: "KERALA", district: "ERNAKULAM", city: "Kochi" },
          seatQuotas: [{ availableSeats: 8 }],
        },
      ],
    });

    const groupedCourses = await studentDashboardService.getAvailableCoursesForStudents({
      state: "kerala",
      district: "ernakulam",
      page: 1,
      limit: 20,
    });
    assert.equal(groupedCourses.pagination.total, 2);
    const bscEntry = groupedCourses.items.find((c) => c.name === "BSc Nursing");
    const mscEntry = groupedCourses.items.find((c) => c.name === "MSc Nursing");
    assert.ok(bscEntry);
    assert.equal(bscEntry.collegeCount, 2);
    assert.equal(bscEntry.availableSeats, 22);
    assert.ok(mscEntry);
    assert.equal(mscEntry.collegeCount, 1);
  });
});
