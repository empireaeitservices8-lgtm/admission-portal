import { Prisma, QuotaType } from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../utils/appError.js";

export async function countSavedColleges(studentId: string): Promise<number> {
  return prisma.savedCollege.count({
    where: { studentId },
  });
}

export async function isCollegeSaved(studentId: string, collegeId: string): Promise<boolean> {
  const existing = await prisma.savedCollege.findUnique({
    where: {
      studentId_collegeId: {
        studentId,
        collegeId,
      },
    },
    select: { id: true },
  });

  return Boolean(existing);
}

export async function getSavedCollegeIdsSet(
  studentId: string,
  collegeIds: string[]
): Promise<Set<string>> {
  if (collegeIds.length === 0) {
    return new Set();
  }

  const rows = await prisma.savedCollege.findMany({
    where: {
      studentId,
      collegeId: { in: collegeIds },
    },
    select: { collegeId: true },
  });

  return new Set(rows.map((r) => r.collegeId));
}

export async function listSavedColleges(
  studentId: string,
  pagination: { page: number; limit: number }
) {
  const where: Prisma.SavedCollegeWhereInput = {
    studentId,
    college: { isActive: true },
  };

  const [total, savedEntries] = await Promise.all([
    prisma.savedCollege.count({ where }),
    prisma.savedCollege.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (pagination.page - 1) * pagination.limit,
      take: pagination.limit,
      include: {
        college: {
          include: {
            courses: {
              where: { isActive: true },
              include: {
                seatQuotas: {
                  where: { quotaType: { not: QuotaType.CONSULTANCY } },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  const now = new Date();
  const totalPages = Math.max(1, Math.ceil(total / pagination.limit));

  const items = savedEntries.map((entry) => {
    const college = entry.college;
    const admissionOpen =
      college.isActive &&
      Boolean(
        college.admissionStartDate &&
          college.admissionEndDate &&
          college.admissionStartDate <= now &&
          college.admissionEndDate >= now
      );

    const availableSeats = college.courses.reduce(
      (sum, course) =>
        sum + course.seatQuotas.reduce((qSum, q) => qSum + q.availableSeats, 0),
      0
    );

    return {
      collegeId: college.id,
      collegeName: college.name,
      collegeCode: college.code,
      managementType: college.managementType,
      locationMapUrl: college.locationMapUrl,
      location: {
        state: college.state,
        district: college.district,
        city: college.city,
        country: college.country,
      },
      admissionOpen,
      availableSeats,
      courseCount: college.courses.length,
      canBook: admissionOpen && availableSeats > 0,
      savedAt: entry.createdAt.toISOString(),
    };
  });

  return {
    items,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages,
      hasNextPage: pagination.page < totalPages,
    },
  };
}

export async function saveCollegeForStudent(studentId: string, collegeId: string) {
  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    select: {
      id: true,
      name: true,
      isActive: true,
    },
  });

  if (!college || !college.isActive) {
    throw new AppError("College not found or inactive", 404, "COLLEGE_NOT_FOUND");
  }

  const existing = await prisma.savedCollege.findUnique({
    where: {
      studentId_collegeId: {
        studentId,
        collegeId,
      },
    },
    select: {
      id: true,
      createdAt: true,
    },
  });

  if (existing) {
    return {
      collegeId: college.id,
      collegeName: college.name,
      saved: true,
      alreadySaved: true,
      savedAt: existing.createdAt.toISOString(),
    };
  }

  try {
    const created = await prisma.savedCollege.create({
      data: {
        studentId,
        collegeId,
      },
    });

    return {
      collegeId: college.id,
      collegeName: college.name,
      saved: true,
      alreadySaved: false,
      savedAt: created.createdAt.toISOString(),
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const concurrentRow = await prisma.savedCollege.findUnique({
        where: {
          studentId_collegeId: { studentId, collegeId },
        },
      });
      return {
        collegeId: college.id,
        collegeName: college.name,
        saved: true,
        alreadySaved: true,
        savedAt: (concurrentRow?.createdAt ?? new Date()).toISOString(),
      };
    }
    throw error;
  }
}

export async function unsaveCollegeForStudent(studentId: string, collegeId: string) {
  const result = await prisma.savedCollege.deleteMany({
    where: {
      studentId,
      collegeId,
    },
  });

  if (result.count === 0) {
    throw new AppError("Saved college record not found", 404, "SAVED_COLLEGE_NOT_FOUND");
  }

  return {
    collegeId,
    saved: false,
  };
}
