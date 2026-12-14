import { BookingStatus, QuotaType } from "@prisma/client";
import { z } from "zod";

const booleanQueryParam = z
  .enum(["true", "false"])
  .transform((v) => v === "true");

export const dashboardQuerySchema = z.object({
  query: z.object({
    state: z.string().trim().min(1).max(100).optional(),
    district: z.string().trim().min(1).max(100).optional(),
  }),
});

export const listDistrictsQuerySchema = z.object({
  query: z.object({
    state: z.string().trim().min(1).max(100).optional(),
    stateId: z.string().trim().min(1).max(100).optional(),
  }),
});

export const listStudentCoursesQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(150).optional(),
    state: z.string().trim().max(100).optional(),
    district: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }),
});

export const updateStudentPreferencesSchema = z.object({
  body: z
    .object({
      state: z.string().trim().min(2).max(100).nullable().optional(),
      district: z.string().trim().min(2).max(100).nullable().optional(),
      preferredCourse: z.string().trim().min(2).max(150).nullable().optional(),
      category: z.string().trim().min(2).max(50).nullable().optional(),
    })
    .refine(
      (d) =>
        d.state !== undefined ||
        d.district !== undefined ||
        d.preferredCourse !== undefined ||
        d.category !== undefined,
      { message: "At least one preference field must be provided" }
    ),
});

export const listStudentCollegesQuerySchema = z.object({
  query: z
    .object({
      search: z.string().trim().max(150).optional(),
      state: z.string().trim().max(100).optional(),
      stateId: z.string().trim().max(100).optional(),
      district: z.string().trim().max(100).optional(),
      districtId: z.string().trim().max(100).optional(),
      courseId: z.string().trim().max(100).optional(),
      courseName: z.string().trim().max(150).optional(),
      managementType: z.string().trim().max(60).optional(),
      admissionOpen: booleanQueryParam.optional(),
      quotaType: z.nativeEnum(QuotaType).optional(),
      seatCategoryId: z.string().trim().max(100).optional(),
      hasAvailableSeats: booleanQueryParam.optional(),
      latitude: z.coerce.number().min(-90).max(90).optional(),
      longitude: z.coerce.number().min(-180).max(180).optional(),
      sortBy: z
        .enum(["nearest", "name_asc", "name_desc", "available_seats", "fee_asc", "fee_desc"])
        .optional(),
      sortOrder: z.enum(["asc", "desc"]).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(10),
    })
    .refine(
      (q) =>
        (q.latitude === undefined && q.longitude === undefined) ||
        (q.latitude !== undefined && q.longitude !== undefined),
      { message: "Both latitude and longitude must be provided together" }
    ),
});

export const studentCollegeIdParamSchema = z.object({
  params: z.object({
    collegeId: z.string().trim().min(1, "collegeId is required"),
  }),
  query: z.object({
    courseId: z.string().trim().optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
  }),
});

export const studentCourseSeatsSchema = z.object({
  params: z.object({
    collegeId: z.string().trim().min(1, "collegeId is required"),
    courseId: z.string().trim().min(1, "courseId is required"),
  }),
  query: z.object({
    academicYear: z.string().trim().max(20).optional(),
  }),
});

export const blockStudentSeatSchema = z.object({
  body: z
    .object({
      seatQuotaId: z.string().trim().min(1).optional(),
      collegeId: z.string().trim().min(1).optional(),
      courseId: z.string().trim().min(1).optional(),
      categoryId: z.string().trim().min(1).optional(),
      quotaType: z.nativeEnum(QuotaType).optional(),
      academicYear: z.string().trim().max(20).optional(),
      idempotencyKey: z.string().trim().min(4).max(128).optional(),
    })
    .refine(
      (b) =>
        Boolean(b.seatQuotaId) ||
        Boolean(b.collegeId && b.courseId && (b.categoryId || b.quotaType)),
      {
        message:
          "Provide seatQuotaId, or provide collegeId, courseId, and categoryId/quotaType",
      }
    ),
});

export const studentBookingIdParamSchema = z.object({
  params: z.object({
    bookingId: z.string().trim().min(1, "bookingId is required"),
  }),
});

export const listStudentBookingsQuerySchema = z.object({
  query: z.object({
    tab: z.enum(["active", "past"]).optional(),
    status: z.nativeEnum(BookingStatus).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  }),
});

export const createPaymentOrderSchema = z.object({
  params: z.object({
    bookingId: z.string().trim().min(1, "bookingId is required"),
  }),
  body: z.object({
    paymentMethod: z.enum(["UPI", "CARD", "NET_BANKING", "WALLET"]).optional(),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
});

export const verifyPaymentSchema = z.object({
  params: z.object({
    bookingId: z.string().trim().min(1, "bookingId is required"),
  }),
  body: z.object({
    razorpayOrderId: z.string().trim().min(1, "razorpayOrderId is required"),
    razorpayPaymentId: z.string().trim().min(1, "razorpayPaymentId is required"),
    razorpaySignature: z.string().trim().min(1, "razorpaySignature is required"),
    paymentMethod: z.enum(["UPI", "CARD", "NET_BANKING", "WALLET"]).optional(),
  }),
});

export const listNotificationsQuerySchema = z.object({
  query: z.object({
    isRead: booleanQueryParam.optional(),
    type: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
});

export const notificationIdParamSchema = z.object({
  params: z.object({
    notificationId: z.string().trim().min(1, "notificationId is required"),
  }),
});

export const saveCollegeBodySchema = z.object({
  body: z.object({
    collegeId: z.string().trim().min(1, "collegeId is required"),
  }),
});

export const savedCollegeParamSchema = z.object({
  params: z.object({
    collegeId: z.string().trim().min(1, "collegeId is required"),
  }),
});

export const studentReceiptQuerySchema = z.object({
  params: z.object({
    bookingId: z.string().trim().min(1, "bookingId is required"),
  }),
  query: z.object({
    format: z.enum(["json", "pdf"]).optional(),
  }),
});
