import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "../config/database";
import { revokeAllUserRefreshTokens } from "./token.service";
import type { AuthenticatedUser } from "../types/auth.types";
import { AppError } from "../utils/appError";
import {
  buildTextSearchTokens,
  formatCourseDisplayName,
  formatDisplayName,
  formatStateDisplayName,
  matchesNormalizedText,
  normalizeCollegeName,
  normalizeCourseName,
  normalizeDegreeType,
  normalizeDepartmentName,
  normalizeDistrictName,
  normalizeStateName,
  normalizeText,
} from "../utils/normalization.util";

function buildCollegeIdentityKey(name: string, city: string, state: string): string {
  return `${normalizeCollegeName(name)}::${normalizeDistrictName(city)}::${normalizeStateName(state)}`;
}

async function assertUniqueCollegeLocationName(
  name: string,
  city: string,
  state: string,
  excludeCollegeId?: string
): Promise<void> {
  const targetKey = buildCollegeIdentityKey(name, city, state);
  const stateKey = normalizeStateName(state);
  const candidates = await prisma.college.findMany({
    where: {
      ...(excludeCollegeId ? { NOT: { id: excludeCollegeId } } : {}),
      ...(stateKey ? { state: { contains: stateKey } } : {}),
    },
    select: { id: true, name: true, city: true, state: true },
  });

  if (candidates.some((c) => buildCollegeIdentityKey(c.name, c.city, c.state) === targetKey)) {
    throw new AppError(
      `An equivalent college already exists in ${formatDisplayName(city)}, ${formatStateDisplayName(state)}`,
      409,
      "COLLEGE_ALREADY_EXISTS"
    );
  }
}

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

  const searchTokens = buildTextSearchTokens(query.search);
  const where: Prisma.CollegeWhereInput = {
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(requireOpenWindow
      ? {
          isActive: true,
          admissionStartDate: { lte: now },
          admissionEndDate: { gte: now },
        }
      : {}),
    ...(searchTokens.length > 0
      ? {
          OR: searchTokens.flatMap((token) => [
            { name: { contains: token } },
            { code: { contains: token } },
            { city: { contains: token } },
            { district: { contains: token } },
            { state: { contains: token } },
            { affiliatedUniversity: { contains: token } },
          ]),
        }
      : {}),
  };

  if (actor.role === UserRole.COLLEGE_ADMIN) {
    where.id = { in: actor.collegeIds };
  }

  if (query.search && normalizeText(query.search).length > 0) {
    const candidates = await prisma.college.findMany({
      where,
      include: {
        adminUser: {
          select: { id: true, fullName: true, email: true },
        },
        _count: {
          select: { courses: true, applications: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const filtered = candidates.filter((c) =>
      matchesNormalizedText(
        [c.name, c.code, c.city, c.district, c.state, c.affiliatedUniversity],
        query.search
      )
    );
    const total = filtered.length;
    const offset = (query.page - 1) * query.limit;
    return {
      items: filtered.slice(offset, offset + query.limit),
      total,
    };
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

  const cleanName = normalizeText(input.name);
  const cleanCity = formatDisplayName(input.city);
  const cleanState = formatStateDisplayName(input.state);
  const cleanCountry = formatDisplayName(input.country || "India") || "India";

  await assertUniqueCollegeLocationName(cleanName, cleanCity, cleanState);

  if (input.departments && input.departments.length > 0) {
    const deptKeys = new Set<string>();
    for (const d of input.departments) {
      const dk = normalizeDepartmentName(d.name);
      if (dk && deptKeys.has(dk)) {
        throw new AppError(
          `Duplicate department "${normalizeText(d.name)}" in request`,
          409,
          "DEPARTMENT_EXISTS"
        );
      }
      if (dk) deptKeys.add(dk);
    }
  }

  if (input.courses && input.courses.length > 0) {
    const courseKeys = new Set<string>();
    for (const c of input.courses) {
      const ck = `${normalizeCourseName(c.name)}::${normalizeDegreeType(c.degreeType || "Undergraduate")}`;
      if (courseKeys.has(ck)) {
        throw new AppError(
          `Duplicate course "${formatCourseDisplayName(c.name)}" in request`,
          409,
          "COURSE_EXISTS"
        );
      }
      courseKeys.add(ck);
    }
  }

  const college = await prisma.$transaction(async (tx) => {
    const created = await tx.college.create({
      data: {
        name: cleanName,
        code,
        city: cleanCity,
        state: cleanState,
        country: cleanCountry,
        accreditation: normalizeText(input.accreditation) || null,
        website: normalizeText(input.website) || null,
        isActive: input.isActive,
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
          name: normalizeText(d.name),
          code: d.code.trim().toUpperCase(),
        })),
        skipDuplicates: true,
      });
    }

    if (input.courses && input.courses.length > 0) {
      await tx.course.createMany({
        data: input.courses.map((c, idx) => ({
          collegeId: created.id,
          name: formatCourseDisplayName(c.name),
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

  const nextName = input.name !== undefined ? normalizeText(input.name) : existing.name;
  const nextCity = input.city !== undefined ? formatDisplayName(input.city) : existing.city;
  const nextState = input.state !== undefined ? formatStateDisplayName(input.state) : existing.state;
  if (input.name !== undefined || input.city !== undefined || input.state !== undefined) {
    await assertUniqueCollegeLocationName(nextName, nextCity, nextState, id);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const college = await tx.college.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: nextName } : {}),
        ...(input.code !== undefined ? { code: input.code.toUpperCase() } : {}),
        ...(input.city !== undefined ? { city: nextCity } : {}),
        ...(input.state !== undefined ? { state: nextState } : {}),
        ...(input.country !== undefined
          ? { country: formatDisplayName(input.country) || input.country }
          : {}),
        ...(input.accreditation !== undefined
          ? { accreditation: normalizeText(input.accreditation) || null }
          : {}),
        ...(input.website !== undefined ? { website: normalizeText(input.website) || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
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
            name: formatCourseDisplayName(c.name),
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
        const dbExistingCourses = await tx.course.findMany({
          where: { collegeId: id },
          select: { name: true, degreeType: true },
        });
        const existingCourseKeys = new Set(
          dbExistingCourses.map(
            (ec) => `${normalizeCourseName(ec.name)}::${normalizeDegreeType(ec.degreeType)}`
          )
        );
        const dedupedNewCourses = newCourses.filter((c) => {
          const ck = `${normalizeCourseName(c.name)}::${normalizeDegreeType(c.degreeType || "Undergraduate")}`;
          if (existingCourseKeys.has(ck)) {
            throw new AppError(
              `An equivalent course (${formatCourseDisplayName(c.name)}) already exists for this college`,
              409,
              "COURSE_EXISTS"
            );
          }
          existingCourseKeys.add(ck);
          return true;
        });

        await tx.course.createMany({
          data: dedupedNewCourses.map((c, idx) => ({
            collegeId: id,
            name: formatCourseDisplayName(c.name),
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
  const existingColleges = await prisma.college.findMany({
    select: { name: true, city: true, state: true },
  });
  const seenIdentityKeys = new Set(
    existingColleges.map((c) => buildCollegeIdentityKey(c.name, c.city, c.state))
  );

  const normalized = rows
    .map((row, idx) => {
      const name = normalizeText(row.name);
      const city = formatDisplayName(row.city);
      const state = row.state?.trim() ? formatStateDisplayName(row.state) : "Not Specified";
      return {
        rowIndex: idx,
        identityKey: buildCollegeIdentityKey(name, city, state),
        name,
        code: (row.code?.trim() || generateCollegeCode(row.name, row.city, idx)).toUpperCase(),
        city,
        state,
        country: formatDisplayName(row.country || "India") || "India",
        accreditation: normalizeText(row.accreditation) || null,
        website: normalizeText(row.website) || null,
        isActive: row.isActive ?? true,
      };
    })
    .filter((item) => {
      if (seenIdentityKeys.has(item.identityKey)) {
        return false;
      }
      seenIdentityKeys.add(item.identityKey);
      return true;
    });

  const BATCH_SIZE = 500;
  let insertedCount = 0;

  for (let i = 0; i < normalized.length; i += BATCH_SIZE) {
    const batch = normalized.slice(i, i + BATCH_SIZE).map(({ rowIndex: _ri, identityKey: _ik, ...dbFields }) => dbFields);
    const result = await prisma.college.createMany({
      data: batch,
      skipDuplicates: true,
    });
    insertedCount += result.count;
  }

  let coursesInserted = 0;
  const rowsWithCourses = normalized.filter(
    (item) => rows[item.rowIndex]?.courses && rows[item.rowIndex]!.courses!.length > 0
  );
  if (rowsWithCourses.length > 0) {
    const codes = normalized.map((n) => n.code);
    const dbColleges = await prisma.college.findMany({
      where: { code: { in: codes } },
      select: { id: true, code: true },
    });
    const collegeIdByCode = new Map(dbColleges.map((c) => [c.code, c.id]));

    const courseBatch: Prisma.CourseCreateManyInput[] = [];
    rowsWithCourses.forEach((item) => {
      const row = rows[item.rowIndex];
      const collegeId = collegeIdByCode.get(item.code);
      if (!collegeId || !row?.courses) return;

      const perCollegeCourseKeys = new Set<string>();
      row.courses.forEach((c, cIdx) => {
        const degreeType = inferDegreeType(c.name);
        const displayCourseName = (formatCourseDisplayName(c.name) || normalizeText(c.name)).slice(0, 200);
        const dedupeKey = `${normalizeCourseName(displayCourseName)}::${normalizeDegreeType(degreeType)}`;
        if (perCollegeCourseKeys.has(dedupeKey)) {
          return;
        }
        perCollegeCourseKeys.add(dedupeKey);
        courseBatch.push({
          collegeId,
          name: displayCourseName,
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
    totalSubmitted: rows.length,
    insertedCount,
    skippedCount: rows.length - insertedCount,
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

  if (input.name !== undefined || input.city !== undefined || input.state !== undefined) {
    const current = await prisma.college.findUniqueOrThrow({ where: { id: collegeId } });
    const nextName = input.name !== undefined ? normalizeText(input.name) : current.name;
    const nextCity = input.city !== undefined ? formatDisplayName(input.city) : current.city;
    const nextState = input.state !== undefined ? formatStateDisplayName(input.state) : current.state;
    await assertUniqueCollegeLocationName(nextName, nextCity, nextState, collegeId);
  }

  const updated = await prisma.college.update({
    where: { id: collegeId },
    data: {
      ...(input.name !== undefined ? { name: normalizeText(input.name) } : {}),
      ...(input.city !== undefined ? { city: formatDisplayName(input.city) } : {}),
      ...(input.state !== undefined ? { state: formatStateDisplayName(input.state) } : {}),
      ...(input.country !== undefined
        ? { country: formatDisplayName(input.country) || input.country }
        : {}),
      ...(input.accreditation !== undefined
        ? { accreditation: normalizeText(input.accreditation) || null }
        : {}),
      ...(input.website !== undefined ? { website: normalizeText(input.website) || null } : {}),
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
  const tokens = buildTextSearchTokens(query.search);
  const where: Prisma.CollegeCatalogWhereInput =
    tokens.length > 0
      ? {
          OR: tokens.flatMap((token) => [
            { name: { contains: token } },
            { code: { contains: token } },
            { city: { contains: token } },
            { state: { contains: token } },
          ]),
        }
      : {};

  if (!query.search) {
    return prisma.collegeCatalog.findMany({
      where,
      take: query.limit,
      orderBy: { name: "asc" },
    });
  }

  const candidates = await prisma.collegeCatalog.findMany({
    where,
    orderBy: { name: "asc" },
  });

  return candidates
    .filter((item) =>
      matchesNormalizedText([item.name, item.code, item.city, item.state], query.search)
    )
    .slice(0, query.limit);
}

