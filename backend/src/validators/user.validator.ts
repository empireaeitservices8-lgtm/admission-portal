import { z } from "zod";
import { UserRole } from "@prisma/client";

const passwordRules = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one number");

export const listUsersQuerySchema = z.object({
  query: z.object({
    role: z.nativeEnum(UserRole).optional(),
    isActive: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

export const userIdParamSchema = z.object({
  params: z.object({
    id: z.string().min(1, "User ID is required"),
  }),
});

export const consultancyIdParamSchema = z.object({
  params: z.object({
    consultancyId: z.string().min(1, "Consultancy ID is required"),
  }),
});

export const createCollegeAdminSchema = z.object({
  body: z.object({
    fullName: z.string().trim().min(2).max(150),
    email: z.string().trim().email().toLowerCase(),
    phone: z.string().trim().min(7).max(20).optional(),
    password: passwordRules,
    collegeId: z.string().min(1).optional(),
  }),
});

export const createConsultancyStaffSchema = z.object({
  body: z.object({
    fullName: z.string().trim().min(2).max(150),
    email: z.string().trim().email().toLowerCase(),
    phone: z.string().trim().min(7).max(20).optional(),
    password: passwordRules,
    designation: z.string().trim().min(2).max(100).default("Admission Counselor"),
  }),
});

export const updateUserStatusSchema = z.object({
  params: z.object({
    id: z.string().min(1, "User ID is required"),
  }),
  body: z.object({
    isActive: z.boolean(),
    reason: z.string().trim().max(255).optional(),
  }),
});

export const consultancyApprovalSchema = z.object({
  params: z.object({
    consultancyId: z.string().min(1, "Consultancy ID is required"),
  }),
  body: z.object({
    approved: z.boolean(),
    reason: z.string().trim().max(255).optional(),
  }),
});

