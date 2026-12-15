import { QuotaType } from "@prisma/client";
import { z } from "zod";

export const listAcademicsQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(150).optional(),
    collegeId: z.string().trim().optional(),
    academicYear: z.string().trim().max(20).optional(),
    quotaType: z.nativeEnum(QuotaType).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

export const createDepartmentSchema = z.object({
  body: z.object({
    collegeId: z.string().min(1, "College is required"),
    name: z.string().trim().min(2).max(150),
    code: z.string().trim().min(2).max(50).optional().or(z.literal("")),
  }),
});

export const createCourseSchema = z.object({
  body: z.object({
    collegeId: z.string().min(1, "College is required"),
    departmentId: z.string().min(1).optional(),
    name: z.string().trim().min(2).max(200),
    code: z.string().trim().min(2).max(50).optional().or(z.literal("")),
    degreeType: z.string().trim().min(2).max(50),
    durationYears: z.coerce.number().int().min(1).max(6),
    intakeCapacity: z.coerce.number().int().min(1).max(2000),
    tuitionFee: z.coerce.number().min(0),
    bookingFee: z.coerce.number().min(0).default(0),
  }),
});

export const createSeatQuotaSchema = z.object({
  body: z.object({
    courseId: z.string().min(1, "Course is required"),
    academicYear: z.string().trim().min(4).max(20),
    quotaType: z.nativeEnum(QuotaType),
    totalSeats: z.coerce.number().int().min(1).max(2000),
    bookingFee: z.coerce.number().min(0).nullable().optional(),
  }),
});

export const updateDepartmentSchema = z.object({
  params: z.object({ id: z.string().min(1) }),
  body: z.object({
    name: z.string().trim().min(2).max(150).optional(),
    code: z.string().trim().min(2).max(50).optional(),
  }),
});

export const updateCourseSchema = z.object({
  params: z.object({ id: z.string().min(1) }),
  body: z.object({
    name: z.string().trim().min(2).max(200).optional(),
    code: z.string().trim().min(2).max(50).optional(),
    degreeType: z.string().trim().min(2).max(50).optional(),
    durationYears: z.coerce.number().int().min(1).max(6).optional(),
    intakeCapacity: z.coerce.number().int().min(1).max(2000).optional(),
    tuitionFee: z.coerce.number().min(0).optional(),
    bookingFee: z.coerce.number().min(0).optional(),
    isActive: z.boolean().optional(),
  }),
});

export const updateSeatQuotaSchema = z.object({
  params: z.object({ id: z.string().min(1) }),
  body: z.object({
    academicYear: z.string().trim().min(4).max(20).optional(),
    totalSeats: z.coerce.number().int().min(1).max(2000).optional(),
    bookingFee: z.coerce.number().min(0).nullable().optional(),
  }),
});

