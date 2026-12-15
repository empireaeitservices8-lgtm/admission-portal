import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "../config/database";
import { revokeAllUserRefreshTokens } from "./token.service";
import type { AuthenticatedUser } from "../types/auth.types";
import { AppError } from "../utils/appError";

function generateCollegeCode(name: string, city: string, index: number): string {
  const prefix = name
    .replace(/[^a-zA-Z0-9\s]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  const cityPart = city
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 3)
    .toUpperCase();
  const suffix = String(index + 1).padStart(3, "0");
  return `${prefix || "COL"}-${cityPart || "IND"}-${suffix}`.slice(0, 50);
}

export async function listColleges(
  actor: AuthenticatedUser,
  query: {
    search?: string;
    isActive?: boolean;
    admissionOpen?: boolean;
    page: number;
    limit: number;
  }
) {
  const now = new Date();
  const requireOpenWindow =
    query.admissionOpen === true || actor.role === UserRole.STUDENT;

  const where: Prisma.CollegeWhereInput = {
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(requireOpenWindow
      ? {
          isActive: true,
          admissionStartDate: { lte: now },
          admissionEndDate: { gte: now },
        }
      : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search } },
            { code: { contains: query.search } },
            { city: { contains: query.search } },
            { state: { contains: query.search } },
          ],
        }
      : {}),
  };

  if (actor.role === UserRole.COLLEGE_ADMIN) {
    where.id = { in: actor.collegeIds };
  }

  const [items, total] = await Promise.all([
    prisma.college.findMany({
      where,
      include: {
        adminUser: {
          select: { id: true, fullName: true, email: true },
        },
        _count: {
          select: { courses: true, applications: true },
        },
      },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.college.count({ where }),
  ]);

  return { items, total };
}

export async function getCollegeById(actor: AuthenticatedUser, id: string) {
  if (actor.role === UserRole.COLLEGE_ADMIN && !actor.collegeIds.includes(id)) {
    throw new AppError("You can only access your assigned college", 403, "FORBIDDEN");
  }

  const college = await prisma.college.findUnique({
    where: { id },
    include: {
      adminUser: {
        select: { id: true, fullName: true, email: true, phone: true },
      },
      departments: {
        select: {
          id: true,
          name: true,
          code: true,
          _count: { select: { courses: true } },
        },
        orderBy: { name: "asc" },
      },
      courses: {
        select: {
          id: true,
          name: true,
          code: true,
          degreeType: true,
          durationYears: true,
          intakeCapacity: true,
          tuitionFee: true,
          bookingFee: true,
          isActive: true,
          seatQuotas: {
            select: {
              totalSeats: true,
              availableSeats: true,
              heldSeats: true,
              bookedSeats: true,
            },
          },
        },
        orderBy: { name: "asc" },
      },
      _count: {
        select: {
          departments: true,
          courses: true,
          applications: true,
          consultancies: true,
        },
      },
    },
  });

  if (!college) {
    throw new AppError("College not found", 404, "COLLEGE_NOT_FOUND");
  }

  // Hide courses whose seats are fully exhausted from non-admin/non-college views
  const isManager =
    actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.COLLEGE_ADMIN;
  if (!isManager) {
    return {
      ...college,
      courses: college.courses.filter((course) => {
        if (!course.isActive) return false;
        if (course.seatQuotas.length === 0) return false;
        const totalAvailable = course.seatQuotas.reduce(
          (sum, q) => sum + q.availableSeats,
          0
        );
        return totalAvailable > 0;
      }),
    };
  }

  return college;
}

export async function createCollege(
  actor: AuthenticatedUser,
  input: {
    name: string;
    code?: string;
    city: string;
    state: string;
    country: string;
    accreditation?: string;
    website?: string;
    isActive: boolean;
    admissionStartDate?: string | null;
    admissionEndDate?: string | null;
    adminUserId?: string | null;
    departments?: Array<{ name: string; code: string }>;
    courses?: Array<{
      name: string;
      code?: string;
      degreeType: string;
      durationYears: number;
      intakeCapacity: number;
      tuitionFee: number;
      bookingFee: number;
      isActive?: boolean;
    }>;
  }
) {
  const code = (
    input.code?.trim() || generateCollegeCode(input.name, input.city, Date.now() % 1000)
  ).toUpperCase();

  const existing = await prisma.college.findUnique({ where: { code } });
  if (existing) {
    throw new AppError(`College with code ${code} already exists`, 409, "CODE_EXISTS");
  }

  if (input.adminUserId) {
    const admin = await prisma.user.findFirst({
      where: { id: input.adminUserId, role: UserRole.COLLEGE_ADMIN },
    });
    if (!admin) {
      throw new AppError("Selected user is not a valid College Admin", 400, "INVALID_ADMIN");
    }
  }

  const college = await prisma.$transaction(async (tx) => {
    const created = await tx.college.create({
      data: {
        name: input.name,
        code,
        city: input.city,
        state: input.state,
        country: input.country || "India",
        accreditation: input.accreditation || null,
        website: input.website || null,
        isActive: input.isActive,
        ...(input.admissionStartDate !== undefined
          ? {
              admissionStartDate: input.admissionStartDate
                ? new Date(input.admissionStartDate)
                : null,
            }
          : {}),
        ...(input.admissionEndDate !== undefined
          ? {
              admissionEndDate: input.admissionEndDate
                ? new Date(input.admissionEndDate)
                : null,
            }
          : {}),
        adminUserId: input.adminUserId ?? null,
      },
      include: {
        adminUser: { select: { id: true, fullName: true, email: true } },
      },
    });

    if (input.isActive !== undefined && created.adminUserId) {
      await tx.user.update({
        where: { id: created.adminUserId },
        data: { isActive: input.isActive },
      });
    }

    if (input.departments && input.departments.length > 0) {
      await tx.department.createMany({
        data: input.departments.map((d) => ({
          collegeId: created.id,
          name: d.name.trim(),
          code: d.code.trim().toUpperCase(),
        })),
        skipDuplicates: true,
      });
    }

    if (input.courses && input.courses.length > 0) {
      await tx.course.createMany({
        data: input.courses.map((c, idx) => ({
          collegeId: created.id,
          name: c.name.trim(),
          code: (c.code?.trim() || generateCourseCode(c.name, idx)).toUpperCase(),
          degreeType: c.degreeType || "Undergraduate",
          durationYears: c.durationYears || 3,
          intakeCapacity: c.intakeCapacity || 60,
          tuitionFee: c.tuitionFee ?? 50000,
          bookingFee: c.bookingFee ?? 10000,
          isActive: c.isActive ?? true,
        })),
        skipDuplicates: true,
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "COLLEGE_CREATED",
        entityType: "College",
        entityId: created.id,
        metadata: {
          code: created.code,
          departmentsCount: input.departments?.length ?? 0,
          coursesCount: input.courses?.length ?? 0,
        },
      },
    });

    return created;
  }, { timeout: 20000 });

  return college;
}

export async function updateCollege(
  actor: AuthenticatedUser,
  id: string,
  input: {
    name?: string;
    code?: string;
    city?: string;
    state?: string;
    country?: string;
    accreditation?: string;
    website?: string;
    isActive?: boolean;
    admissionStartDate?: string | null;
    admissionEndDate?: string | null;
    adminUserId?: string | null;
    departments?: Array<{ id?: string; name: string; code: string }>;
    courses?: Array<{
      id?: string;
      name: string;
      code?: string;
      degreeType: string;
      durationYears: number;
      intakeCapacity: number;
      tuitionFee: number;
      bookingFee: number;
      isActive?: boolean;
    }>;
  }
) {
  const existing = await prisma.college.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("College not found", 404, "COLLEGE_NOT_FOUND");
  }

  if (input.adminUserId) {
    const admin = await prisma.user.findFirst({
      where: { id: input.adminUserId, role: UserRole.COLLEGE_ADMIN },
    });
    if (!admin) {
      throw new AppError("Selected user is not a valid College Admin", 400, "INVALID_ADMIN");
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const college = await tx.college.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.code !== undefined ? { code: input.code.toUpperCase() } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.state !== undefined ? { state: input.state } : {}),
        ...(input.country !== undefined ? { country: input.country } : {}),
        ...(input.accreditation !== undefined
          ? { accreditation: input.accreditation || null }
          : {}),
        ...(input.website !== undefined ? { website: input.website || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.admissionStartDate !== undefined
          ? {
              admissionStartDate: input.admissionStartDate
                ? new Date(input.admissionStartDate)
                : null,
            }
          : {}),
        ...(input.admissionEndDate !== undefined
          ? {
              admissionEndDate: input.admissionEndDate
                ? new Date(input.admissionEndDate)
                : null,
            }
          : {}),
        ...(input.adminUserId !== undefined
          ? { adminUserId: input.adminUserId || null }
          : {}),
      },
      include: {
        adminUser: { select: { id: true, fullName: true, email: true } },
      },
    });

    if (input.isActive !== undefined && college.adminUserId) {
      await tx.user.update({
        where: { id: college.adminUserId },
        data: { isActive: input.isActive },
      });
    }

    if (input.departments && input.departments.length > 0) {
      const existingDepts = input.departments.filter((d) => Boolean(d.id));
      const newDepts = input.departments.filter((d) => !d.id);

      for (const d of existingDepts) {
        await tx.department.update({
          where: { id: d.id! },
          data: { name: d.name.trim(), code: d.code.trim().toUpperCase() },
        });
      }
      if (newDepts.length > 0) {
        await tx.department.createMany({
          data: newDepts.map((d) => ({
            collegeId: id,
            name: d.name.trim(),
            code: d.code.trim().toUpperCase(),
          })),
          skipDuplicates: true,
        });
      }
    }

    if (input.courses && input.courses.length > 0) {
      const existingCourses = input.courses.filter((c) => Boolean(c.id));
      const newCourses = input.courses.filter((c) => !c.id);

      for (const c of existingCourses) {
        await tx.course.update({
          where: { id: c.id! },
          data: {
            name: c.name.trim(),
            ...(c.code?.trim() ? { code: c.code.trim().toUpperCase() } : {}),
            degreeType: c.degreeType || "Undergraduate",
            durationYears: c.durationYears || 3,
            intakeCapacity: c.intakeCapacity || 60,
            tuitionFee: c.tuitionFee ?? 50000,
            bookingFee: c.bookingFee ?? 10000,
            ...(c.isActive !== undefined ? { isActive: c.isActive } : {}),
          },
        });
      }
      if (newCourses.length > 0) {
        await tx.course.createMany({
          data: newCourses.map((c, idx) => ({
            collegeId: id,
            name: c.name.trim(),
            code: (
              c.code?.trim() || generateCourseCode(c.name, existingCourses.length + idx)
            ).toUpperCase(),
            degreeType: c.degreeType || "Undergraduate",
            durationYears: c.durationYears || 3,
            intakeCapacity: c.intakeCapacity || 60,
            tuitionFee: c.tuitionFee ?? 50000,
            bookingFee: c.bookingFee ?? 10000,
            isActive: c.isActive ?? true,
          })),
          skipDuplicates: true,
        });
      }
    }

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "COLLEGE_UPDATED",
        entityType: "College",
        entityId: college.id,
      },
    });

    return college;
  }, { timeout: 20000 });

  return updated;
}

function generateCourseCode(courseName: string, index: number): string {
  const words = courseName
    .replace(/[^a-zA-Z0-9\s]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return `${words || "CRS"}-${String(index + 1).padStart(3, "0")}`.slice(0, 50);
}

function inferDegreeType(courseName: string): string {
  const upper = courseName.toUpperCase();
  if (/\b(MBA|M\.?SC|M\.?COM|M\.?TECH|MCA|MA|POSTGRADUATE)\b/.test(upper)) {
    return "Postgraduate";
  }
  if (/\bDIPLOMA\b/.test(upper)) {
    return "Diploma";
  }
  return "Undergraduate";
}

function inferDurationYears(duration: string | undefined, degreeType: string): number {
  if (duration) {
    const num = Number.parseInt(duration, 10);
    if (!Number.isNaN(num) && num >= 1 && num <= 6) return num;
  }
  return degreeType === "Postgraduate" ? 2 : 3;
}

export async function importColleges(
  actor: AuthenticatedUser,
  rows: Array<{
    name: string;
    code?: string;
    city: string;
    state?: string;
    country?: string;
    accreditation?: string;
    website?: string;
    isActive?: boolean;
    courses?: Array<{
      name: string;
      department?: string;
      duration?: string;
    }>;
  }>
) {
  const normalized = rows.map((row, idx) => ({
    name: row.name.trim(),
    code: (row.code?.trim() || generateCollegeCode(row.name, row.city, idx)).toUpperCase(),
    city: row.city.trim(),
    state: row.state?.trim() || "Not Specified",
    country: row.country?.trim() || "India",
    accreditation: row.accreditation?.trim() || null,
    website: row.website?.trim() || null,
    isActive: row.isActive ?? true,
  }));

  const BATCH_SIZE = 500;
  let insertedCount = 0;

  for (let i = 0; i < normalized.length; i += BATCH_SIZE) {
    const batch = normalized.slice(i, i + BATCH_SIZE);
    const result = await prisma.college.createMany({
      data: batch,
      skipDuplicates: true,
    });
    insertedCount += result.count;
  }

  let coursesInserted = 0;
  const rowsWithCourses = rows.filter((r) => r.courses && r.courses.length > 0);
  if (rowsWithCourses.length > 0) {
    const codes = normalized.map((n) => n.code);
    const dbColleges = await prisma.college.findMany({
      where: { code: { in: codes } },
      select: { id: true, code: true },
    });
    const collegeIdByCode = new Map(dbColleges.map((c) => [c.code, c.id]));

    const courseBatch: Prisma.CourseCreateManyInput[] = [];
    rows.forEach((row, idx) => {
      const code = normalized[idx]?.code;
      const collegeId = code ? collegeIdByCode.get(code) : undefined;
      if (!collegeId || !row.courses) return;

      row.courses.forEach((c, cIdx) => {
        const degreeType = inferDegreeType(c.name);
        courseBatch.push({
          collegeId,
          name: c.name.trim().slice(0, 200),
          code: generateCourseCode(c.name, cIdx),
          degreeType,
          durationYears: inferDurationYears(c.duration, degreeType),
          intakeCapacity: 60,
          tuitionFee: 50000,
          bookingFee: 10000,
          isActive: true,
        });
      });
    });

    for (let i = 0; i < courseBatch.length; i += BATCH_SIZE) {
      const res = await prisma.course.createMany({
        data: courseBatch.slice(i, i + BATCH_SIZE),
        skipDuplicates: true,
      });
      coursesInserted += res.count;
    }
  }

  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: "COLLEGES_BULK_IMPORTED",
      entityType: "College",
      metadata: {
        totalSubmitted: normalized.length,
        insertedCount,
        skippedCount: normalized.length - insertedCount,
        coursesInserted,
      },
    },
  });

  return {
    totalSubmitted: normalized.length,
    insertedCount,
    skippedCount: normalized.length - insertedCount,
    coursesInserted,
  };
}

export async function deleteCollege(actor: AuthenticatedUser, id: string) {
  const existing = await prisma.college.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("College not found", 404, "COLLEGE_NOT_FOUND");
  }

  const appCount = await prisma.admissionApplication.count({
    where: { collegeId: id },
  });
  if (appCount > 0) {
    throw new AppError(
      "Cannot delete college because it has existing admission applications",
      409,
      "COLLEGE_IN_USE"
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.college.delete({ where: { id } });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "COLLEGE_DELETED",
        entityType: "College",
        entityId: id,
        metadata: { name: existing.name, code: existing.code },
      },
    });
  });

  return { deleted: true, id };
}

export async function deleteAllColleges(actor: AuthenticatedUser) {
  const result = await prisma.college.deleteMany({
    where: {
      applications: { none: {} },
    },
  });

  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: "COLLEGES_BULK_DELETED",
      entityType: "College",
      metadata: { deletedCount: result.count },
    },
  });

  return { deletedCount: result.count };
}

export async function getMyCollege(actor: AuthenticatedUser) {
  const collegeId = actor.collegeIds[0];
  if (!collegeId) {
    throw new AppError("No college linked to this account", 404, "COLLEGE_NOT_FOUND");
  }
  return getCollegeById(actor, collegeId);
}

export async function updateMyCollege(
  actor: AuthenticatedUser,
  input: {
    name?: string;
    city?: string;
    state?: string;
    country?: string;
    accreditation?: string | null;
    website?: string | null;
    admissionStartDate?: string | null;
    admissionEndDate?: string | null;
  }
) {
  const collegeId = actor.collegeIds[0];
  if (!collegeId) {
    throw new AppError("No college linked to this account", 404, "COLLEGE_NOT_FOUND");
  }

  const updated = await prisma.college.update({
    where: { id: collegeId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.state !== undefined ? { state: input.state } : {}),
      ...(input.country !== undefined ? { country: input.country } : {}),
      ...(input.accreditation !== undefined
        ? { accreditation: input.accreditation || null }
        : {}),
      ...(input.website !== undefined ? { website: input.website || null } : {}),
      ...(input.admissionStartDate !== undefined
        ? {
            admissionStartDate: input.admissionStartDate
              ? new Date(input.admissionStartDate)
              : null,
          }
        : {}),
      ...(input.admissionEndDate !== undefined
        ? {
            admissionEndDate: input.admissionEndDate
              ? new Date(input.admissionEndDate)
              : null,
          }
        : {}),
    },
  });

  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: "COLLEGE_SELF_UPDATED",
      entityType: "College",
      entityId: collegeId,
    },
  });

  return updated;
}

export async function getMyBlockedSeats(actor: AuthenticatedUser) {
  if (actor.collegeIds.length === 0) {
    return [];
  }

  const holds = await prisma.seatHold.findMany({
    where: {
      seatQuota: {
        course: {
          collegeId: { in: actor.collegeIds },
        },
      },
    },
    include: {
      student: {
        include: {
          user: {
            select: { id: true, fullName: true, email: true, phone: true },
          },
        },
      },
      consultancy: {
        select: { id: true, name: true, code: true },
      },
      seatQuota: {
        select: {
          id: true,
          academicYear: true,
          quotaType: true,
          totalSeats: true,
          availableSeats: true,
          course: {
            select: { id: true, name: true, code: true, tuitionFee: true },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return holds.map((h) => ({
    id: h.id,
    status: h.status,
    expiresAt: h.expiresAt,
    createdAt: h.createdAt,
    student: {
      id: h.student.id,
      fullName: h.student.user.fullName,
      email: h.student.user.email,
      phone: h.student.user.phone,
    },
    consultancy: h.consultancy,
    course: {
      id: h.seatQuota.course.id,
      name: h.seatQuota.course.name,
      code: h.seatQuota.course.code,
      tuitionFee: h.seatQuota.course.tuitionFee,
    },
    quota: {
      id: h.seatQuota.id,
      academicYear: h.seatQuota.academicYear,
      quotaType: h.seatQuota.quotaType,
      totalSeats: h.seatQuota.totalSeats,
      availableSeats: h.seatQuota.availableSeats,
    },
  }));
}

export async function approveCollege(
  actor: AuthenticatedUser,
  collegeId: string,
  input: { approved: boolean; reason?: string }
) {
  const existing = await prisma.college.findUnique({ where: { id: collegeId } });
  if (!existing) {
    throw new AppError("College not found", 404, "COLLEGE_NOT_FOUND");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const college = await tx.college.update({
      where: { id: collegeId },
      data: { isActive: input.approved },
    });

    if (college.adminUserId) {
      await tx.user.update({
        where: { id: college.adminUserId },
        data: {
          isActive: input.approved,
          ...(input.approved ? { emailVerified: true } : {}),
        },
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: input.approved ? "COLLEGE_APPROVED" : "COLLEGE_REJECTED",
        entityType: "College",
        entityId: collegeId,
        metadata: input.reason ? { reason: input.reason } : undefined,
      },
    });

    return college;
  });

  if (!input.approved && updated.adminUserId) {
    await revokeAllUserRefreshTokens(updated.adminUserId);
  }

  return updated;
}

export async function searchCollegeCatalog(query: {
  search?: string;
  limit: number;
}) {
  const where: Prisma.CollegeCatalogWhereInput = query.search
    ? {
        OR: [
          { name: { contains: query.search } },
          { code: { contains: query.search } },
          { city: { contains: query.search } },
          { state: { contains: query.search } },
        ],
      }
    : {};

  return prisma.collegeCatalog.findMany({
    where,
    take: query.limit,
    orderBy: { name: "asc" },
  });
}

