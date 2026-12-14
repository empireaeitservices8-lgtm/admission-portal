import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "../config/database";
import { AppError } from "../utils/appError";
import type { AuthenticatedUser } from "../types/auth.types";
import { hashPassword } from "./password.service";
import { revokeAllUserRefreshTokens } from "./token.service";

const userSelect = {
  id: true,
  email: true,
  phone: true,
  fullName: true,
  role: true,
  isActive: true,
  emailVerified: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  managedColleges: {
    select: { id: true, name: true, code: true, isActive: true },
  },
  consultancyStaff: {
    select: {
      id: true,
      designation: true,
      isActive: true,
      consultancy: {
        select: { id: true, name: true, code: true, isActive: true },
      },
    },
  },
} satisfies Prisma.UserSelect;

export async function listUsers(
  actor: AuthenticatedUser,
  query: {
    role?: UserRole;
    isActive?: boolean;
    search?: string;
    page: number;
    limit: number;
  }
) {
  const where: Prisma.UserWhereInput = {
    ...(query.role ? { role: query.role } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.search
      ? {
          OR: [
            { fullName: { contains: query.search } },
            { email: { contains: query.search } },
            { phone: { contains: query.search } },
          ],
        }
      : {}),
  };

  if (actor.role === UserRole.CONSULTANCY_ADMIN) {
    if (!actor.consultancyId) {
      throw new AppError("No consultancy associated with this account", 403, "FORBIDDEN");
    }
    where.consultancyStaff = {
      some: { consultancyId: actor.consultancyId },
    };
  } else if (actor.role === UserRole.COLLEGE_ADMIN) {
    where.managedColleges = {
      some: { id: { in: actor.collegeIds } },
    };
  } else if (actor.role !== UserRole.SUPER_ADMIN) {
    throw new AppError("Insufficient permissions to list users", 403, "FORBIDDEN");
  }

  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: userSelect,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.user.count({ where }),
  ]);

  return { items, total };
}

export async function getUserById(actor: AuthenticatedUser, targetUserId: string) {
  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: userSelect,
  });

  if (!user) {
    throw new AppError("User not found", 404, "USER_NOT_FOUND");
  }

  if (actor.role === UserRole.SUPER_ADMIN || actor.id === targetUserId) {
    return user;
  }

  if (actor.role === UserRole.CONSULTANCY_ADMIN) {
    const belongsToConsultancy = user.consultancyStaff.some(
      (s) => s.consultancy.id === actor.consultancyId
    );
    if (!belongsToConsultancy) {
      throw new AppError("User is outside your consultancy scope", 403, "FORBIDDEN");
    }
    return user;
  }

  throw new AppError("Insufficient permissions to view this user", 403, "FORBIDDEN");
}

export async function createCollegeAdmin(
  actor: AuthenticatedUser,
  input: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    collegeId?: string;
  }
) {
  if (actor.role !== UserRole.SUPER_ADMIN) {
    throw new AppError("Only Super Admin can create College Admins", 403, "FORBIDDEN");
  }

  const existing = await prisma.user.findFirst({
    where: {
      OR: [{ email: input.email }, ...(input.phone ? [{ phone: input.phone }] : [])],
    },
  });
  if (existing) {
    throw new AppError("Email or phone is already registered", 409, "USER_EXISTS");
  }

  if (input.collegeId) {
    const college = await prisma.college.findUnique({ where: { id: input.collegeId } });
    if (!college) {
      throw new AppError("College not found", 404, "COLLEGE_NOT_FOUND");
    }
  }

  const passwordHash = await hashPassword(input.password);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: input.email,
        phone: input.phone ?? null,
        passwordHash,
        fullName: input.fullName,
        role: UserRole.COLLEGE_ADMIN,
        isActive: true,
        emailVerified: true,
      },
    });

    if (input.collegeId) {
      await tx.college.update({
        where: { id: input.collegeId },
        data: { adminUserId: user.id },
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "COLLEGE_ADMIN_CREATED",
        entityType: "User",
        entityId: user.id,
        metadata: input.collegeId ? { collegeId: input.collegeId } : undefined,
      },
    });

    return tx.user.findUniqueOrThrow({
      where: { id: user.id },
      select: userSelect,
    });
  });

  return created;
}

export async function createConsultancyStaff(
  actor: AuthenticatedUser,
  input: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    designation: string;
  }
) {
  if (actor.role !== UserRole.CONSULTANCY_ADMIN || !actor.consultancyId) {
    throw new AppError(
      "Only an active Consultancy Admin can invite staff",
      403,
      "FORBIDDEN"
    );
  }

  const existing = await prisma.user.findFirst({
    where: {
      OR: [{ email: input.email }, ...(input.phone ? [{ phone: input.phone }] : [])],
    },
  });
  if (existing) {
    throw new AppError("Email or phone is already registered", 409, "USER_EXISTS");
  }

  const passwordHash = await hashPassword(input.password);
  const consultancyId = actor.consultancyId;

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: input.email,
        phone: input.phone ?? null,
        passwordHash,
        fullName: input.fullName,
        role: UserRole.CONSULTANCY_STAFF,
        isActive: true,
        emailVerified: true,
      },
    });

    await tx.consultancyStaff.create({
      data: {
        consultancyId,
        userId: user.id,
        designation: input.designation,
        isActive: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "CONSULTANCY_STAFF_CREATED",
        entityType: "User",
        entityId: user.id,
        metadata: { consultancyId, designation: input.designation },
      },
    });

    return tx.user.findUniqueOrThrow({
      where: { id: user.id },
      select: userSelect,
    });
  });

  return created;
}

export async function setUserActiveStatus(
  actor: AuthenticatedUser,
  targetUserId: string,
  input: { isActive: boolean; reason?: string }
) {
  if (actor.id === targetUserId && !input.isActive) {
    throw new AppError("You cannot deactivate your own account", 400, "SELF_DEACTIVATION");
  }

  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    include: {
      consultancyStaff: true,
    },
  });

  if (!target) {
    throw new AppError("User not found", 404, "USER_NOT_FOUND");
  }

  if (actor.role === UserRole.CONSULTANCY_ADMIN) {
    const isStaffInSameConsultancy =
      target.role === UserRole.CONSULTANCY_STAFF &&
      target.consultancyStaff.some((s) => s.consultancyId === actor.consultancyId);
    if (!isStaffInSameConsultancy) {
      throw new AppError(
        "Consultancy Admin can only activate or deactivate their own staff",
        403,
        "FORBIDDEN"
      );
    }
  } else if (actor.role !== UserRole.SUPER_ADMIN) {
    throw new AppError("Insufficient permissions to change user status", 403, "FORBIDDEN");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: targetUserId },
      data: { isActive: input.isActive },
      select: userSelect,
    });

    if (actor.role === UserRole.CONSULTANCY_ADMIN && actor.consultancyId) {
      await tx.consultancyStaff.updateMany({
        where: { userId: targetUserId, consultancyId: actor.consultancyId },
        data: { isActive: input.isActive },
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: input.isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
        entityType: "User",
        entityId: targetUserId,
        metadata: input.reason ? { reason: input.reason } : undefined,
      },
    });

    return user;
  });

  if (!input.isActive) {
    await revokeAllUserRefreshTokens(targetUserId);
  }

  return updated;
}

export async function listConsultancies(query: {
  isActive?: boolean;
  page: number;
  limit: number;
}) {
  const where: Prisma.ConsultancyWhereInput = {
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.consultancy.findMany({
      where,
      include: {
        staff: {
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
                phone: true,
                role: true,
                isActive: true,
              },
            },
          },
        },
      },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.consultancy.count({ where }),
  ]);

  return { items, total };
}

export async function approveOrRejectConsultancy(
  actor: AuthenticatedUser,
  consultancyId: string,
  input: { approved: boolean; reason?: string }
) {
  if (actor.role !== UserRole.SUPER_ADMIN) {
    throw new AppError("Only Super Admin can approve or reject consultancies", 403, "FORBIDDEN");
  }

  const consultancy = await prisma.consultancy.findUnique({
    where: { id: consultancyId },
    include: {
      staff: {
        include: { user: true },
      },
    },
  });

  if (!consultancy) {
    throw new AppError("Consultancy not found", 404, "CONSULTANCY_NOT_FOUND");
  }

  const allMemberUserIds = consultancy.staff.map((s) => s.userId);
  const adminUserIds = consultancy.staff
    .filter((s) => s.user.role === UserRole.CONSULTANCY_ADMIN)
    .map((s) => s.userId);
  const restorableMemberUserIds = consultancy.staff
    .filter((s) => s.isActive || s.user.role === UserRole.CONSULTANCY_ADMIN)
    .map((s) => s.userId);

  const updated = await prisma.$transaction(async (tx) => {
    const nextConsultancy = await tx.consultancy.update({
      where: { id: consultancyId },
      data: { isActive: input.approved },
    });

    if (input.approved) {
      if (restorableMemberUserIds.length > 0) {
        await tx.user.updateMany({
          where: { id: { in: restorableMemberUserIds } },
          data: { isActive: true },
        });
      }
      if (adminUserIds.length > 0) {
        await tx.user.updateMany({
          where: { id: { in: adminUserIds } },
          data: { emailVerified: true },
        });
      }
    } else if (allMemberUserIds.length > 0) {
      await tx.user.updateMany({
        where: { id: { in: allMemberUserIds } },
        data: { isActive: false },
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: input.approved ? "CONSULTANCY_APPROVED" : "CONSULTANCY_REJECTED",
        entityType: "Consultancy",
        entityId: consultancyId,
        metadata: {
          ...(input.reason ? { reason: input.reason } : {}),
          affectedUsersCount: input.approved
            ? restorableMemberUserIds.length
            : allMemberUserIds.length,
        },
      },
    });

    return nextConsultancy;
  });

  if (!input.approved && allMemberUserIds.length > 0) {
    await Promise.all(allMemberUserIds.map((uid) => revokeAllUserRefreshTokens(uid)));
  }

  return updated;
}

