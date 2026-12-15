import { Prisma, QuotaType, UserRole } from "@prisma/client";
import { prisma } from "../config/database";
import type { AuthenticatedUser } from "../types/auth.types";
import { AppError } from "../utils/appError";
import {
  buildCoursePreFilterTokens,
  buildTextSearchTokens,
  formatCourseDisplayName,
  matchesCourseQuery,
  matchesNormalizedText,
  normalizeCourseName,
  normalizeDegreeType,
  normalizeDepartmentName,
  normalizeText,
} from "../utils/normalization.util";

export async function getAcademicsOverview(actor: AuthenticatedUser) {
  const collegeScope: Prisma.CollegeWhereInput =
    actor.role === UserRole.COLLEGE_ADMIN ? { id: { in: actor.collegeIds } } : {};

  const [departmentsCount, coursesCount, quotaAgg] = await Promise.all([
    prisma.department.count({
      where: { college: collegeScope },
    }),
    prisma.course.count({
      where: { college: collegeScope, isActive: true },
    }),
    prisma.seatQuota.aggregate({
      where: { course: { college: collegeScope } },
      _sum: {
        totalSeats: true,
        availableSeats: true,
        heldSeats: true,
        bookedSeats: true,
      },
    }),
  ]);

  return {
    departmentsCount,
    coursesCount,
    totalSeats: quotaAgg._sum.totalSeats ?? 0,
    availableSeats: quotaAgg._sum.availableSeats ?? 0,
    heldSeats: quotaAgg._sum.heldSeats ?? 0,
    bookedSeats: quotaAgg._sum.bookedSeats ?? 0,
  };
}

export async function listDepartments(
  actor: AuthenticatedUser,
  query: { search?: string; collegeId?: string; page: number; limit: number }
) {
  const deptTokens = buildTextSearchTokens(query.search);
  const where: Prisma.DepartmentWhereInput = {
    ...(query.collegeId ? { collegeId: query.collegeId } : {}),
    ...(actor.role === UserRole.COLLEGE_ADMIN
      ? { collegeId: { in: actor.collegeIds } }
      : {}),
    ...(deptTokens.length > 0
      ? {
          OR: deptTokens.flatMap((token) => [
            { name: { contains: token } },
            { code: { contains: token } },
            { college: { name: { contains: token } } },
          ]),
        }
      : {}),
  };

  if (query.search && normalizeText(query.search).length > 0) {
    const candidates = await prisma.department.findMany({
      where,
      include: {
        college: { select: { id: true, name: true, code: true } },
        _count: { select: { courses: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    const filtered = candidates.filter((d) =>
      matchesNormalizedText([d.name, d.code, d.college.name], query.search)
    );
    const total = filtered.length;
    const offset = (query.page - 1) * query.limit;
    return { items: filtered.slice(offset, offset + query.limit), total };
  }

  const [items, total] = await Promise.all([
    prisma.department.findMany({
      where,
      include: {
        college: { select: { id: true, name: true, code: true } },
        _count: { select: { courses: true } },
      },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.department.count({ where }),
  ]);

  return { items, total };
}

function generateDepartmentCode(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 1) {
    return words[0]!.slice(0, 10).toUpperCase() || "DEPT";
  }
  const initials = words
    .slice(0, 6)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (initials || "DEPT").slice(0, 50);
}

export async function createDepartment(
  actor: AuthenticatedUser,
  input: { collegeId: string; name: string; code?: string }
) {
  if (
    actor.role === UserRole.COLLEGE_ADMIN &&
    !actor.collegeIds.includes(input.collegeId)
  ) {
    throw new AppError("You can only manage your assigned college", 403, "FORBIDDEN");
  }

  const cleanName = normalizeText(input.name);
  const code = (input.code?.trim() || generateDepartmentCode(cleanName)).toUpperCase();
  const targetDeptKey = normalizeDepartmentName(cleanName);

  const existingDepts = await prisma.department.findMany({
    where: { collegeId: input.collegeId },
    select: { id: true, name: true, code: true },
  });
  if (
    existingDepts.some(
      (d) => normalizeDepartmentName(d.name) === targetDeptKey || d.code.toUpperCase() === code
    )
  ) {
    throw new AppError(
      "An equivalent department already exists in this college",
      409,
      "DEPARTMENT_EXISTS"
    );
  }

  return prisma.department.create({
    data: {
      collegeId: input.collegeId,
      name: cleanName,
      code,
    },
    include: {
      college: { select: { id: true, name: true, code: true } },
      _count: { select: { courses: true } },
    },
  });
}

export async function listCourses(
  actor: AuthenticatedUser,
  query: { search?: string; collegeId?: string; page: number; limit: number }
) {
  const isManager =
    actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.COLLEGE_ADMIN;

  const courseSearchTokens = [
    ...new Set([
      ...buildCoursePreFilterTokens(query.search),
      ...buildTextSearchTokens(query.search),
    ]),
  ];

  const where: Prisma.CourseWhereInput = {
    ...(query.collegeId ? { collegeId: query.collegeId } : {}),
    ...(actor.role === UserRole.COLLEGE_ADMIN
      ? { collegeId: { in: actor.collegeIds } }
      : {}),
    ...(!isManager
      ? {
          isActive: true,
          seatQuotas: {
            some: {
              availableSeats: { gt: 0 },
            },
          },
        }
      : {}),
    ...(courseSearchTokens.length > 0
      ? {
          OR: courseSearchTokens.flatMap((token) => [
            { name: { contains: token } },
            { code: { contains: token } },
            { degreeType: { contains: token } },
            { college: { name: { contains: token } } },
          ]),
        }
      : {}),
  };

  if (query.search && normalizeText(query.search).length > 0) {
    const candidates = await prisma.course.findMany({
      where,
      include: {
        college: { select: { id: true, name: true, code: true } },
        department: { select: { id: true, name: true, code: true } },
        seatQuotas: {
          select: {
            id: true,
            academicYear: true,
            quotaType: true,
            totalSeats: true,
            availableSeats: true,
            heldSeats: true,
            bookedSeats: true,
          },
        },
        _count: { select: { seatQuotas: true, applications: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const filtered = candidates.filter(
      (c) =>
        matchesCourseQuery(c.name, c.code, query.search) ||
        matchesNormalizedText([c.degreeType, c.college.name], query.search)
    );
    const total = filtered.length;
    const offset = (query.page - 1) * query.limit;
    return { items: filtered.slice(offset, offset + query.limit), total };
  }

  const [items, total] = await Promise.all([
    prisma.course.findMany({
      where,
      include: {
        college: { select: { id: true, name: true, code: true } },
        department: { select: { id: true, name: true, code: true } },
        seatQuotas: {
          select: {
            id: true,
            academicYear: true,
            quotaType: true,
            totalSeats: true,
            availableSeats: true,
            heldSeats: true,
            bookedSeats: true,
          },
        },
        _count: { select: { seatQuotas: true, applications: true } },
      },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.course.count({ where }),
  ]);

  return { items, total };
}

function generateCourseCode(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const base =
    words.length === 1
      ? words[0]!.slice(0, 10).toUpperCase()
      : words
          .slice(0, 5)
          .map((w) => w.slice(0, 3).toUpperCase())
          .join("-");
  const suffix = String(Date.now() % 1000).padStart(3, "0");
  return `${base || "CRS"}-${suffix}`.slice(0, 50);
}

export async function createCourse(
  actor: AuthenticatedUser,
  input: {
    collegeId: string;
    departmentId?: string;
    name: string;
    code?: string;
    degreeType: string;
    durationYears: number;
    intakeCapacity: number;
    tuitionFee: number;
    bookingFee?: number;
  }
) {
  if (
    actor.role === UserRole.COLLEGE_ADMIN &&
    !actor.collegeIds.includes(input.collegeId)
  ) {
    throw new AppError("You can only manage your assigned college", 403, "FORBIDDEN");
  }

  const displayCourseName = formatCourseDisplayName(input.name) || normalizeText(input.name);
  const code = (input.code?.trim() || generateCourseCode(displayCourseName)).toUpperCase();
  const targetCourseKey = normalizeCourseName(displayCourseName);
  const targetDegreeKey = normalizeDegreeType(input.degreeType);

  const existingCourses = await prisma.course.findMany({
    where: { collegeId: input.collegeId },
    select: { id: true, name: true, code: true, degreeType: true },
  });

  const duplicate = existingCourses.find(
    (c) =>
      c.code.toUpperCase() === code ||
      (normalizeCourseName(c.name) === targetCourseKey &&
        normalizeDegreeType(c.degreeType) === targetDegreeKey)
  );
  if (duplicate) {
    throw new AppError(
      `An equivalent course (${displayCourseName}) already exists for this college`,
      409,
      "COURSE_EXISTS"
    );
  }

  return prisma.course.create({
    data: {
      collegeId: input.collegeId,
      departmentId: input.departmentId ?? null,
      name: displayCourseName,
      code,
      degreeType: normalizeText(input.degreeType),
      durationYears: input.durationYears,
      intakeCapacity: input.intakeCapacity,
      tuitionFee: input.tuitionFee,
      bookingFee: input.bookingFee ?? 0,
      isActive: true,
    },
    include: {
      college: { select: { id: true, name: true, code: true } },
      department: { select: { id: true, name: true, code: true } },
    },
  });
}

export async function listSeatQuotas(
  actor: AuthenticatedUser,
  query: {
    search?: string;
    academicYear?: string;
    quotaType?: QuotaType;
    page: number;
    limit: number;
  }
) {
  const quotaSearchTokens = [
    ...new Set([
      ...buildCoursePreFilterTokens(query.search),
      ...buildTextSearchTokens(query.search),
    ]),
  ];

  const where: Prisma.SeatQuotaWhereInput = {
    ...(query.academicYear ? { academicYear: query.academicYear } : {}),
    ...(query.quotaType ? { quotaType: query.quotaType } : {}),
    ...(actor.role === UserRole.COLLEGE_ADMIN
      ? { course: { collegeId: { in: actor.collegeIds } } }
      : {}),
    ...(quotaSearchTokens.length > 0
      ? {
          OR: quotaSearchTokens.flatMap((token) => [
            { academicYear: { contains: token } },
            { course: { name: { contains: token } } },
            { course: { code: { contains: token } } },
            { course: { college: { name: { contains: token } } } },
          ]),
        }
      : {}),
  };

  if (query.search && normalizeText(query.search).length > 0) {
    const candidates = await prisma.seatQuota.findMany({
      where,
      include: {
        course: {
          select: {
            id: true,
            name: true,
            code: true,
            college: { select: { id: true, name: true, code: true } },
          },
        },
      },
      orderBy: [{ academicYear: "desc" }, { createdAt: "desc" }],
    });
    const filtered = candidates.filter(
      (q) =>
        matchesCourseQuery(q.course.name, q.course.code, query.search) ||
        matchesNormalizedText([q.academicYear, q.course.college.name], query.search)
    );
    const total = filtered.length;
    const offset = (query.page - 1) * query.limit;
    return { items: filtered.slice(offset, offset + query.limit), total };
  }

  const [items, total] = await Promise.all([
    prisma.seatQuota.findMany({
      where,
      include: {
        course: {
          select: {
            id: true,
            name: true,
            code: true,
            college: { select: { id: true, name: true, code: true } },
          },
        },
      },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ academicYear: "desc" }, { createdAt: "desc" }],
    }),
    prisma.seatQuota.count({ where }),
  ]);

  return { items, total };
}

export async function createSeatQuota(
  actor: AuthenticatedUser,
  input: {
    courseId: string;
    academicYear: string;
    quotaType: QuotaType;
    totalSeats: number;
  }
) {
  const course = await prisma.course.findUnique({ where: { id: input.courseId } });
  if (!course) {
    throw new AppError("Course not found", 404, "COURSE_NOT_FOUND");
  }

  if (
    actor.role === UserRole.COLLEGE_ADMIN &&
    !actor.collegeIds.includes(course.collegeId)
  ) {
    throw new AppError("You can only manage your assigned college", 403, "FORBIDDEN");
  }

  return prisma.seatQuota.create({
    data: {
      courseId: input.courseId,
      academicYear: input.academicYear,
      quotaType: input.quotaType,
      totalSeats: input.totalSeats,
      availableSeats: input.totalSeats,
      heldSeats: 0,
      bookedSeats: 0,
    },
    include: {
      course: {
        select: {
          id: true,
          name: true,
          code: true,
          college: { select: { id: true, name: true, code: true } },
        },
      },
    },
  });
}

export async function updateDepartment(
  actor: AuthenticatedUser,
  id: string,
  input: { name?: string; code?: string }
) {
  const existing = await prisma.department.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("Department not found", 404, "DEPARTMENT_NOT_FOUND");
  }
  if (
    actor.role === UserRole.COLLEGE_ADMIN &&
    !actor.collegeIds.includes(existing.collegeId)
  ) {
    throw new AppError("You can only manage your assigned college", 403, "FORBIDDEN");
  }

  const nextDeptName = input.name !== undefined ? normalizeText(input.name) : existing.name;
  const nextDeptCode = input.code !== undefined ? input.code.trim().toUpperCase() : existing.code;

  if (input.name !== undefined || input.code !== undefined) {
    const siblingDepts = await prisma.department.findMany({
      where: { collegeId: existing.collegeId, NOT: { id } },
      select: { name: true, code: true },
    });
    const targetDeptKey = normalizeDepartmentName(nextDeptName);
    if (
      siblingDepts.some(
        (d) =>
          normalizeDepartmentName(d.name) === targetDeptKey ||
          d.code.toUpperCase() === nextDeptCode
      )
    ) {
      throw new AppError(
        "An equivalent department already exists in this college",
        409,
        "DEPARTMENT_EXISTS"
      );
    }
  }

  return prisma.department.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: nextDeptName } : {}),
      ...(input.code !== undefined ? { code: nextDeptCode } : {}),
    },
    include: {
      college: { select: { id: true, name: true, code: true } },
      _count: { select: { courses: true } },
    },
  });
}

export async function updateCourse(
  actor: AuthenticatedUser,
  id: string,
  input: {
    name?: string;
    code?: string;
    degreeType?: string;
    durationYears?: number;
    intakeCapacity?: number;
    tuitionFee?: number;
    bookingFee?: number;
    isActive?: boolean;
  }
) {
  const existing = await prisma.course.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("Course not found", 404, "COURSE_NOT_FOUND");
  }
  if (
    actor.role === UserRole.COLLEGE_ADMIN &&
    !actor.collegeIds.includes(existing.collegeId)
  ) {
    throw new AppError("You can only manage your assigned college", 403, "FORBIDDEN");
  }

  const nextCourseName =
    input.name !== undefined
      ? formatCourseDisplayName(input.name) || normalizeText(input.name)
      : existing.name;
  const nextCourseCode = input.code !== undefined ? input.code.trim().toUpperCase() : existing.code;
  const nextDegreeType =
    input.degreeType !== undefined ? normalizeText(input.degreeType) : existing.degreeType;

  if (input.name !== undefined || input.code !== undefined || input.degreeType !== undefined) {
    const siblingCourses = await prisma.course.findMany({
      where: { collegeId: existing.collegeId, NOT: { id } },
      select: { name: true, code: true, degreeType: true },
    });
    const targetCourseKey = normalizeCourseName(nextCourseName);
    const targetDegreeKey = normalizeDegreeType(nextDegreeType);
    if (
      siblingCourses.some(
        (c) =>
          c.code.toUpperCase() === nextCourseCode ||
          (normalizeCourseName(c.name) === targetCourseKey &&
            normalizeDegreeType(c.degreeType) === targetDegreeKey)
      )
    ) {
      throw new AppError(
        `An equivalent course (${nextCourseName}) already exists for this college`,
        409,
        "COURSE_EXISTS"
      );
    }
  }

  return prisma.course.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: nextCourseName } : {}),
      ...(input.code !== undefined ? { code: nextCourseCode } : {}),
      ...(input.degreeType !== undefined ? { degreeType: nextDegreeType } : {}),
      ...(input.durationYears !== undefined
        ? { durationYears: input.durationYears }
        : {}),
      ...(input.intakeCapacity !== undefined
        ? { intakeCapacity: input.intakeCapacity }
        : {}),
      ...(input.tuitionFee !== undefined ? { tuitionFee: input.tuitionFee } : {}),
      ...(input.bookingFee !== undefined ? { bookingFee: input.bookingFee } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    include: {
      college: { select: { id: true, name: true, code: true } },
      department: { select: { id: true, name: true, code: true } },
    },
  });
}

export async function updateSeatQuota(
  actor: AuthenticatedUser,
  id: string,
  input: { academicYear?: string; totalSeats?: number }
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.seatQuota.findUnique({
      where: { id },
      include: { course: { select: { collegeId: true } } },
    });
    if (!existing) {
      throw new AppError("Seat quota not found", 404, "SEAT_QUOTA_NOT_FOUND");
    }
    if (
      actor.role === UserRole.COLLEGE_ADMIN &&
      !actor.collegeIds.includes(existing.course.collegeId)
    ) {
      throw new AppError("You can only manage your assigned college", 403, "FORBIDDEN");
    }

    const allocatedSeats = existing.bookedSeats + existing.heldSeats;
    const nextTotal = input.totalSeats ?? existing.totalSeats;
    if (nextTotal < allocatedSeats) {
      throw new AppError(
        `Total seats (${nextTotal}) cannot be less than currently held and booked seats (${allocatedSeats})`,
        400,
        "INVALID_TOTAL_SEATS"
      );
    }

    const nextAvailable = nextTotal - allocatedSeats;
    const updated = await tx.seatQuota.updateMany({
      where: {
        id,
        version: existing.version,
        bookedSeats: existing.bookedSeats,
        heldSeats: existing.heldSeats,
      },
      data: {
        ...(input.academicYear !== undefined ? { academicYear: input.academicYear } : {}),
        ...(input.totalSeats !== undefined
          ? { totalSeats: nextTotal, availableSeats: nextAvailable }
          : {}),
        version: { increment: 1 },
      },
    });

    if (updated.count !== 1) {
      throw new AppError(
        "Seat quota inventory changed concurrently. Please refresh and try again.",
        409,
        "SEAT_QUOTA_CONFLICT"
      );
    }

    return tx.seatQuota.findUniqueOrThrow({
      where: { id },
      include: {
        course: {
          select: {
            id: true,
            name: true,
            code: true,
            college: { select: { id: true, name: true, code: true } },
          },
        },
      },
    });
  });
}

