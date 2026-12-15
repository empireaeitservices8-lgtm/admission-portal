import { z } from "zod";

export const listCollegesQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(150).optional(),
    isActive: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    admissionOpen: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

export const searchCatalogQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(150).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  }),
});

export const collegeDepartmentInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(150),
  code: z.string().trim().min(2).max(50),
});

export const collegeCourseInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(200),
  code: z.string().trim().min(2).max(50).optional(),
  degreeType: z.string().trim().min(2).max(50).default("Undergraduate"),
  durationYears: z.coerce.number().int().min(1).max(6).default(3),
  intakeCapacity: z.coerce.number().int().min(1).max(2000).default(60),
  tuitionFee: z.coerce.number().min(0).default(50000),
  bookingFee: z.coerce.number().min(0).default(10000),
  isActive: z.boolean().optional(),
});

export const collegeCourseImportSchema = z.object({
  name: z.string().trim().min(1).max(200),
  department: z.string().trim().max(150).optional(),
  duration: z.string().trim().max(50).optional(),
});

export const collegeItemSchema = z.object({
  name: z.string().trim().min(1, "College name is required").max(200),
  code: z.string().trim().min(1).max(50).optional(),
  city: z.string().trim().min(1, "City is required").max(100),
  state: z.string().trim().min(1).max(100).default("Not Specified"),
  country: z.string().trim().min(1).max(100).default("India"),
  accreditation: z.string().trim().max(100).optional(),
  website: z.string().trim().max(255).optional(),
  isActive: z.boolean().default(true),
  courses: z.array(collegeCourseImportSchema).optional(),
});

export const createCollegeSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, "College name is required").max(200),
    code: z.string().trim().min(2).max(50).optional(),
    city: z.string().trim().min(1, "City is required").max(100),
    state: z.string().trim().min(1).max(100).default("Not Specified"),
    country: z.string().trim().min(1).max(100).default("India"),
    accreditation: z.string().trim().max(100).optional(),
    website: z.string().trim().max(255).optional(),
    isActive: z.boolean().default(true),
    admissionStartDate: z.string().datetime().nullable().optional(),
    admissionEndDate: z.string().datetime().nullable().optional(),
    adminUserId: z.string().min(1).nullable().optional(),
    departments: z.array(collegeDepartmentInputSchema).optional(),
    courses: z.array(collegeCourseInputSchema).optional(),
  }),
});

export const updateCollegeSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
  body: z
    .object({
      name: z.string().trim().min(2).max(200).optional(),
      code: z.string().trim().min(2).max(50).optional(),
      city: z.string().trim().min(1).max(100).optional(),
      state: z.string().trim().min(1).max(100).optional(),
      country: z.string().trim().min(1).max(100).optional(),
      accreditation: z.string().trim().max(100).optional(),
      website: z.string().trim().max(255).optional(),
      isActive: z.boolean().optional(),
      admissionStartDate: z.string().datetime().nullable().optional(),
      admissionEndDate: z.string().datetime().nullable().optional(),
      adminUserId: z.string().min(1).nullable().optional(),
      departments: z.array(collegeDepartmentInputSchema).optional(),
      courses: z.array(collegeCourseInputSchema).optional(),
    }),
});

export const importCollegesSchema = z.object({
  body: z.object({
    colleges: z
      .array(collegeItemSchema)
      .min(1, "At least one college row is required")
      .max(5000, "Maximum 5000 colleges per import batch"),
  }),
});

export const approveCollegeSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
  body: z.object({
    approved: z.boolean(),
    reason: z.string().trim().max(300).optional(),
  }),
});

export const updateMyCollegeSchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(2).max(200).optional(),
      city: z.string().trim().min(1).max(100).optional(),
      state: z.string().trim().min(1).max(100).optional(),
      country: z.string().trim().min(1).max(100).optional(),
      accreditation: z.string().trim().max(100).nullable().optional(),
      website: z.string().trim().max(255).nullable().optional(),
      admissionStartDate: z.string().datetime().nullable().optional(),
      admissionEndDate: z.string().datetime().nullable().optional(),
    })
    .refine(
      (data) => {
        if (data.admissionStartDate && data.admissionEndDate) {
          return new Date(data.admissionEndDate) >= new Date(data.admissionStartDate);
        }
        return true;
      },
      {
        message: "Admission closing date must be on or after the starting date",
      }
    ),
});

