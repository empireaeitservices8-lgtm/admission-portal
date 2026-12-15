import type {
  ApplicationStatus,
  BookingStatus,
  PaymentStatus,
  QuotaType,
  SeatHoldStatus,
} from "@prisma/client";

export type StudentManagementFilter = "GOVERNMENT" | "PRIVATE" | "AIDED" | "SELF_FINANCING";

export type CollegeSortBy =
  | "nearest"
  | "name_asc"
  | "name_desc"
  | "available_seats"
  | "fee_asc"
  | "fee_desc";

export type StudentNotificationType =
  | "SEAT_BLOCKED"
  | "BOOKING_CONFIRMED"
  | "SEAT_BLOCK_EXPIRING_SOON"
  | "SEAT_RELEASED"
  | "BOOKING_EXPIRED"
  | "PAYMENT_SUCCESSFUL"
  | "PAYMENT_FAILED"
  | "NEW_SEATS_AVAILABLE"
  | "NEW_COLLEGES_MATCHING_PREFERENCES"
  | "ADMISSION_UPDATE"
  | "PROFILE_VERIFIED";

export interface StudentDashboardLocationQuery {
  state?: string;
  district?: string;
}

export interface StudentDashboardResponse {
  student: {
    id: string;
    userId: string;
    name: string;
    initials: string;
    profileImageUrl: string | null;
  };
  location: {
    state: string | null;
    district: string | null;
  };
  preferredCourse: {
    id: string | null;
    name: string | null;
  } | null;
  preferredCategory: string | null;
  cards: {
    admissionStarted: {
      collegeCount: number;
    };
    preferredCourse: {
      title: string;
      subtitle: string;
      courseName: string;
      collegeCount: number;
    };
    nriSeats: {
      collegeCount: number;
    };
  };
  unreadNotificationCount: number;
}

export interface StudentCollegeListQuery {
  search?: string;
  state?: string;
  stateId?: string;
  district?: string;
  districtId?: string;
  courseId?: string;
  courseName?: string;
  managementType?: string;
  admissionOpen?: boolean;
  quotaType?: QuotaType;
  seatCategoryId?: string;
  hasAvailableSeats?: boolean;
  latitude?: number;
  longitude?: number;
  sortBy?: CollegeSortBy;
  sortOrder?: "asc" | "desc";
  page: number;
  limit: number;
}

export interface StudentBookingSummaryItem {
  bookingId: string;
  bookingReference: string;
  status: BookingStatus;
  displayStatus: "BLOCKED" | "PAYMENT_PENDING" | "CONFIRMED" | "EXPIRED" | "CANCELLED" | "RELEASED" | "REFUNDED";
  paymentStatus: PaymentStatus | "PENDING";
  collegeId: string;
  collegeName: string;
  collegeCode: string;
  locationMapUrl: string | null;
  location: {
    district: string | null;
    city: string;
    state: string;
  };
  courseId: string;
  courseName: string;
  courseCode: string;
  categoryId: string;
  categoryName: string;
  quotaType: QuotaType;
  academicYear: string;
  seatCount: number;
  bookingFee: number;
  convenienceFee: number;
  totalAmount: number;
  currency: "INR";
  bookedAt: string;
  blockedAt: string | null;
  expiresAt: string | null;
  remainingSeconds: number;
  serverTime: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  validUntil: string | null;
  applicationStatus: ApplicationStatus | null;
  paymentSupported: boolean;
  actions: {
    canViewDetails: boolean;
    canPay: boolean;
    canRelease: boolean;
    canDownloadReceipt: boolean;
  };
}

export interface BookingTimelineEvent {
  event: string;
  title: string;
  timestamp: string;
}

export interface StudentPaymentVerificationInput {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  paymentMethod?: "UPI" | "CARD" | "NET_BANKING" | "WALLET";
}

export interface StudentReceiptData {
  receiptNumber: string;
  bookingId: string;
  bookingReference: string;
  bookingStatus: BookingStatus;
  studentId: string;
  studentName: string;
  collegeName: string;
  collegeLocation: string;
  courseName: string;
  seatCategory: string;
  academicYear: string;
  seatCount: number;
  bookingFee: number;
  convenienceFee: number;
  totalPaid: number;
  currency: "INR";
  paymentReference: string;
  paymentOrderId: string | null;
  paymentMethod: string | null;
  paymentDate: string;
  pdfAvailable: boolean;
  pdfNote: string;
}

export interface ReservationExpiryResult {
  expiredHoldCount: number;
  expiredBookingCount: number;
  restoredSeatsCount: number;
  expiredBookingIds: string[];
}

export interface StudentHoldSummary {
  holdId: string;
  status: SeatHoldStatus;
  expiresAt: string;
  remainingSeconds: number;
}
