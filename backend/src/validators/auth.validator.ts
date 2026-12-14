import { z } from "zod";
import { UserRole } from "@prisma/client";

const passwordRules = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one number");

const studentPhoneRule = z
  .string()
  .trim()
  .regex(/^\d{10}$/, "Phone number must be exactly 10 digits");

export const registerStudentSchema = z.object({
  body: z
    .object({
      fullName: z.string().trim().min(2).max(150),
      email: z
        .string()
        .trim()
        .email()
        .toLowerCase()
        .optional()
        .or(z.literal("").transform(() => undefined)),
      phone: studentPhoneRule.optional(),
      password: passwordRules.optional(),
      state: z.string().trim().min(2).max(100).optional(),
      district: z.string().trim().min(2).max(100).optional(),
      preferredCourse: z.string().trim().min(2).max(150).optional(),
      termsAccepted: z.boolean().optional(),
      dateOfBirth: z.string().datetime().optional(),
      gender: z.string().trim().max(30).optional(),
      category: z.string().trim().max(50).optional(),
      guardianName: z.string().trim().max(150).optional(),
      guardianPhone: z.string().trim().max(20).optional(),
      address: z.string().trim().max(500).optional(),
    })
    .refine((data) => Boolean(data.phone || (data.email && data.password)), {
      message: "Phone number (or email and password) is required",
    })
    .refine((data) => data.termsAccepted !== false, {
      message: "You must agree to the Terms and Privacy Policy",
    }),
});

export const registerConsultancySchema = z.object({
  body: z.object({
    fullName: z.string().trim().min(2).max(150),
    email: z.string().trim().email().toLowerCase(),
    phone: z.string().trim().min(7).max(20),
    password: passwordRules,
    consultancyName: z.string().trim().min(2).max(200),
    consultancyCode: z
      .string()
      .trim()
      .min(2)
      .max(50)
      .regex(/^[A-Z0-9_-]+$/i, "Code must be alphanumeric with _ or -"),
    registrationNo: z
      .string()
      .trim()
      .min(2, "Registration number is required")
      .max(100),
    consultancyEmail: z.string().trim().email().toLowerCase().optional(),
    consultancyPhone: z.string().trim().min(7).max(20).optional(),
    city: z.string().trim().min(2).max(100),
    state: z.string().trim().min(2).max(100),
  }),
});

export const registerCollegeSchema = z.object({
  body: z.object({
    fullName: z.string().trim().min(2).max(150),
    email: z.string().trim().email().toLowerCase(),
    phone: z.string().trim().min(7).max(20),
    password: passwordRules,
    collegeName: z.string().trim().min(2).max(200),
    collegeCode: z
      .string()
      .trim()
      .min(2)
      .max(50)
      .regex(/^[A-Z0-9_-]+$/i, "Code must be alphanumeric with _ or -")
      .optional()
      .or(z.literal("")),
    city: z.string().trim().min(2).max(100),
    state: z.string().trim().min(2).max(100),
    country: z.string().trim().min(2).max(100).default("India"),
    accreditation: z.string().trim().max(100).optional(),
    website: z.string().trim().max(255).optional(),
  }),
});

export const loginSchema = z.object({
  body: z.object({
    email: z.string().trim().email().toLowerCase(),
    password: z.string().min(1, "Password is required"),
    role: z.nativeEnum(UserRole).optional(),
  }),
});

export const refreshTokenSchema = z.object({
  body: z.object({
    refreshToken: z.string().min(1, "Refresh token is required"),
  }),
});

export const logoutSchema = z.object({
  body: z.object({
    refreshToken: z.string().min(1).optional(),
  }),
});

export const forgotPasswordSchema = z.object({
  body: z.object({
    email: z.string().trim().email().toLowerCase(),
  }),
});

export const resetPasswordSchema = z.object({
  body: z.object({
    token: z.string().min(10, "Reset token is required"),
    newPassword: passwordRules,
  }),
});

export const changePasswordSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: passwordRules,
  }),
});

export const updateProfileSchema = z.object({
  body: z
    .object({
      fullName: z.string().trim().min(2).max(150).optional(),
      phone: studentPhoneRule.nullable().optional(),
      email: z
        .string()
        .trim()
        .email()
        .toLowerCase()
        .nullable()
        .optional()
        .or(z.literal("").transform(() => null)),
      state: z.string().trim().min(2).max(100).nullable().optional(),
      district: z.string().trim().min(2).max(100).nullable().optional(),
      preferredCourse: z.string().trim().min(2).max(150).nullable().optional(),
    })
    .refine(
      (data) =>
        data.fullName !== undefined ||
        data.phone !== undefined ||
        data.email !== undefined ||
        data.state !== undefined ||
        data.district !== undefined ||
        data.preferredCourse !== undefined,
      {
        message: "At least one profile field must be provided",
      }
    ),
});

export const studentOtpRequestSchema = z.object({
  body: z
    .object({
      email: z.string().trim().email().toLowerCase().optional(),
      phone: studentPhoneRule.optional(),
    })
    .refine((data) => Boolean(data.email || data.phone), {
      message: "Either email or phone is required",
    }),
});

export const studentOtpVerifySchema = z.object({
  body: z
    .object({
      email: z.string().trim().email().toLowerCase().optional(),
      phone: studentPhoneRule.optional(),
      otp: z.string().trim().regex(/^\d{6}$/, "OTP must be a 6-digit code"),
    })
    .refine((data) => Boolean(data.email || data.phone), {
      message: "Either email or phone is required",
    }),
});

