import { CollegeManagementType, QuotaType, type Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import type { StudentCollegeListQuery } from "../types/student.types.js";
import { AppError } from "../utils/appError.js";
import { getAuthenticatedStudentRecord } from "./studentDashboard.service.js";
import { getSavedCollegeIdsSet, isCollegeSaved } from "./studentSavedCollege.service.js";
import {
  buildCoursePreFilterTokens,
  buildTextSearchTokens,
  matchesCourseQuery,
  matchesNormalizedText,
  normalizeDistrictName,
  normalizeStateName,
  normalizeText,
} from "../utils/normalization.util.js";

const DEFAULT_CONVENIENCE_FEE_INR = 20;
const RESERVATION_DURATION_MINUTES = 15;
const MAX_SEATS_PER_BOOKING = 1;

export function formatQuotaCategoryName(quotaType: QuotaType): string {
  switch (quotaType) {
    case QuotaType.GENERAL:
      return "General Merit";
    case QuotaType.MANAGEMENT:
      return "Management";
    case QuotaType.NRI:
      return "NRI";
    case QuotaType.SCHOLARSHIP:
      return "Scholarship";
    case QuotaType.RESERVED:
      return "Reserved";
    case QuotaType.CONSULTANCY:
      return "Consultancy";
  }
}

export function resolveQuotaTypeFilter(value: string): QuotaType | null {
  const normalized = value.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (normalized === "GENERAL" || normalized === "GENERAL_MERIT" || normalized === "MERIT") {
    return QuotaType.GENERAL;
  }
  if (normalized === "MANAGEMENT") {
    return QuotaType.MANAGEMENT;
  }
  if (normalized === "NRI") {
    return QuotaType.NRI;
  }
  if (normalized === "SCHOLARSHIP") {
    return QuotaType.SCHOLARSHIP;
  }
  if (normalized === "RESERVED" || normalized === "RESERVED_SC_ST") {
    return QuotaType.RESERVED;
  }
  return null;
}

export function resolveManagementTypeFilter(value?: string): CollegeManagementType | "ALL" | "INVALID" | null {
  if (!value || !value.trim()) {
    return null;
  }
  const normalized = value.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (normalized === "ALL") {
    return "ALL";
  }
  if (normalized === "GOVERNMENT" || normalized === "GOVT") {
    return CollegeManagementType.GOVERNMENT;
  }
  if (normalized === "PRIVATE") {
    return CollegeManagementType.PRIVATE;
  }
  if (normalized === "AIDED") {
    return CollegeManagementType.AIDED;
  }
  if (normalized === "SELF_FINANCING") {
    return CollegeManagementType.SELF_FINANCING;
  }
  return "INVALID";
}

export function calculateHaversineDistanceKm(
  lat1: number | null | undefined,
  lon1: number | null | undefined,
  lat2: number | null | undefined,
  lon2: number | null | undefined
): number | null {
  if (
    lat1 === null ||
    lat1 === undefined ||
    lon1 === null ||
    lon1 === undefined ||
    lat2 === null ||
    lat2 === undefined ||
    lon2 === null ||
    lon2 === undefined
  ) {
    return null;
  }

  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lon2)
  ) {
    return null;
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusKm * c * 10) / 10;
}

export function computeQuotaFeeBreakdown(
  quotaBookingFee: Prisma.Decimal | number | null | undefined,
  _courseBookingFee?: Prisma.Decimal | number
): {
  bookingFee: number;
  convenienceFee: number;
  totalAmount: number;
  feeSource: "QUOTA" | "COURSE";
} {
  const hasExplicitQuotaFee = quotaBookingFee !== null && quotaBookingFee !== undefined;
  const bookingFee = hasExplicitQuotaFee ? Number(quotaBookingFee) : 0;
  const convenienceFee = bookingFee > 0 ? DEFAULT_CONVENIENCE_FEE_INR : 0;

  return {
    bookingFee,
    convenienceFee,
    totalAmount: bookingFee + convenienceFee,
    feeSource: "QUOTA",
  };
}

function parseFacilities(value: Prisma.JsonValue | null | undefined): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function isCollegeAdmissionOpen(
  college: { isActive: boolean; admissionStartDate: Date | null; admissionEndDate: Date | null },
  now: Date
): boolean {
  return Boolean(
    college.isActive &&
      college.admissionStartDate &&
      college.admissionEndDate &&
      college.admissionStartDate <= now &&
      college.admissionEndDate >= now
  );
}

function getLatestAcademicYear(seatQuotas: Array<{ academicYear: string }>): string | null {
  if (seatQuotas.length === 0) {
    return null;
  }
  const years = [...new Set(seatQuotas.map((q) => q.academicYear))].sort().reverse();
  return years[0] ?? null;
}

export async function listStudentColleges(userId: string, query: StudentCollegeListQuery) {
  const student = await getAuthenticatedStudentRecord(userId);
  const now = new Date();

  const stateFilter = normalizeStateName(query.state || query.stateId);
  const districtFilter = normalizeDistrictName(query.district || query.districtId);
  const courseNameQuery = normalizeText(query.courseName);
  const searchQuery = normalizeText(query.search);
  const managementFilter = resolveManagementTypeFilter(query.managementType);

  if (managementFilter === "INVALID") {
    return {
      items: [],
      usedNearestFallback: query.sortBy === "nearest",
      pagination: {
        page: query.page,
        limit: query.limit,
        total: 0,
        totalPages: 1,
        hasNextPage: false,
      },
    };
  }

  const resolvedQuotaType =
    query.quotaType ??
    (query.seatCategoryId ? resolveQuotaTypeFilter(query.seatCategoryId) : null);

  if (resolvedQuotaType === QuotaType.CONSULTANCY) {
    return {
      items: [],
      usedNearestFallback: query.sortBy === "nearest",
      pagination: {
        page: query.page,
        limit: query.limit,
        total: 0,
        totalPages: 1,
        hasNextPage: false,
      },
    };
  }

  const hasQuotaFilter = Boolean(resolvedQuotaType || query.seatCategoryId);

  const quotaIncludeWhere: Prisma.SeatQuotaWhereInput = {
    quotaType: resolvedQuotaType ? resolvedQuotaType : { not: QuotaType.CONSULTANCY },
    ...(!resolvedQuotaType && query.seatCategoryId ? { id: query.seatCategoryId } : {}),
  };

  const courseQuotaWhere: Prisma.SeatQuotaWhereInput = {
    ...quotaIncludeWhere,
    ...(query.hasAvailableSeats ? { availableSeats: { gt: 0 } } : {}),
  };

  const coursePreFilterTokens = buildCoursePreFilterTokens(courseNameQuery);
  const searchTextTokens = buildTextSearchTokens(searchQuery);
  const searchCourseTokens = buildCoursePreFilterTokens(searchQuery);

  const courseWhere: Prisma.CourseWhereInput = {
    isActive: true,
    ...(query.courseId ? { id: query.courseId } : {}),
    ...(coursePreFilterTokens.length > 0
      ? {
          OR: coursePreFilterTokens.flatMap((token) => [
            { name: { contains: token } },
            { code: { contains: token } },
          ]),
        }
      : {}),
    ...(hasQuotaFilter || query.hasAvailableSeats
      ? {
          seatQuotas: {
            some: courseQuotaWhere,
          },
        }
      : {}),
  };

  const andClauses: Prisma.CollegeWhereInput[] = [];

  if (districtFilter) {
    andClauses.push({
      OR: [
        { district: { contains: districtFilter } },
        { city: { contains: districtFilter } },
      ],
    });
  }

  if (query.admissionOpen === false) {
    andClauses.push({
      OR: [
        { admissionStartDate: null },
        { admissionEndDate: null },
        { admissionStartDate: { gt: now } },
        { admissionEndDate: { lt: now } },
      ],
    });
  }

  if (searchQuery) {
    const searchOrClauses: Prisma.CollegeWhereInput[] = [];
    for (const token of searchTextTokens) {
      searchOrClauses.push(
        { name: { contains: token } },
        { code: { contains: token } },
        { city: { contains: token } },
        { district: { contains: token } },
        { state: { contains: token } },
        { affiliatedUniversity: { contains: token } }
      );
    }
    for (const token of searchCourseTokens) {
      searchOrClauses.push({
        courses: {
          some: {
            isActive: true,
            OR: [{ name: { contains: token } }, { code: { contains: token } }],
          },
        },
      });
    }
    if (searchOrClauses.length > 0) {
      andClauses.push({ OR: searchOrClauses });
    }
  }

  const where: Prisma.CollegeWhereInput = {
    isActive: true,
    ...(stateFilter ? { state: { contains: stateFilter } } : {}),
    ...(managementFilter && managementFilter !== "ALL"
      ? { managementType: managementFilter }
      : {}),
    ...(query.admissionOpen === true
      ? {
          admissionStartDate: { lte: now },
          admissionEndDate: { gte: now },
        }
      : {}),
    ...(query.courseId || courseNameQuery || hasQuotaFilter || query.hasAvailableSeats
      ? {
          courses: {
            some: courseWhere,
          },
        }
      : {}),
    ...(andClauses.length > 0 ? { AND: andClauses } : {}),
  };

  const sortBy = query.sortBy ?? "name_asc";
  const usedNearestFallback = sortBy === "nearest";
  const requiresInMemoryNormalizedFilter = Boolean(
    stateFilter || districtFilter || courseNameQuery || searchQuery
  );
  const canPaginateInDb =
    !requiresInMemoryNormalizedFilter &&
    (sortBy === "name_asc" || sortBy === "name_desc" || sortBy === "nearest");

  const includeClause = {
    courses: {
      where: {
        isActive: true,
        ...(query.courseId ? { id: query.courseId } : {}),
        ...(coursePreFilterTokens.length > 0
          ? {
              OR: coursePreFilterTokens.flatMap((token) => [
                { name: { contains: token } },
                { code: { contains: token } },
              ]),
            }
          : {}),
      },
      include: {
        department: {
          select: { id: true, name: true, code: true },
        },
        seatQuotas: {
          where: quotaIncludeWhere,
        },
      },
      orderBy: { name: "asc" as const },
    },
  };

  let colleges;
  let totalCount: number;

  if (canPaginateInDb) {
    const orderBy: Prisma.CollegeOrderByWithRelationInput = {
      name: sortBy === "name_desc" ? "desc" : "asc",
    };

    const [count, rows] = await Promise.all([
      prisma.college.count({ where }),
      prisma.college.findMany({
        where,
        include: includeClause,
        orderBy,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    totalCount = count;
    colleges = rows;
  } else {
    const rows = await prisma.college.findMany({
      where,
      include: includeClause,
      orderBy: { name: sortBy === "name_desc" ? "desc" : "asc" },
    });

    const filteredRows = rows
      .map((college) => {
        if (stateFilter && normalizeStateName(college.state) !== stateFilter) {
          return null;
        }
        if (districtFilter) {
          const distNorm = normalizeDistrictName(college.district);
          const cityNorm = normalizeDistrictName(college.city);
          if (!distNorm.includes(districtFilter) && !cityNorm.includes(districtFilter)) {
            return null;
          }
        }

        const matchedCourses = courseNameQuery
          ? college.courses.filter((c) => matchesCourseQuery(c.name, c.code, courseNameQuery))
          : college.courses;

        if (courseNameQuery) {
          const hasEligibleCourse = matchedCourses.some((course) =>
            hasQuotaFilter || query.hasAvailableSeats ? course.seatQuotas.length > 0 : true
          );
          if (!hasEligibleCourse) {
            return null;
          }
        }

        if (searchQuery) {
          const collegeMatches = matchesNormalizedText(
            [
              college.name,
              college.code,
              college.city,
              college.district,
              college.state,
              college.affiliatedUniversity,
            ],
            searchQuery
          );
          const courseMatches = matchedCourses.some((c) =>
            matchesCourseQuery(c.name, c.code, searchQuery)
          );
          if (!collegeMatches && !courseMatches) {
            return null;
          }
        }

        return {
          ...college,
          courses: matchedCourses,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    colleges = filteredRows;
    totalCount = filteredRows.length;
  }

  const savedIds = await getSavedCollegeIdsSet(
    student.id,
    colleges.map((c) => c.id)
  );

  const mapped = colleges.map((college) => {
    const admissionOpen = isCollegeAdmissionOpen(college, now);

    const matchingCourses = college.courses.filter((course) => {
      if (query.hasAvailableSeats) {
        return course.seatQuotas.some((q) => q.availableSeats > 0);
      }
      return true;
    });

    const availableSeats = matchingCourses.reduce(
      (sum, course) => sum + course.seatQuotas.reduce((qSum, q) => qSum + q.availableSeats, 0),
      0
    );

    const primaryCourse = matchingCourses[0] ?? null;
    const minAnnualFee =
      matchingCourses.length > 0
        ? Math.min(...matchingCourses.map((c) => Number(c.tuitionFee)))
        : null;

    const allQuotas = matchingCourses.flatMap((c) => c.seatQuotas);
    const academicYear = getLatestAcademicYear(allQuotas);

    return {
      collegeId: college.id,
      collegeName: college.name,
      collegeCode: college.code,
      managementType: college.managementType,
      affiliatedUniversity: college.affiliatedUniversity,
      locationMapUrl: college.locationMapUrl,
      location: {
        state: college.state,
        district: college.district,
        city: college.city,
        country: college.country,
        address: college.address,
        pincode: college.pincode,
      },
      distanceKm: null,
      distanceSortingAvailable: false,
      admissionOpen,
      academicYear,
      course: primaryCourse
        ? {
            id: primaryCourse.id,
            name: primaryCourse.name,
            code: primaryCourse.code,
            description: primaryCourse.description,
            degreeType: primaryCourse.degreeType,
            durationYears: primaryCourse.durationYears,
            annualFee: Number(primaryCourse.tuitionFee),
            bookingFee: Number(primaryCourse.bookingFee),
          }
        : null,
      courses: matchingCourses.map((course) => ({
        id: course.id,
        name: course.name,
        code: course.code,
        degreeType: course.degreeType,
        durationYears: course.durationYears,
        annualFee: Number(course.tuitionFee),
        bookingFee: Number(course.bookingFee),
        availableSeats: course.seatQuotas.reduce((s, q) => s + q.availableSeats, 0),
      })),
      requiresCourseSelection: matchingCourses.length > 1 && !query.courseId && !query.courseName,
      courseCount: matchingCourses.length,
      availableSeats,
      minAnnualFee,
      canBook: admissionOpen && availableSeats > 0,
      isSaved: savedIds.has(college.id),
    };
  });

  if (!canPaginateInDb) {
    mapped.sort((a, b) => {
      switch (sortBy) {
        case "available_seats":
          return (b.availableSeats - a.availableSeats) * (query.sortOrder === "asc" ? -1 : 1);
        case "fee_asc":
          return (a.minAnnualFee ?? Number.MAX_SAFE_INTEGER) - (b.minAnnualFee ?? Number.MAX_SAFE_INTEGER);
        case "fee_desc":
          return (b.minAnnualFee ?? 0) - (a.minAnnualFee ?? 0);
        case "name_desc":
          return b.collegeName.localeCompare(a.collegeName);
        default:
          return a.collegeName.localeCompare(b.collegeName);
      }
    });
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / query.limit));
  const pagedItems = canPaginateInDb
    ? mapped
    : mapped.slice((query.page - 1) * query.limit, query.page * query.limit);

  return {
    items: pagedItems,
    usedNearestFallback,
    pagination: {
      page: query.page,
      limit: query.limit,
      total: totalCount,
      totalPages,
      hasNextPage: query.page < totalPages,
    },
  };
}

export async function getStudentCollegeDetails(
  userId: string,
  collegeId: string,
  query: { courseId?: string }
) {
  const student = await getAuthenticatedStudentRecord(userId);
  const now = new Date();

  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    include: {
      departments: {
        select: { id: true, name: true, code: true },
        orderBy: { name: "asc" },
      },
      courses: {
        where: { isActive: true },
        include: {
          department: {
            select: { id: true, name: true, code: true },
          },
          seatQuotas: {
            where: { quotaType: { not: QuotaType.CONSULTANCY } },
          },
        },
        orderBy: { name: "asc" },
      },
    },
  });

  if (!college || !college.isActive) {
    throw new AppError("College not found", 404, "COLLEGE_NOT_FOUND");
  }

  const admissionOpen = isCollegeAdmissionOpen(college, now);
  const selectedCourse = query.courseId
    ? college.courses.find((c) => c.id === query.courseId) ?? null
    : college.courses[0] ?? null;

  if (query.courseId && !selectedCourse) {
    throw new AppError(
      "Selected course offering not found at this college",
      404,
      "COURSE_NOT_FOUND"
    );
  }

  const saved = await isCollegeSaved(student.id, college.id);

  const selectedCourseSummary = selectedCourse
    ? {
        id: selectedCourse.id,
        name: selectedCourse.name,
        code: selectedCourse.code,
        description: selectedCourse.description,
        degreeType: selectedCourse.degreeType,
        department: selectedCourse.department,
        durationMonths: selectedCourse.durationYears * 12,
        durationYears: selectedCourse.durationYears,
        intakeCapacity: selectedCourse.intakeCapacity,
        annualFee: Number(selectedCourse.tuitionFee),
        bookingFee: Number(selectedCourse.bookingFee),
        totalSeats: selectedCourse.seatQuotas.reduce((s, q) => s + q.totalSeats, 0),
        availableSeats: selectedCourse.seatQuotas.reduce((s, q) => s + q.availableSeats, 0),
        academicYear: getLatestAcademicYear(selectedCourse.seatQuotas),
        canBook:
          admissionOpen &&
          selectedCourse.seatQuotas.some((q) => q.availableSeats > 0),
      }
    : null;

  const totalCollegeAvailableSeats = college.courses.reduce(
    (sum, course) => sum + course.seatQuotas.reduce((qSum, q) => qSum + q.availableSeats, 0),
    0
  );

  return {
    college: {
      collegeId: college.id,
      collegeName: college.name,
      collegeCode: college.code,
      description: college.description,
      managementType: college.managementType,
      address: college.address,
      state: college.state,
      district: college.district,
      city: college.city,
      country: college.country,
      pincode: college.pincode,
      locationMapUrl: college.locationMapUrl,
      distanceKm: null,
      affiliatedUniversity: college.affiliatedUniversity,
      approvalInfo: college.approvalInfo,
      accreditation: college.accreditation,
      admissionOpen,
      admissionStartDate: college.admissionStartDate?.toISOString() ?? null,
      admissionEndDate: college.admissionEndDate?.toISOString() ?? null,
      totalAvailableSeats: totalCollegeAvailableSeats,
      departments: college.departments,
    },
    selectedCourse: selectedCourseSummary,
    courses: college.courses.map((course) => {
      const totalSeats = course.seatQuotas.reduce((s, q) => s + q.totalSeats, 0);
      const availableSeats = course.seatQuotas.reduce((s, q) => s + q.availableSeats, 0);
      return {
        courseId: course.id,
        courseName: course.name,
        courseCode: course.code,
        description: course.description,
        degreeType: course.degreeType,
        departmentId: course.departmentId,
        departmentName: course.department?.name ?? null,
        department: course.department,
        durationYears: course.durationYears,
        intakeCapacity: course.intakeCapacity,
        annualFee: Number(course.tuitionFee),
        bookingFee: Number(course.bookingFee),
        totalSeats,
        availableSeats,
        academicYear: getLatestAcademicYear(course.seatQuotas),
        canBook: admissionOpen && availableSeats > 0,
      };
    }),
    facilities: parseFacilities(college.facilities),
    contact: {
      officialPhone: college.officialPhone,
      officialEmail: college.officialEmail,
      website: college.website,
      address: college.address,
    },
    studentContext: {
      isSaved: saved,
      canBook: admissionOpen && totalCollegeAvailableSeats > 0,
      requiresCourseSelection: college.courses.length > 1 && !query.courseId,
    },
  };
}

export async function getStudentCollegeCourses(collegeId: string) {
  const now = new Date();
  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    include: {
      courses: {
        where: { isActive: true },
        include: {
          department: {
            select: { id: true, name: true, code: true },
          },
          seatQuotas: {
            where: { quotaType: { not: QuotaType.CONSULTANCY } },
            orderBy: [{ academicYear: "desc" }, { quotaType: "asc" }],
          },
        },
        orderBy: { name: "asc" },
      },
    },
  });

  if (!college || !college.isActive) {
    throw new AppError("College not found", 404, "COLLEGE_NOT_FOUND");
  }

  const admissionOpen = isCollegeAdmissionOpen(college, now);

  return {
    collegeId: college.id,
    collegeName: college.name,
    admissionOpen,
    admissionStartDate: college.admissionStartDate?.toISOString() ?? null,
    admissionEndDate: college.admissionEndDate?.toISOString() ?? null,
    courses: college.courses.map((course) => {
      const totalSeats = course.seatQuotas.reduce((sum, q) => sum + q.totalSeats, 0);
      const availableSeats = course.seatQuotas.reduce((sum, q) => sum + q.availableSeats, 0);
      return {
        collegeCourseOfferingId: course.id,
        courseId: course.id,
        collegeId: college.id,
        departmentId: course.departmentId,
        departmentName: course.department?.name ?? null,
        department: course.department,
        courseName: course.name,
        courseCode: course.code,
        degreeType: course.degreeType,
        description: course.description,
        durationMonths: course.durationYears * 12,
        durationYears: course.durationYears,
        intakeCapacity: course.intakeCapacity,
        tuitionFee: Number(course.tuitionFee),
        annualFee: Number(course.tuitionFee),
        bookingFee: Number(course.bookingFee),
        admissionStatus: admissionOpen ? "OPEN" : "CLOSED",
        academicYear: getLatestAcademicYear(course.seatQuotas),
        availableCategories: course.seatQuotas.map((q) => {
          const fees = computeQuotaFeeBreakdown(q.bookingFee);
          const hasQuotaFee = q.bookingFee !== null && q.bookingFee !== undefined;
          return {
            seatQuotaId: q.id,
            quotaType: q.quotaType,
            categoryName: formatQuotaCategoryName(q.quotaType),
            academicYear: q.academicYear,
            availableSeats: q.availableSeats,
            totalSeats: q.totalSeats,
            bookingFee: fees.bookingFee,
            canBook: admissionOpen && q.availableSeats > 0 && hasQuotaFee,
          };
        }),
        totalSeats,
        availableSeats,
        canBook: admissionOpen && availableSeats > 0,
      };
    }),
  };
}

export async function getStudentCourseSeats(
  collegeId: string,
  courseId: string,
  academicYear?: string
) {
  const now = new Date();
  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    select: {
      id: true,
      name: true,
      isActive: true,
      admissionStartDate: true,
      admissionEndDate: true,
    },
  });

  if (!college || !college.isActive) {
    throw new AppError("College not found", 404, "COLLEGE_NOT_FOUND");
  }

  const course = await prisma.course.findFirst({
    where: {
      id: courseId,
      collegeId,
      isActive: true,
    },
    include: {
      seatQuotas: {
        where: {
          quotaType: { not: QuotaType.CONSULTANCY },
          ...(academicYear ? { academicYear } : {}),
        },
        orderBy: { quotaType: "asc" },
      },
    },
  });

  if (!course) {
    throw new AppError("Course offering not found for this college", 404, "COURSE_NOT_FOUND");
  }

  const admissionOpen = isCollegeAdmissionOpen(college, now);

  const categories = course.seatQuotas.map((quota) => {
    const isFull = quota.availableSeats <= 0;
    const hasQuotaFee = quota.bookingFee !== null && quota.bookingFee !== undefined;
    const canBook = admissionOpen && !isFull && hasQuotaFee;
    const feeBreakdown = computeQuotaFeeBreakdown(quota.bookingFee);

    const status =
      !admissionOpen
        ? "CLOSED"
        : isFull
          ? "FULL"
          : !hasQuotaFee
            ? "FEE_NOT_SET"
            : quota.availableSeats <= 5
              ? "LIMITED"
              : "AVAILABLE";

    return {
      seatQuotaId: quota.id,
      categoryId: quota.quotaType,
      quotaType: quota.quotaType,
      categoryName: formatQuotaCategoryName(quota.quotaType),
      academicYear: quota.academicYear,
      totalSeats: quota.totalSeats,
      availableSeats: quota.availableSeats,
      heldSeats: quota.heldSeats,
      bookedSeats: quota.bookedSeats,
      bookingFee: feeBreakdown.bookingFee,
      convenienceFee: feeBreakdown.convenienceFee,
      totalAmount: feeBreakdown.totalAmount,
      feeSource: feeBreakdown.feeSource,
      currency: "INR" as const,
      status,
      isFull,
      eligible: admissionOpen,
      canBook,
    };
  });

  return {
    collegeId: college.id,
    collegeName: college.name,
    courseId: course.id,
    courseName: course.name,
    courseCode: course.code,
    academicYear: academicYear ?? getLatestAcademicYear(course.seatQuotas),
    admissionOpen,
    reservationDurationMinutes: RESERVATION_DURATION_MINUTES,
    maxSeatsPerBooking: MAX_SEATS_PER_BOOKING,
    categories,
  };
}
