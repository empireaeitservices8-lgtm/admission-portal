import { BookingStatus, QuotaType, SeatHoldStatus, type Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import type { StudentDashboardResponse } from "../types/student.types.js";
import { AppError } from "../utils/appError.js";
import { expireOverdueReservationsForStudent } from "./studentBookingExpiry.service.js";
import { getUnreadNotificationCount } from "./studentNotification.service.js";
import { countSavedColleges } from "./studentSavedCollege.service.js";
import {
  BSC_NURSING_DISPLAY_NAME,
  buildCoursePreFilterTokens,
  formatCourseDisplayName,
  formatDistrictDisplayName,
  formatStateDisplayName,
  isBscNursingCourse,
  matchesCourseQuery,
  normalizeCompactKey,
  normalizeCourseName,
  normalizeDistrictName,
  normalizeStateName,
  normalizeText,
} from "../utils/normalization.util.js";

function computeStudentInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    return "ST";
  }
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export async function getAuthenticatedStudentRecord(userId: string) {
  const student = await prisma.student.findUnique({
    where: { userId },
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          isActive: true,
        },
      },
    },
  });

  if (!student) {
    throw new AppError("Student profile not found for this user", 404, "STUDENT_PROFILE_NOT_FOUND");
  }

  if (!student.user.isActive) {
    throw new AppError("Student account is inactive", 403, "ACCOUNT_INACTIVE");
  }

  return student;
}

function buildLocationCollegeWhere(
  state?: string | null,
  district?: string | null
): Prisma.CollegeWhereInput {
  const where: Prisma.CollegeWhereInput = {};
  const stateKey = normalizeStateName(state);
  if (stateKey) {
    where.state = { contains: stateKey };
  }
  const districtKey = normalizeDistrictName(district);
  if (districtKey) {
    where.OR = [
      { district: { contains: districtKey } },
      { city: { contains: districtKey } },
    ];
  }
  return where;
}

function matchesCollegeLocationFilter(
  college: { state?: string | null; district?: string | null; city?: string | null },
  stateKey: string,
  districtKey: string
): boolean {
  if (stateKey && normalizeStateName(college.state) !== stateKey) {
    return false;
  }
  if (districtKey) {
    const distNorm = normalizeDistrictName(college.district);
    const cityNorm = normalizeDistrictName(college.city);
    if (!distNorm.includes(districtKey) && !cityNorm.includes(districtKey)) {
      return false;
    }
  }
  return true;
}

export async function getStudentDashboard(
  userId: string,
  query: { state?: string; district?: string }
): Promise<StudentDashboardResponse> {
  const student = await getAuthenticatedStudentRecord(userId);
  await expireOverdueReservationsForStudent(student.id);

  const selectedState = normalizeText(query.state) || normalizeText(student.state) || null;
  const selectedDistrict = normalizeText(query.district) || normalizeText(student.district) || null;
  const now = new Date();

  const locationBaseWhere: Prisma.CollegeWhereInput = {
    isActive: true,
    ...buildLocationCollegeWhere(selectedState, selectedDistrict),
  };

  const openAdmissionBaseWhere: Prisma.CollegeWhereInput = {
    ...locationBaseWhere,
    admissionStartDate: { lte: now },
    admissionEndDate: { gte: now },
  };

  let preferredCourseInfo: { id: string | null; name: string | null } | null = null;
  if (student.preferredCourse && normalizeText(student.preferredCourse).length > 0) {
    const prefName = normalizeText(student.preferredCourse);
    const matchedCourse = await prisma.course.findFirst({
      where: {
        isActive: true,
        OR: [{ name: { contains: prefName } }, { code: { equals: prefName } }],
      },
      select: {
        id: true,
        name: true,
      },
    });

    preferredCourseInfo = {
      id: matchedCourse?.id ?? null,
      name: matchedCourse?.name ?? prefName,
    };
  }

  const [admissionStartedCount, bscNursingCandidates, nriSeatsCount, notificationCount] =
    await Promise.all([
      prisma.college.count({
        where: {
          ...openAdmissionBaseWhere,
          courses: {
            some: {
              isActive: true,
            },
          },
        },
      }),
      prisma.college.findMany({
        where: {
          ...locationBaseWhere,
          courses: {
            some: {
              isActive: true,
              OR: [{ name: { contains: "nursing" } }, { code: { contains: "bscn" } }],
            },
          },
        },
        select: {
          id: true,
          state: true,
          district: true,
          city: true,
          courses: {
            where: { isActive: true },
            select: { name: true, code: true },
          },
        },
      }),
      prisma.college.count({
        where: {
          ...openAdmissionBaseWhere,
          courses: {
            some: {
              isActive: true,
              seatQuotas: {
                some: {
                  quotaType: QuotaType.NRI,
                  availableSeats: { gt: 0 },
                },
              },
            },
          },
        },
      }),
      getUnreadNotificationCount(userId),
    ]);

  const targetStateKey = normalizeStateName(selectedState);
  const targetDistrictKey = normalizeDistrictName(selectedDistrict);
  const uniqueBscNursingCollegeIds = new Set<string>();

  for (const col of bscNursingCandidates) {
    if (!matchesCollegeLocationFilter(col, targetStateKey, targetDistrictKey)) {
      continue;
    }
    if (col.courses.some((course) => isBscNursingCourse(course.name, course.code))) {
      uniqueBscNursingCollegeIds.add(col.id);
    }
  }

  return {
    student: {
      id: student.id,
      userId: student.user.id,
      name: student.user.fullName,
      initials: computeStudentInitials(student.user.fullName),
      profileImageUrl: null,
    },
    location: {
      state: selectedState,
      district: selectedDistrict,
    },
    preferredCourse: preferredCourseInfo,
    preferredCategory: student.category ?? null,
    cards: {
      admissionStarted: {
        collegeCount: admissionStartedCount,
      },
      preferredCourse: {
        title: BSC_NURSING_DISPLAY_NAME,
        subtitle: "Colleges near you",
        courseName: BSC_NURSING_DISPLAY_NAME,
        collegeCount: uniqueBscNursingCollegeIds.size,
      },
      nriSeats: {
        collegeCount: nriSeatsCount,
      },
    },
    unreadNotificationCount: notificationCount.unreadCount,
  };
}

export async function getAvailableStates() {
  const colleges = await prisma.college.findMany({
    where: { isActive: true },
    select: { state: true },
  });

  const uniqueStates = new Map<string, { id: string; name: string }>();
  for (const col of colleges) {
    const id = normalizeStateName(col.state);
    if (!id) {
      continue;
    }
    const formatted = formatStateDisplayName(col.state);
    if (!uniqueStates.has(id)) {
      uniqueStates.set(id, { id, name: formatted });
    }
  }

  return Array.from(uniqueStates.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "en", { sensitivity: "base" })
  );
}

export async function getDistrictsByState(query: { state?: string; stateId?: string }) {
  const stateFilterKey = normalizeStateName(query.state || query.stateId);
  const where: Prisma.CollegeWhereInput = {
    isActive: true,
    ...(stateFilterKey ? { state: { contains: stateFilterKey } } : {}),
  };

  const colleges = await prisma.college.findMany({
    where,
    select: {
      district: true,
      city: true,
      state: true,
    },
  });

  const seen = new Map<string, { id: string; name: string; state: string }>();

  for (const c of colleges) {
    const collegeStateKey = normalizeStateName(c.state);
    if (stateFilterKey && collegeStateKey !== stateFilterKey) {
      continue;
    }

    const rawLabel = normalizeText(c.district) || normalizeText(c.city);
    const districtKey = normalizeDistrictName(rawLabel);
    if (!districtKey) {
      continue;
    }

    const dedupeKey = `${collegeStateKey}::${districtKey}`;
    if (!seen.has(dedupeKey)) {
      seen.set(dedupeKey, {
        id: districtKey,
        name: formatDistrictDisplayName(rawLabel),
        state: formatStateDisplayName(c.state),
      });
    }
  }

  return Array.from(seen.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "en", { sensitivity: "base" })
  );
}

export async function getAvailableCoursesForStudents(query: {
  search?: string;
  state?: string;
  district?: string;
  page: number;
  limit: number;
}) {
  const stateKey = normalizeStateName(query.state);
  const districtKey = normalizeDistrictName(query.district);
  const searchTokens = buildCoursePreFilterTokens(query.search);

  const collegeFilter: Prisma.CollegeWhereInput = {
    isActive: true,
    ...buildLocationCollegeWhere(query.state, query.district),
  };

  const where: Prisma.CourseWhereInput = {
    isActive: true,
    college: collegeFilter,
    ...(searchTokens.length > 0
      ? {
          OR: searchTokens.flatMap((token) => [
            { name: { contains: token } },
            { code: { contains: token } },
          ]),
        }
      : {}),
  };

  const courses = await prisma.course.findMany({
    where,
    include: {
      college: {
        select: { id: true, name: true, state: true, district: true, city: true },
      },
      seatQuotas: {
        where: { quotaType: { not: QuotaType.CONSULTANCY } },
        select: { availableSeats: true },
      },
    },
    orderBy: { name: "asc" },
  });

  const grouped = new Map<
    string,
    {
      name: string;
      sampleCourseId: string;
      codes: Set<string>;
      collegeIds: Set<string>;
      availableSeats: number;
    }
  >();

  for (const course of courses) {
    if (!matchesCollegeLocationFilter(course.college, stateKey, districtKey)) {
      continue;
    }
    if (query.search && !matchesCourseQuery(course.name, course.code, query.search)) {
      continue;
    }

    const key = normalizeCourseName(course.name) || normalizeCompactKey(course.name);
    if (!key) {
      continue;
    }

    const availableSeats = course.seatQuotas.reduce((sum, q) => sum + q.availableSeats, 0);
    const existing = grouped.get(key);
    if (existing) {
      existing.codes.add(course.code);
      existing.collegeIds.add(course.collegeId);
      existing.availableSeats += availableSeats;
    } else {
      grouped.set(key, {
        name: formatCourseDisplayName(course.name),
        sampleCourseId: course.id,
        codes: new Set([course.code]),
        collegeIds: new Set([course.collegeId]),
        availableSeats,
      });
    }
  }

  const allItems = Array.from(grouped.values())
    .map((entry) => ({
      id: entry.sampleCourseId,
      name: entry.name,
      codes: Array.from(entry.codes),
      collegeCount: entry.collegeIds.size,
      availableSeats: entry.availableSeats,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));

  const total = allItems.length;
  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  const offset = (query.page - 1) * query.limit;

  return {
    items: allItems.slice(offset, offset + query.limit),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasNextPage: query.page < totalPages,
    },
  };
}

export async function getStudentPreferences(userId: string) {
  const student = await getAuthenticatedStudentRecord(userId);
  return {
    studentId: student.id,
    state: student.state,
    district: student.district,
    preferredCourse: student.preferredCourse,
    category: student.category,
  };
}

export async function updateStudentPreferences(
  userId: string,
  payload: {
    state?: string | null;
    district?: string | null;
    preferredCourse?: string | null;
    category?: string | null;
  }
) {
  const student = await getAuthenticatedStudentRecord(userId);

  const updated = await prisma.student.update({
    where: { id: student.id },
    data: {
      ...(payload.state !== undefined ? { state: payload.state } : {}),
      ...(payload.district !== undefined ? { district: payload.district } : {}),
      ...(payload.preferredCourse !== undefined
        ? { preferredCourse: payload.preferredCourse }
        : {}),
      ...(payload.category !== undefined ? { category: payload.category } : {}),
    },
    select: {
      id: true,
      state: true,
      district: true,
      preferredCourse: true,
      category: true,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorUserId: userId,
      action: "STUDENT_PREFERENCES_UPDATED",
      entityType: "Student",
      entityId: student.id,
      metadata: payload,
    },
  });

  return {
    studentId: updated.id,
    state: updated.state,
    district: updated.district,
    preferredCourse: updated.preferredCourse,
    category: updated.category,
  };
}

export async function getStudentProfileStatistics(userId: string) {
  const student = await getAuthenticatedStudentRecord(userId);
  await expireOverdueReservationsForStudent(student.id);

  const now = new Date();
  const [totalBookings, activeBookings, activeHolds, savedCollegesCount, unreadNotifications] =
    await Promise.all([
      prisma.seatBooking.count({
        where: { studentId: student.id },
      }),
      prisma.seatBooking.count({
        where: {
          studentId: student.id,
          OR: [
            { status: BookingStatus.CONFIRMED },
            {
              status: BookingStatus.PENDING_PAYMENT,
              seatHold: {
                status: SeatHoldStatus.ACTIVE,
                expiresAt: { gt: now },
              },
            },
          ],
        },
      }),
      prisma.seatHold.count({
        where: {
          studentId: student.id,
          status: SeatHoldStatus.ACTIVE,
          expiresAt: { gt: now },
        },
      }),
      countSavedColleges(student.id),
      getUnreadNotificationCount(userId),
    ]);

  const pastBookings = Math.max(0, totalBookings - activeBookings);

  return {
    student: {
      id: student.id,
      userId: student.user.id,
      name: student.user.fullName,
      initials: computeStudentInitials(student.user.fullName),
      email: student.user.email,
      phone: student.user.phone,
    },
    statistics: {
      totalBookings,
      activeBookings,
      pastBookings,
      activeTemporaryHolds: activeHolds,
      savedColleges: savedCollegesCount,
      unreadNotifications: unreadNotifications.unreadCount,
    },
    preferences: {
      preferredCourse: student.preferredCourse,
      state: student.state,
      district: student.district,
      category: student.category,
    },
  };
}
