import { BookingStatus, QuotaType, SeatHoldStatus, type Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import type { StudentDashboardResponse } from "../types/student.types.js";
import { AppError } from "../utils/appError.js";
import { expireOverdueReservationsForStudent } from "./studentBookingExpiry.service.js";
import { getUnreadNotificationCount } from "./studentNotification.service.js";
import { countSavedColleges } from "./studentSavedCollege.service.js";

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
  if (state && state.trim().length > 0) {
    where.state = { equals: state.trim() };
  }
  if (district && district.trim().length > 0) {
    const districtTerm = district.trim();
    where.OR = [
      { district: { contains: districtTerm } },
      { city: { contains: districtTerm } },
    ];
  }
  return where;
}

export async function getStudentDashboard(
  userId: string,
  query: { state?: string; district?: string }
): Promise<StudentDashboardResponse> {
  const student = await getAuthenticatedStudentRecord(userId);
  await expireOverdueReservationsForStudent(student.id);

  const selectedState = query.state?.trim() || student.state || null;
  const selectedDistrict = query.district?.trim() || student.district || null;
  const now = new Date();

  const openAdmissionBaseWhere: Prisma.CollegeWhereInput = {
    isActive: true,
    admissionStartDate: { lte: now },
    admissionEndDate: { gte: now },
    ...buildLocationCollegeWhere(selectedState, selectedDistrict),
  };

  let preferredCourseInfo: { id: string | null; name: string | null } | null = null;
  if (student.preferredCourse && student.preferredCourse.trim().length > 0) {
    const prefName = student.preferredCourse.trim();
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

  const [admissionStartedCount, preferredCourseCount, nriSeatsCount, notificationCount] =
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
      preferredCourseInfo?.name
        ? prisma.college.count({
            where: {
              ...openAdmissionBaseWhere,
              courses: {
                some: {
                  isActive: true,
                  OR: [
                    { name: { contains: student.preferredCourse!.trim() } },
                    { code: { equals: student.preferredCourse!.trim() } },
                  ],
                },
              },
            },
          })
        : Promise.resolve(0),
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
        collegeCount: preferredCourseCount,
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
    distinct: ["state"],
    orderBy: { state: "asc" },
  });

  return colleges.map((c) => ({
    id: c.state,
    name: c.state,
  }));
}

export async function getDistrictsByState(query: { state?: string; stateId?: string }) {
  const stateFilter = query.state?.trim() || query.stateId?.trim();
  const where: Prisma.CollegeWhereInput = {
    isActive: true,
    ...(stateFilter ? { state: { equals: stateFilter } } : {}),
  };

  const colleges = await prisma.college.findMany({
    where,
    select: {
      district: true,
      city: true,
      state: true,
    },
    orderBy: [{ district: "asc" }, { city: "asc" }],
  });

  const seen = new Set<string>();
  const results: Array<{ id: string; name: string; state: string }> = [];

  for (const c of colleges) {
    const label = (c.district?.trim() || c.city.trim());
    const key = `${c.state.toLowerCase()}::${label.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      results.push({
        id: label,
        name: label,
        state: c.state,
      });
    }
  }

  return results;
}

export async function getAvailableCoursesForStudents(query: {
  search?: string;
  state?: string;
  district?: string;
  page: number;
  limit: number;
}) {
  const collegeFilter: Prisma.CollegeWhereInput = {
    isActive: true,
    ...buildLocationCollegeWhere(query.state, query.district),
  };

  const where: Prisma.CourseWhereInput = {
    isActive: true,
    college: collegeFilter,
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search } },
            { code: { contains: query.search } },
          ],
        }
      : {}),
  };

  const courses = await prisma.course.findMany({
    where,
    include: {
      college: {
        select: { id: true, name: true },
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
    const key = course.name.trim().toLowerCase();
    const availableSeats = course.seatQuotas.reduce((sum, q) => sum + q.availableSeats, 0);
    const existing = grouped.get(key);
    if (existing) {
      existing.codes.add(course.code);
      existing.collegeIds.add(course.collegeId);
      existing.availableSeats += availableSeats;
    } else {
      grouped.set(key, {
        name: course.name.trim(),
        sampleCourseId: course.id,
        codes: new Set([course.code]),
        collegeIds: new Set([course.collegeId]),
        availableSeats,
      });
    }
  }

  const allItems = Array.from(grouped.values()).map((entry) => ({
    id: entry.sampleCourseId,
    name: entry.name,
    codes: Array.from(entry.codes),
    collegeCount: entry.collegeIds.size,
    availableSeats: entry.availableSeats,
  }));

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
