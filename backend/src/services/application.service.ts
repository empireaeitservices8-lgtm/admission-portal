import { ApplicationStatus, Prisma, UserRole } from "@prisma/client";
import { prisma } from "../config/database";
import type { AuthenticatedUser } from "../types/auth.types";
import { AppError } from "../utils/appError";

function buildApplicationScopeWhere(
  actor: AuthenticatedUser
): Prisma.AdmissionApplicationWhereInput {
  if (actor.role === UserRole.SUPER_ADMIN) {
    return {};
  }
  if (actor.role === UserRole.COLLEGE_ADMIN) {
    return { collegeId: { in: actor.collegeIds } };
  }
  if (actor.role === UserRole.CONSULTANCY_ADMIN) {
    if (!actor.consultancyId) {
      throw new AppError("No consultancy associated with this account", 403, "FORBIDDEN");
    }
    return { consultancyId: actor.consultancyId };
  }
  if (actor.role === UserRole.CONSULTANCY_STAFF) {
    if (!actor.consultancyId) {
      throw new AppError("No consultancy associated with this account", 403, "FORBIDDEN");
    }
    return {
      consultancyId: actor.consultancyId,
      assignedStaff: { userId: actor.id },
    };
  }
  if (actor.role === UserRole.STUDENT && actor.studentId) {
    return { studentId: actor.studentId };
  }
  throw new AppError("Insufficient permissions to view applications", 403, "FORBIDDEN");
}

export async function listApplications(
  actor: AuthenticatedUser,
  query: {
    search?: string;
    status?: ApplicationStatus;
    source?: "DIRECT" | "CONSULTANCY";
    page: number;
    limit: number;
  }
) {
  const scopeWhere = buildApplicationScopeWhere(actor);

  const sourceFilter: Prisma.AdmissionApplicationWhereInput =
    query.source === "DIRECT"
      ? { consultancyId: null }
      : query.source === "CONSULTANCY"
        ? { consultancyId: { not: null } }
        : {};

  const where: Prisma.AdmissionApplicationWhereInput = {
    ...scopeWhere,
    ...sourceFilter,
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { applicationNumber: { contains: query.search } },
            { student: { user: { fullName: { contains: query.search } } } },
            { student: { user: { email: { contains: query.search } } } },
            { college: { name: { contains: query.search } } },
            { course: { name: { contains: query.search } } },
          ],
        }
      : {}),
  };

  const [
    rows,
    total,
    totalAll,
    underReviewCount,
    approvedCount,
    distinctStudents,
  ] = await Promise.all([
    prisma.admissionApplication.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: [{ createdAt: "desc" }],
      include: {
        student: {
          include: {
            user: { select: { id: true, fullName: true, email: true, phone: true } },
          },
        },
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true } },
        consultancy: { select: { id: true, name: true, code: true } },
        booking: { select: { id: true, bookingCode: true, status: true } },
        assignedStaff: {
          include: {
            user: { select: { id: true, fullName: true, email: true } },
          },
        },
        followUpNotes: {
          orderBy: [{ createdAt: "desc" }],
          take: 20,
          include: {
            staff: {
              include: {
                user: { select: { fullName: true } },
              },
            },
          },
        },
      },
    }),
    prisma.admissionApplication.count({ where }),
    prisma.admissionApplication.count({ where: scopeWhere }),
    prisma.admissionApplication.count({
      where: {
        ...scopeWhere,
        status: { in: [ApplicationStatus.SUBMITTED, ApplicationStatus.UNDER_REVIEW] },
      },
    }),
    prisma.admissionApplication.count({
      where: {
        ...scopeWhere,
        status: { in: [ApplicationStatus.APPROVED, ApplicationStatus.ENROLLED] },
      },
    }),
    prisma.admissionApplication.findMany({
      where: scopeWhere,
      distinct: ["studentId"],
      select: { studentId: true },
    }),
  ]);

  return {
    summary: {
      totalApplications: totalAll,
      underReviewCount,
      approvedCount,
      distinctStudentsCount: distinctStudents.length,
    },
    items: rows.map((app) => ({
      id: app.id,
      applicationNumber: app.applicationNumber,
      studentId: app.studentId,
      studentName: app.student.user.fullName,
      studentEmail: app.student.user.email,
      studentPhone: app.student.user.phone,
      collegeId: app.collegeId,
      collegeName: app.college.name,
      courseId: app.courseId,
      courseName: app.course.name,
      consultancyId: app.consultancyId,
      consultancyName: app.consultancy?.name ?? null,
      assignedStaffId: app.assignedStaffId,
      assignedStaffUserId: app.assignedStaff?.user.id ?? null,
      assignedStaffName: app.assignedStaff?.user.fullName ?? null,
      bookingId: app.bookingId,
      bookingCode: app.booking.bookingCode,
      bookingStatus: app.booking.status,
      status: app.status,
      remarks: app.remarks,
      submittedAt: (app.submittedAt ?? app.createdAt).toISOString(),
      lastFollowUpAt: app.lastFollowUpAt?.toISOString() ?? null,
      createdAt: app.createdAt.toISOString(),
      notes: app.followUpNotes.map((n) => ({
        id: n.id,
        note: n.note,
        authorName: n.staff?.user.fullName ?? "Staff",
        createdAt: n.createdAt.toISOString(),
      })),
    })),
    total,
  };
}

export async function decideApplication(
  actor: AuthenticatedUser,
  applicationId: string,
  input: { status: ApplicationStatus; remarks?: string }
) {
  const existing = await prisma.admissionApplication.findUnique({
    where: { id: applicationId },
    select: { id: true, collegeId: true, applicationNumber: true },
  });

  if (!existing) {
    throw new AppError("Application not found", 404, "APPLICATION_NOT_FOUND");
  }

  if (
    actor.role === UserRole.COLLEGE_ADMIN &&
    !actor.collegeIds.includes(existing.collegeId)
  ) {
    throw new AppError(
      "You can only review applications for your assigned college",
      403,
      "FORBIDDEN"
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const app = await tx.admissionApplication.update({
      where: { id: applicationId },
      data: {
        status: input.status,
        ...(input.remarks !== undefined ? { remarks: input.remarks } : {}),
        reviewedBy: actor.id,
        reviewedAt: new Date(),
      },
      select: { id: true, applicationNumber: true, status: true, remarks: true },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: `APPLICATION_${input.status}`,
        entityType: "AdmissionApplication",
        entityId: applicationId,
        metadata: {
          applicationNumber: existing.applicationNumber,
          status: input.status,
        },
      },
    });

    return app;
  });

  return updated;
}

export async function assignCounselor(
  actor: AuthenticatedUser,
  applicationId: string,
  staffUserId: string
) {
  if (!actor.consultancyId) {
    throw new AppError("No active consultancy associated with this account", 403, "FORBIDDEN");
  }

  const [application, staffMember] = await Promise.all([
    prisma.admissionApplication.findFirst({
      where: { id: applicationId, consultancyId: actor.consultancyId },
      select: { id: true, applicationNumber: true },
    }),
    prisma.consultancyStaff.findFirst({
      where: {
        consultancyId: actor.consultancyId,
        userId: staffUserId,
        isActive: true,
        user: { role: UserRole.CONSULTANCY_STAFF, isActive: true },
      },
      include: {
        user: { select: { id: true, fullName: true } },
      },
    }),
  ]);

  if (!application) {
    throw new AppError("Application not found in your consultancy", 404, "APPLICATION_NOT_FOUND");
  }

  if (!staffMember) {
    throw new AppError(
      "Selected counselor is not an active staff member in your consultancy",
      400,
      "INVALID_COUNSELOR"
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const app = await tx.admissionApplication.update({
      where: { id: application.id },
      data: { assignedStaffId: staffMember.id },
      select: { id: true, assignedStaffId: true },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "STUDENT_COUNSELOR_ASSIGNED",
        entityType: "AdmissionApplication",
        entityId: application.id,
        metadata: {
          consultancyId: actor.consultancyId,
          assignedStaffId: staffMember.id,
          assignedStaffUserId: staffMember.user.id,
        },
      },
    });

    return {
      id: app.id,
      assignedStaffId: app.assignedStaffId,
      assignedStaffUserId: staffMember.user.id,
      assignedStaffName: staffMember.user.fullName,
    };
  });

  return updated;
}

export async function addFollowUpNote(
  actor: AuthenticatedUser,
  applicationId: string,
  note: string
) {
  if (!actor.consultancyId) {
    throw new AppError("No active consultancy associated with this account", 403, "FORBIDDEN");
  }

  const [application, staffRecord] = await Promise.all([
    prisma.admissionApplication.findFirst({
      where: {
        id: applicationId,
        consultancyId: actor.consultancyId,
        ...(actor.role === UserRole.CONSULTANCY_STAFF
          ? { assignedStaff: { userId: actor.id } }
          : {}),
      },
      select: { id: true },
    }),
    prisma.consultancyStaff.findFirst({
      where: { consultancyId: actor.consultancyId, userId: actor.id, isActive: true },
      select: { id: true },
    }),
  ]);

  if (!application) {
    throw new AppError("Assigned application not found", 404, "APPLICATION_NOT_FOUND");
  }

  const now = new Date();

  const created = await prisma.$transaction(async (tx) => {
    const entry = await tx.followUpNote.create({
      data: {
        applicationId: application.id,
        staffId: staffRecord?.id ?? null,
        note,
      },
      include: {
        staff: {
          include: { user: { select: { fullName: true } } },
        },
      },
    });

    await tx.admissionApplication.update({
      where: { id: application.id },
      data: { lastFollowUpAt: now },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "FOLLOW_UP_NOTE_ADDED",
        entityType: "AdmissionApplication",
        entityId: application.id,
      },
    });

    return entry;
  });

  return {
    id: created.id,
    note: created.note,
    authorName: created.staff?.user.fullName ?? actor.fullName,
    createdAt: created.createdAt.toISOString(),
  };
}
