import "dotenv/config";
import { UserRole } from "@prisma/client";
import { connectDatabase, disconnectDatabase, prisma } from "../config/database";
import { hashPassword } from "../services/password.service";
import { logger } from "../utils/logger";

const ROLE_DEFINITIONS: Array<{
  name: UserRole;
  description: string;
  permissions: string[];
}> = [
  {
    name: UserRole.SUPER_ADMIN,
    description: "Platform-wide administrator with full system governance",
    permissions: ["*"],
  },
  {
    name: UserRole.COLLEGE_ADMIN,
    description: "Manages assigned college, departments, courses, quotas, and admissions",
    permissions: ["college:manage", "applications:review", "bookings:review"],
  },
  {
    name: UserRole.CONSULTANCY_ADMIN,
    description: "Manages approved consultancy, staff, and student applications",
    permissions: ["consultancy:manage", "staff:manage", "applications:track"],
  },
  {
    name: UserRole.CONSULTANCY_STAFF,
    description: "Assists assigned students and tracks application/booking progress",
    permissions: ["students:assigned:read", "applications:assist"],
  },
  {
    name: UserRole.STUDENT,
    description: "Applies for courses, holds seats, and completes admission bookings",
    permissions: ["applications:self", "bookings:self"],
  },
];

async function seed() {
  await connectDatabase();

  for (const role of ROLE_DEFINITIONS) {
    await prisma.role.upsert({
      where: { name: role.name },
      update: {
        description: role.description,
        permissions: role.permissions,
      },
      create: {
        name: role.name,
        description: role.description,
        permissions: role.permissions,
      },
    });
  }

  const email = process.env.SUPER_ADMIN_EMAIL ?? "superadmin@seatblock.edu";
  const password = process.env.SUPER_ADMIN_PASSWORD ?? "SuperAdmin@1234";
  const fullName = process.env.SUPER_ADMIN_NAME ?? "SeatBlock Super Admin";

  const passwordHash = await hashPassword(password);

  const superAdmin = await prisma.user.upsert({
    where: { email },
    update: {
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      emailVerified: true,
    },
    create: {
      email,
      fullName,
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      emailVerified: true,
    },
  });

  logger.info("Seeded roles and Super Admin account", {
    id: superAdmin.id,
    email: superAdmin.email,
  });
}

seed()
  .catch((err) => {
    logger.error("Seed failed", { error: err instanceof Error ? err.message : String(err) });
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });

