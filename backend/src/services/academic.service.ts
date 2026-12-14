import { Prisma, QuotaType, UserRole } from "@prisma/client";
import { prisma } from "../config/database";
import type { AuthenticatedUser } from "../types/auth.types";
import { AppError } from "../utils/appError";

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
  const where: Prisma.DepartmentWhereInput = {
    ...(query.collegeId ? { collegeId: query.collegeId } : {}),
    ...(actor.role === UserRole.COLLEGE_ADMIN
      ? { collegeId: { in: actor.collegeIds } }
      : {}),
    ...(query.search
      ? {
        OR: [
          { name: { contains: query.search } },
          { code: { contains: query.search } },
          { college: { name: { contains: query.search } } },
        ],
      }
      : {}),
  };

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

  const code = (input.code?.trim() || generateDepartmentCode(input.name)).toUpperCase();

  return prisma.department.create({
    data: {
      collegeId: input.collegeId,
      name: input.name,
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
    ...(query.search
      ? {
        OR: [
          { name: { contains: query.search } },
          { code: { contains: query.search } },
          { degreeType: { contains: query.search } },
          { college: { name: { contains: query.search } } },
        ],
      }
      : {}),
  };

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
            bookingFee: true,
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

  const code = (input.code?.trim() || generateCourseCode(input.name)).toUpperCase();

  return prisma.course.create({
    data: {
      collegeId: input.collegeId,
      departmentId: input.departmentId ?? null,
      name: input.name,
      code,
      degreeType: input.degreeType,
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
  const where: Prisma.SeatQuotaWhereInput = {
    ...(query.academicYear ? { academicYear: query.academicYear } : {}),
    ...(query.quotaType ? { quotaType: query.quotaType } : {}),
    ...(actor.role === UserRole.COLLEGE_ADMIN
      ? { course: { collegeId: { in: actor.collegeIds } } }
      : {}),
    ...(query.search
      ? {
        OR: [
          { academicYear: { contains: query.search } },
          { course: { name: { contains: query.search } } },
          { course: { college: { name: { contains: query.search } } } },
        ],
      }
      : {}),
  };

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
    bookingFee?: number | null;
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
      ...(input.bookingFee !== undefined ? { bookingFee: input.bookingFee } : {}),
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

  return prisma.department.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.code !== undefined ? { code: input.code.toUpperCase() } : {}),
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

  return prisma.course.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.code !== undefined ? { code: input.code.toUpperCase() } : {}),
      ...(input.degreeType !== undefined ? { degreeType: input.degreeType } : {}),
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
  input: { academicYear?: string; totalSeats?: number; bookingFee?: number | null }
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
        ...(input.bookingFee !== undefined ? { bookingFee: input.bookingFee } : {}),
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

