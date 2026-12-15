import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { QuotaType, UserRole } from "@prisma/client";
import { prisma } from "../../src/config/database.js";
import * as academicService from "../../src/services/academic.service.js";
import * as collegeService from "../../src/services/college.service.js";
import * as reportService from "../../src/services/report.service.js";
import * as studentCollegeService from "../../src/services/studentCollege.service.js";
import * as studentDashboardService from "../../src/services/studentDashboard.service.js";
import type { AuthenticatedUser } from "../../src/types/auth.types.js";
import {
  formatCourseDisplayName,
  formatDistrictDisplayName,
  formatStateDisplayName,
  isBscNursingCourse,
  matchesCourseQuery,
  matchesNormalizedText,
  normalizeCollegeName,
  normalizeCourseName,
  normalizeDegreeType,
  normalizeDepartmentName,
  normalizeDistrictName,
  normalizeSeatCategoryName,
  normalizeStateName,
  normalizeText,
} from "../../src/utils/normalization.util.js";

type RestoreFn = () => void;
const restorers: RestoreFn[] = [];

const superAdminActor: AuthenticatedUser = {
  id: "super-1",
  email: "super@seatblock.in",
  phone: null,
  fullName: "Super Admin",
  role: UserRole.SUPER_ADMIN,
  collegeIds: [],
  consultancyId: null,
  isActive: true,
};

const collegeAdminActor: AuthenticatedUser = {
  id: "admin-1",
  email: "admin@college.in",
  phone: "9999999999",
  fullName: "College Admin",
  role: UserRole.COLLEGE_ADMIN,
  collegeIds: ["col-1"],
  consultancyId: null,
  isActive: true,
};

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
    restorers.pop()?.();
  }
});

describe("Global Data Normalization Utility", () => {
  it("normalizes all 16 BSc Nursing variants to the exact canonical key and display name", () => {
    const variants = [
      "BSc Nursing",
      "BSC Nursing",
      "Bsc Nursing",
      "bsc nursing",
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

    for (const variant of variants) {
      assert.equal(normalizeCourseName(variant), "bscnursing", `Key mismatch for "${variant}"`);
      assert.equal(
        formatCourseDisplayName(variant),
        "BSc Nursing",
        `Display mismatch for "${variant}"`
      );
      assert.equal(
        isBscNursingCourse(variant, null),
        true,
        `isBscNursingCourse failed for "${variant}"`
      );
      assert.equal(
        matchesCourseQuery(variant, null, "B.Sc. Nursing"),
        true,
        `matchesCourseQuery failed for "${variant}"`
      );
    }
  });

  it("strictly excludes non-BSc-Nursing nursing courses", () => {
    const excluded = [
      "MSc Nursing",
      "M.Sc. Nursing",
      "Post Basic BSc Nursing",
      "Post Basic B.Sc. Nursing",
      "General Nursing and Midwifery",
      "GNM",
      "Auxiliary Nursing and Midwifery",
      "ANM",
      "Diploma in Nursing",
      "BSc Nursing Assistant",
    ];

    for (const name of excluded) {
      assert.equal(isBscNursingCourse(name, null), false, `False positive BSc Nursing for "${name}"`);
      assert.equal(
        matchesCourseQuery(name, null, "BSc Nursing"),
        false,
        `Query matched excluded course "${name}"`
      );
    }
  });

  it("resolves dynamic degree aliases and preserves unknown course punctuation safely", () => {
    assert.equal(normalizeCourseName("Bachelor of Computer Applications"), "bca");
    assert.equal(formatCourseDisplayName("b.c.a."), "BCA");
    assert.equal(normalizeCourseName("Master of Business Administration"), "mba");
    assert.equal(formatCourseDisplayName("m.b.a"), "MBA");
    assert.equal(normalizeCourseName("Bachelor of Technology"), "btech");
    assert.equal(formatCourseDisplayName("B.Tech"), "B.Tech");
    assert.equal(normalizeCourseName("Master of Science"), "msc");
    assert.equal(formatCourseDisplayName("b.com"), "B.Com");

    assert.equal(normalizeText("  Hello\u00A0\u00A0World  "), "Hello World");
    assert.equal(normalizeCourseName(null), "");
    assert.equal(normalizeCourseName(undefined), "");
  });

  it("normalizes states, districts, colleges, departments, degree types, and seat categories", () => {
    for (const st of ["kerala", "Kerala", "KERALA", " Kerala ", "\u00A0kerala\u00A0"]) {
      assert.equal(normalizeStateName(st), "kerala");
      assert.equal(formatStateDisplayName(st), "Kerala");
    }

    for (const dist of ["ernakulam", "Ernakulam", "ERNAKULAM", " Ernakulam "]) {
      assert.equal(normalizeDistrictName(dist), "ernakulam");
      assert.equal(formatDistrictDisplayName(dist), "Ernakulam");
    }

    assert.equal(
      normalizeCollegeName("St. Joseph's College of Nursing"),
      normalizeCollegeName("  st josephs college of nursing ")
    );
    assert.equal(
      normalizeDepartmentName("Computer Science & Engineering"),
      normalizeDepartmentName("  computer science and engineering ")
    );
    assert.equal(normalizeDegreeType("undergraduate"), "ug");
    assert.equal(normalizeDegreeType("PG"), "pg");
    assert.equal(normalizeSeatCategoryName("General Merit"), QuotaType.GENERAL);
    assert.equal(normalizeSeatCategoryName("n.r.i"), QuotaType.NRI);
    assert.equal(normalizeSeatCategoryName("Management Quota"), QuotaType.MANAGEMENT);
    assert.equal(normalizeSeatCategoryName("Reserved (SC/ST)"), QuotaType.RESERVED);
    assert.equal(matchesNormalizedText(["St. Joseph's College of Nursing"], "st josephs"), true);
  });
});

describe("Cross-Module Normalized Duplicate Prevention, Search & Consistency", () => {
  it("counts unique BSc Nursing colleges consistently between Student Dashboard and College Listing", async () => {
    const collegesFixture = [
      {
        id: "col-1",
        name: "St. Joseph's College of Nursing",
        code: "SJCN",
        city: "Kochi",
        district: "ernakulam",
        state: "kerala",
        country: "India",
        address: "MG Road",
        pincode: "682001",
        affiliatedUniversity: "KUHS",
        managementType: "PRIVATE",
        locationMapUrl: null,
        isActive: true,
        isVerified: true,
        approvalStatus: "APPROVED",
        admissionStatus: "OPEN",
        admissionStartDate: null,
        admissionEndDate: null,
        courses: [
          {
            id: "c-1",
            name: "B.Sc. Nursing",
            code: "BSCN",
            description: null,
            degreeType: "UG",
            durationYears: 4,
            tuitionFee: 85000,
            bookingFee: 500,
            isActive: true,
            seatQuotas: [{ quotaType: QuotaType.GENERAL, availableSeats: 10, academicYear: "2026-27" }],
          },
          {
            id: "c-2",
            name: "BSc-Nursing",
            code: "BSCN2",
            description: null,
            degreeType: "UG",
            durationYears: 4,
            tuitionFee: 85000,
            bookingFee: 500,
            isActive: true,
            seatQuotas: [{ quotaType: QuotaType.GENERAL, availableSeats: 5, academicYear: "2026-27" }],
          },
        ],
      },
      {
        id: "col-2",
        name: "Amrita Nursing Institute",
        code: "ANI",
        city: "Aluva",
        district: "Ernakulam",
        state: "KERALA",
        country: "India",
        address: "NH Bypass",
        pincode: "683101",
        affiliatedUniversity: "KUHS",
        managementType: "PRIVATE",
        locationMapUrl: null,
        isActive: true,
        isVerified: true,
        approvalStatus: "APPROVED",
        admissionStatus: "OPEN",
        admissionStartDate: null,
        admissionEndDate: null,
        courses: [
          {
            id: "c-3",
            name: "Bachelor of Science in Nursing",
            code: "BSN",
            description: null,
            degreeType: "UG",
            durationYears: 4,
            tuitionFee: 90000,
            bookingFee: 500,
            isActive: true,
            seatQuotas: [{ quotaType: QuotaType.GENERAL, availableSeats: 12, academicYear: "2026-27" }],
          },
        ],
      },
      {
        id: "col-3-excluded",
        name: "Kerala PG Nursing Academy",
        code: "KPNA",
        city: "Kochi",
        district: "Ernakulam",
        state: "Kerala",
        country: "India",
        address: "Kakkanad",
        pincode: "682030",
        affiliatedUniversity: "KUHS",
        managementType: "GOVERNMENT",
        locationMapUrl: null,
        isActive: true,
        isVerified: true,
        approvalStatus: "APPROVED",
        admissionStatus: "OPEN",
        admissionStartDate: null,
        admissionEndDate: null,
        courses: [
          {
            id: "c-4",
            name: "MSc Nursing",
            code: "MSCN",
            description: null,
            degreeType: "PG",
            durationYears: 2,
            tuitionFee: 70000,
            bookingFee: 500,
            isActive: true,
            seatQuotas: [{ quotaType: QuotaType.GENERAL, availableSeats: 8, academicYear: "2026-27" }],
          },
          {
            id: "c-5",
            name: "Post Basic BSc Nursing",
            code: "PBBSCN",
            description: null,
            degreeType: "UG",
            durationYears: 2,
            tuitionFee: 60000,
            bookingFee: 500,
            isActive: true,
            seatQuotas: [{ quotaType: QuotaType.GENERAL, availableSeats: 8, academicYear: "2026-27" }],
          },
        ],
      },
    ];

    mockPrismaDelegate("student", {
      findUnique: async () => ({
        id: "stu-1",
        preferredCourse: "MBA",
        state: " Kerala ",
        district: "Ernakulam",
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
    mockPrismaDelegate("course", { findFirst: async () => ({ id: "c-mba", name: "MBA" }) });
    mockPrismaDelegate("notification", { count: async () => 0 });
    mockPrismaDelegate("savedCollege", { findMany: async () => [] });
    mockPrismaDelegate("college", {
      count: async () => 3,
      findMany: async () => collegesFixture,
    });

    const dashboard = await studentDashboardService.getStudentDashboard("user-1", {});
    assert.equal(dashboard.cards.preferredCourse.title, "BSc Nursing");
    assert.equal(dashboard.cards.preferredCourse.collegeCount, 2);

    const listing = await studentCollegeService.listStudentColleges("user-1", {
      courseName: "BSc Nursing",
      state: "kerala",
      district: "ernakulam",
      page: 1,
      limit: 10,
    });
    assert.equal(listing.pagination.total, dashboard.cards.preferredCourse.collegeCount);
    assert.deepEqual(
      listing.items.map((item) => item.collegeId).sort(),
      ["col-1", "col-2"]
    );
  });

  it("prevents normalized duplicate departments and courses in Academic Service and supports normalized search", async () => {
    mockPrismaDelegate("college", {
      findUnique: async () => ({ id: "col-1", adminId: "admin-1" }),
    });
    mockPrismaDelegate("department", {
      findFirst: async () => null,
      findMany: async () => [{ id: "dep-1", name: "Computer Science", code: "CSE" }],
    });

    await assert.rejects(
      () =>
        academicService.createDepartment(collegeAdminActor, {
          collegeId: "col-1",
          name: " computer  science ",
          code: "CS01",
        }),
      (err: { statusCode?: number; code?: string }) =>
        err.statusCode === 409 && err.code === "DEPARTMENT_EXISTS"
    );

    mockPrismaDelegate("course", {
      findFirst: async () => null,
      findMany: async () => [
        {
          id: "crs-1",
          name: "BSc Nursing",
          code: "BSCN",
          degreeType: "UG",
        },
      ],
    });

    await assert.rejects(
      () =>
        academicService.createCourse(collegeAdminActor, {
          collegeId: "col-1",
          name: "B.Sc. (Nursing)",
          code: "BSN-2",
          degreeType: "UG",
          durationYears: 4,
          tuitionFee: 80000,
          bookingFee: 500,
          intakeCapacity: 60,
          isActive: true,
        }),
      (err: { statusCode?: number; code?: string }) =>
        err.statusCode === 409 && err.code === "COURSE_EXISTS"
    );

    // Verify normalized search on listCourses finds B.Sc. Nursing when querying "b sc nursing"
    mockPrismaDelegate("course", {
      findMany: async () => [
        {
          id: "crs-1",
          collegeId: "col-1",
          name: "B.Sc. Nursing",
          code: "BSCN",
          degreeType: "UG",
          college: { id: "col-1", name: "St. Joseph's College", code: "SJCN" },
          department: null,
          seatQuotas: [],
          _count: { seatQuotas: 2, applications: 0 },
        },
        {
          id: "crs-2",
          collegeId: "col-1",
          name: "MSc Nursing",
          code: "MSCN",
          degreeType: "PG",
          college: { id: "col-1", name: "St. Joseph's College", code: "SJCN" },
          department: null,
          seatQuotas: [],
          _count: { seatQuotas: 1, applications: 0 },
        },
      ],
    });

    const courseSearch = await academicService.listCourses(superAdminActor, {
      search: "b sc nursing",
      page: 1,
      limit: 10,
    });
    assert.equal(courseSearch.total, 1);
    assert.equal(courseSearch.items[0]?.id, "crs-1");
  });

  it("prevents same-location normalized duplicate colleges while allowing distinct cities, and searches Super Admin reports & list cleanly", async () => {
    mockPrismaMethod("$transaction", async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma));
    mockPrismaDelegate("auditLog", { create: async () => ({ id: "audit-1" }) });
    mockPrismaDelegate("user", {
      findFirst: async () => ({ id: "admin-1", role: UserRole.COLLEGE_ADMIN, isActive: true }),
      update: async () => ({ id: "admin-1", isActive: true }),
    });
    mockPrismaDelegate("college", {
      findUnique: async () => null,
      findMany: async () => [
        {
          id: "col-1",
          name: "St. Joseph's College of Nursing",
          city: "Ernakulam",
          state: "Kerala",
          district: "Ernakulam",
          affiliatedUniversity: "KUHS",
          code: "SJCN",
          isActive: true,
          createdAt: new Date(),
          adminUser: { id: "admin-1", fullName: "Admin", email: "a@test.com" },
          _count: { courses: 2, applications: 0 },
        },
      ],
      create: async (args: { data: Record<string, unknown> }) => ({
        id: "col-new",
        ...args.data,
      }),
    });

    await assert.rejects(
      () =>
        collegeService.createCollege(superAdminActor, {
          adminUserId: "admin-1",
          name: "St Josephs College of Nursing",
          code: "SJCN-NEW",
          city: " ernakulam ",
          state: "KERALA",
          country: "india",
          isActive: true,
        }),
      (err: { statusCode?: number; code?: string }) =>
        err.statusCode === 409 && err.code === "COLLEGE_ALREADY_EXISTS"
    );

    const createdOtherCity = await collegeService.createCollege(superAdminActor, {
      adminUserId: "admin-1",
      name: "  St. Joseph's College of Nursing  ",
      code: "SJCN-THR",
      city: "thrissur",
      state: "kerala",
      country: "india",
      isActive: true,
    });
    assert.equal(createdOtherCity.id, "col-new");

    const listed = await collegeService.listColleges(superAdminActor, {
      search: "st josephs",
      page: 1,
      limit: 10,
    });
    assert.equal(listed.total, 1);
    assert.equal(listed.items[0]?.id, "col-1");

    // Super Admin report search matches punctuation-variant query with accurate filtered total
    mockPrismaDelegate("consultancy", { count: async () => 0 });
    mockPrismaDelegate("course", { count: async () => 1 });
    mockPrismaDelegate("admissionApplication", { count: async () => 0 });
    mockPrismaDelegate("seatBooking", { count: async () => 0 });
    mockPrismaDelegate("payment", { aggregate: async () => ({ _sum: { amount: 0 } }) });
    mockPrismaDelegate("seatQuota", {
      aggregate: async () => ({
        _sum: { totalSeats: 100, heldSeats: 10, bookedSeats: 20, availableSeats: 70 },
      }),
    });
    mockPrismaDelegate("college", {
      count: async () => 2,
      findMany: async () => [
        {
          id: "col-1",
          name: "St. Joseph's College of Nursing",
          code: "SJCN",
          city: "Ernakulam",
          district: "Ernakulam",
          state: "Kerala",
          isActive: true,
          courses: [
            {
              intakeCapacity: 60,
              seatQuotas: [{ totalSeats: 60, heldSeats: 5, bookedSeats: 15, availableSeats: 40 }],
            },
          ],
          _count: { courses: 1, applications: 0 },
        },
        {
          id: "col-2",
          name: "Malabar Institute",
          code: "MI",
          city: "Kozhikode",
          district: "Kozhikode",
          state: "Kerala",
          isActive: true,
          courses: [],
          _count: { courses: 0, applications: 0 },
        },
      ],
    });

    const report = await reportService.getSuperAdminReport({
      search: "st josephs",
      page: 1,
      limit: 10,
    });
    assert.equal(report.pagination.total, 1);
    assert.equal(report.colleges.length, 1);
    assert.equal(report.colleges[0]?.id, "col-1");
  });
});
