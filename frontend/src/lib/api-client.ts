import type { ApiResponse, AuthSessionResponse, AuthUser, PaginatedResponse, UserRole } from "@/types/auth";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

const ACCESS_TOKEN_KEY = "seatblock_access_token";
const REFRESH_TOKEN_KEY = "seatblock_refresh_token";
const USER_STORAGE_KEY = "seatblock_user";

export class ApiClientError extends Error {
  status: number;
  code: string;
  details?: Array<{ path: string; message: string }>;

  constructor(
    message: string,
    status: number,
    code = "API_ERROR",
    details?: Array<{ path: string; message: string }>
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const tokenStorage = {
  getAccessToken: (): string | null =>
    typeof window !== "undefined" ? localStorage.getItem(ACCESS_TOKEN_KEY) : null,
  getRefreshToken: (): string | null =>
    typeof window !== "undefined" ? localStorage.getItem(REFRESH_TOKEN_KEY) : null,
  getUser: (): AuthUser | null => {
    if (typeof window === "undefined") return null;
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthUser;
    } catch {
      return null;
    }
  },
  setSession: (session: AuthSessionResponse) => {
    if (typeof window === "undefined") return;
    localStorage.setItem(ACCESS_TOKEN_KEY, session.accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, session.refreshToken);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(session.user));
  },
  setUser: (user: AuthUser) => {
    if (typeof window === "undefined") return;
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  },
  clear: () => {
    if (typeof window === "undefined") return;
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
  },
};

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  const refreshToken = tokenStorage.getRefreshToken();
  if (!refreshToken) return null;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        tokenStorage.clear();
        return null;
      }
      const json = (await res.json()) as ApiResponse<AuthSessionResponse>;
      tokenStorage.setSession(json.data);
      return json.data.accessToken;
    } catch {
      tokenStorage.clear();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  const { skipAuth = false, headers, ...rest } = options;
  const accessToken = skipAuth ? null : tokenStorage.getAccessToken();

  const makeFetch = (token: string | null) =>
    fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });

  let res = await makeFetch(accessToken);

  if (res.status === 401 && !skipAuth && tokenStorage.getRefreshToken()) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      res = await makeFetch(newToken);
    }
  }

  const json = (await res.json().catch(() => ({}))) as ApiResponse<T>;

  if (!res.ok) {
    throw new ApiClientError(
      json.message ?? "Request failed",
      res.status,
      json.code ?? "API_ERROR",
      json.details
    );
  }

  return json as unknown as T;
}

export const authApi = {
  login: (
    portal: "unified" | "super-admin" | "college-admin" | "consultancy" | "staff",
    body: { email: string; password: string }
  ) => {
    const endpoint =
      portal === "unified" ? "/auth/login" : `/auth/${portal}/login`;
    return apiRequest<ApiResponse<AuthSessionResponse>>(endpoint, {
      method: "POST",
      body: JSON.stringify(body),
      skipAuth: true,
    });
  },
  registerConsultancy: (body: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    consultancyName: string;
    consultancyCode: string;
    registrationNo: string;
    city: string;
    state: string;
  }) =>
    apiRequest<ApiResponse<{ status: string; message: string }>>(
      "/auth/register/consultancy",
      {
        method: "POST",
        body: JSON.stringify(body),
        skipAuth: true,
      }
    ),
  registerCollege: (body: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    collegeName: string;
    collegeCode?: string;
    city: string;
    state: string;
    country?: string;
    accreditation?: string;
    website?: string;
  }) =>
    apiRequest<ApiResponse<{ status: string; message: string }>>(
      "/auth/register/college",
      {
        method: "POST",
        body: JSON.stringify(body),
        skipAuth: true,
      }
    ),
  me: () => apiRequest<ApiResponse<AuthUser>>("/auth/me"),
  updateMe: (body: { fullName?: string; phone?: string | null }) =>
    apiRequest<ApiResponse<AuthUser>>("/auth/me", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    apiRequest<ApiResponse<{ message: string }>>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  forgotPassword: (email: string) =>
    apiRequest<ApiResponse<{ message: string; resetToken?: string }>>(
      "/auth/forgot-password",
      {
        method: "POST",
        body: JSON.stringify({ email }),
        skipAuth: true,
      }
    ),
  resetPassword: (body: { token: string; newPassword: string }) =>
    apiRequest<ApiResponse<{ message: string }>>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify(body),
      skipAuth: true,
    }),
  logout: () =>
    apiRequest<ApiResponse<{ loggedOut: boolean }>>("/auth/logout", {
      method: "POST",
      body: JSON.stringify({ refreshToken: tokenStorage.getRefreshToken() ?? undefined }),
    }),
};

export const usersApi = {
  list: (params: {
    role?: UserRole;
    isActive?: boolean;
    search?: string;
    page?: number;
    limit?: number;
  }) => {
    const query = new URLSearchParams();
    if (params.role) query.set("role", params.role);
    if (params.isActive !== undefined) query.set("isActive", String(params.isActive));
    if (params.search) query.set("search", params.search);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<PaginatedResponse<AuthUser>>(`/users?${query.toString()}`);
  },
  createCollegeAdmin: (body: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    collegeId?: string;
  }) =>
    apiRequest<ApiResponse<AuthUser>>("/users/college-admins", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createConsultancyStaff: (body: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    designation: string;
  }) =>
    apiRequest<ApiResponse<AuthUser>>("/users/consultancy-staff", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateStatus: (id: string, body: { isActive: boolean; reason?: string }) =>
    apiRequest<ApiResponse<AuthUser>>(`/users/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  listConsultancies: (params: { isActive?: boolean; page?: number; limit?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.isActive !== undefined) query.set("isActive", String(params.isActive));
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<
      PaginatedResponse<{
        id: string;
        name: string;
        code: string;
        registrationNo: string | null;
        email: string;
        phone: string;
        city: string;
        state: string;
        isActive: boolean;
        createdAt: string;
        staff: Array<{
          id: string;
          designation: string;
          isActive: boolean;
          user: {
            id: string;
            fullName: string;
            email: string;
            phone: string | null;
            role: UserRole;
            isActive: boolean;
          };
        }>;
      }>
    >(`/users/consultancies?${query.toString()}`);
  },
  approveConsultancy: (
    consultancyId: string,
    body: { approved: boolean; reason?: string }
  ) =>
    apiRequest<ApiResponse<{ id: string; isActive: boolean }>>(
      `/users/consultancies/${consultancyId}/approval`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      }
    ),
};

export interface CollegeItem {
  id: string;
  name: string;
  code: string;
  city: string;
  state: string;
  country: string;
  accreditation: string | null;
  website: string | null;
  admissionStartDate?: string | null;
  admissionEndDate?: string | null;
  isActive: boolean;
  createdAt: string;
  adminUser?: { id: string; fullName: string; email: string } | null;
  _count?: { courses: number; applications: number };
}

export interface CollegeDetailsItem extends CollegeItem {
  adminUser?: {
    id: string;
    fullName: string;
    email: string;
    phone?: string | null;
  } | null;
  departments: Array<{
    id: string;
    name: string;
    code: string;
    _count: { courses: number };
  }>;
  courses: Array<{
    id: string;
    name: string;
    code: string;
    degreeType: string;
    durationYears: number;
    intakeCapacity: number;
    tuitionFee: string | number;
    bookingFee: string | number;
    isActive: boolean;
    seatQuotas: Array<{
      totalSeats: number;
      availableSeats: number;
      heldSeats: number;
      bookedSeats: number;
    }>;
  }>;
  _count: {
    departments: number;
    courses: number;
    applications: number;
    consultancies: number;
  };
}

export interface CollegeInput {
  name: string;
  code?: string;
  city: string;
  state: string;
  country?: string;
  accreditation?: string;
  website?: string;
  isActive?: boolean;
  courses?: Array<{
    name: string;
    department?: string;
    duration?: string;
  }>;
}

export interface CollegeCoursePayload {
  id?: string;
  name: string;
  code?: string;
  degreeType: string;
  durationYears: number;
  intakeCapacity: number;
  tuitionFee: number;
  bookingFee: number;
  isActive?: boolean;
}

export interface CollegeCreatePayload {
  name: string;
  code?: string;
  city: string;
  state: string;
  country?: string;
  accreditation?: string;
  website?: string;
  isActive?: boolean;
  admissionStartDate?: string | null;
  admissionEndDate?: string | null;
  adminUserId?: string | null;
  departments?: Array<{ id?: string; name: string; code: string }>;
  courses?: CollegeCoursePayload[];
}

export interface CollegeCatalogItem {
  id: string;
  name: string;
  code: string;
  city: string;
  state: string;
  country: string;
  accreditation: string | null;
  website: string | null;
  departments: Array<{ name: string; code: string }> | null;
  courses: Array<{
    name: string;
    code: string;
    degreeType: string;
    durationYears: number;
    intakeCapacity: number;
    tuitionFee: number;
    bookingFee: number;
  }> | null;
}

export const collegesApi = {
  list: (
    params: { search?: string; isActive?: boolean; page?: number; limit?: number } = {}
  ) => {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.isActive !== undefined) query.set("isActive", String(params.isActive));
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<PaginatedResponse<CollegeItem>>(`/colleges?${query.toString()}`);
  },
  searchCatalog: (params: { search?: string; limit?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<ApiResponse<CollegeCatalogItem[]>>(
      `/colleges/catalog?${query.toString()}`
    );
  },
  getById: (id: string) =>
    apiRequest<ApiResponse<CollegeDetailsItem>>(`/colleges/${id}`),
  create: (body: CollegeCreatePayload) =>
    apiRequest<ApiResponse<CollegeItem>>("/colleges", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (id: string, body: Partial<CollegeCreatePayload>) =>
    apiRequest<ApiResponse<CollegeItem>>(`/colleges/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  importBulk: (colleges: CollegeInput[]) =>
    apiRequest<
      ApiResponse<{
        totalSubmitted: number;
        insertedCount: number;
        skippedCount: number;
        coursesInserted?: number;
      }>
    >("/colleges/import", {
      method: "POST",
      body: JSON.stringify({ colleges }),
    }),
  remove: (id: string) =>
    apiRequest<ApiResponse<{ deleted: boolean; id: string }>>(`/colleges/${id}`, {
      method: "DELETE",
    }),
  removeAll: () =>
    apiRequest<ApiResponse<{ deletedCount: number }>>("/colleges", {
      method: "DELETE",
    }),
  approve: (id: string, body: { approved: boolean; reason?: string }) =>
    apiRequest<ApiResponse<CollegeItem>>(`/colleges/${id}/approval`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  getMine: () =>
    apiRequest<ApiResponse<CollegeDetailsItem>>("/colleges/me"),
  updateMine: (body: {
    name?: string;
    city?: string;
    state?: string;
    country?: string;
    accreditation?: string | null;
    website?: string | null;
    admissionStartDate?: string | null;
    admissionEndDate?: string | null;
  }) =>
    apiRequest<ApiResponse<CollegeItem>>("/colleges/me", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  listMyBlockedSeats: () =>
    apiRequest<ApiResponse<BlockedSeatItem[]>>("/colleges/me/blocked-seats"),
};

export interface BlockedSeatItem {
  id: string;
  status: "ACTIVE" | "CONVERTED" | "EXPIRED" | "RELEASED";
  expiresAt: string;
  createdAt: string;
  student: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
  };
  consultancy: {
    id: string;
    name: string;
    code: string;
  } | null;
  course: {
    id: string;
    name: string;
    code: string;
    tuitionFee: string | number;
  };
  quota: {
    id: string;
    academicYear: string;
    quotaType: string;
    totalSeats: number;
    availableSeats: number;
  };
}

export interface AcademicsOverview {
  departmentsCount: number;
  coursesCount: number;
  totalSeats: number;
  availableSeats: number;
  heldSeats: number;
  bookedSeats: number;
}

export interface DepartmentItem {
  id: string;
  collegeId: string;
  name: string;
  code: string;
  college: { id: string; name: string; code: string };
  _count?: { courses: number };
}

export interface CourseItem {
  id: string;
  collegeId: string;
  departmentId: string | null;
  name: string;
  code: string;
  degreeType: string;
  durationYears: number;
  intakeCapacity: number;
  tuitionFee: string | number;
  bookingFee: string | number;
  isActive: boolean;
  college: { id: string; name: string; code: string };
  department?: { id: string; name: string; code: string } | null;
  seatQuotas?: Array<{
    id: string;
    academicYear: string;
    quotaType: string;
    totalSeats: number;
    availableSeats: number;
    heldSeats: number;
    bookedSeats: number;
    bookingFee?: string | number | null;
  }>;
}

export interface SeatQuotaItem {
  id: string;
  courseId: string;
  academicYear: string;
  quotaType: "GENERAL" | "MANAGEMENT" | "NRI" | "CONSULTANCY" | "SCHOLARSHIP";
  totalSeats: number;
  availableSeats: number;
  heldSeats: number;
  bookedSeats: number;
  bookingFee?: string | number | null;
  course: {
    id: string;
    name: string;
    code: string;
    college: { id: string; name: string; code: string };
  };
}

export const academicsApi = {
  overview: () => apiRequest<ApiResponse<AcademicsOverview>>("/academics/overview"),
  listDepartments: (
    params: { search?: string; collegeId?: string; page?: number; limit?: number } = {}
  ) => {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.collegeId) query.set("collegeId", params.collegeId);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<PaginatedResponse<DepartmentItem>>(
      `/academics/departments?${query.toString()}`
    );
  },
  createDepartment: (body: { collegeId: string; name: string; code?: string }) =>
    apiRequest<ApiResponse<DepartmentItem>>("/academics/departments", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listCourses: (
    params: { search?: string; collegeId?: string; page?: number; limit?: number } = {}
  ) => {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.collegeId) query.set("collegeId", params.collegeId);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<PaginatedResponse<CourseItem>>(
      `/academics/courses?${query.toString()}`
    );
  },
  createCourse: (body: {
    collegeId: string;
    departmentId?: string;
    name: string;
    code?: string;
    degreeType: string;
    durationYears: number;
    intakeCapacity: number;
    tuitionFee: number;
    bookingFee?: number;
  }) =>
    apiRequest<ApiResponse<CourseItem>>("/academics/courses", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listSeatQuotas: (
    params: {
      search?: string;
      academicYear?: string;
      quotaType?: string;
      page?: number;
      limit?: number;
    } = {}
  ) => {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.academicYear) query.set("academicYear", params.academicYear);
    if (params.quotaType) query.set("quotaType", params.quotaType);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<PaginatedResponse<SeatQuotaItem>>(
      `/academics/seat-quotas?${query.toString()}`
    );
  },
  createSeatQuota: (body: {
    courseId: string;
    academicYear: string;
    quotaType: string;
    totalSeats: number;
    bookingFee?: number | null;
  }) =>
    apiRequest<ApiResponse<SeatQuotaItem>>("/academics/seat-quotas", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateDepartment: (id: string, body: { name?: string; code?: string }) =>
    apiRequest<ApiResponse<DepartmentItem>>(`/academics/departments/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  updateCourse: (
    id: string,
    body: {
      name?: string;
      code?: string;
      degreeType?: string;
      durationYears?: number;
      intakeCapacity?: number;
      tuitionFee?: number;
      bookingFee?: number;
      isActive?: boolean;
    }
  ) =>
    apiRequest<ApiResponse<CourseItem>>(`/academics/courses/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  updateSeatQuota: (
    id: string,
    body: { academicYear?: string; totalSeats?: number; bookingFee?: number | null }
  ) =>
    apiRequest<ApiResponse<SeatQuotaItem>>(`/academics/seat-quotas/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
};

export interface AuditLogEntry {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actor: {
    id: string;
    fullName: string;
    email: string;
    role: UserRole;
  } | null;
}

export const auditLogsApi = {
  list: (
    params: {
      search?: string;
      entityType?: string;
      action?: string;
      page?: number;
      limit?: number;
    } = {}
  ) => {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.entityType) query.set("entityType", params.entityType);
    if (params.action) query.set("action", params.action);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<PaginatedResponse<AuditLogEntry>>(
      `/audit-logs?${query.toString()}`
    );
  },
  subscribeStream: (handlers: {
    onEvents: (logs: AuditLogEntry[]) => void;
    onConnected?: () => void;
    onError?: () => void;
  }): (() => void) => {
    const controller = new AbortController();
    let closed = false;

    const connect = async (retried = false) => {
      if (closed) return;
      const token = tokenStorage.getAccessToken();
      if (!token) {
        handlers.onError?.();
        return;
      }

      try {
        const res = await fetch(`${API_BASE_URL}/audit-logs/stream`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "text/event-stream",
          },
          signal: controller.signal,
        });

        if (res.status === 401 && !retried) {
          const nextToken = await refreshAccessToken();
          if (nextToken && !closed) {
            await connect(true);
            return;
          }
        }

        if (!res.ok || !res.body) {
          handlers.onError?.();
          return;
        }

        handlers.onConnected?.();
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!closed) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            if (!frame.trim() || frame.startsWith(":")) continue;
            let eventName = "message";
            const dataLines: string[] = [];
            for (const line of frame.split("\n")) {
              if (line.startsWith("event:")) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                dataLines.push(line.slice(5).trim());
              }
            }
            if (eventName === "audit" && dataLines.length > 0) {
              try {
                const parsed = JSON.parse(dataLines.join("\n")) as AuditLogEntry[];
                if (Array.isArray(parsed) && parsed.length > 0) {
                  handlers.onEvents(parsed);
                }
              } catch {
                // Ignore malformed SSE payload
              }
            }
          }
        }
      } catch {
        if (!closed) {
          handlers.onError?.();
        }
      }
    };

    void connect();

    return () => {
      closed = true;
      controller.abort();
    };
  },
};

export interface SuperAdminReportData {
  summary: {
    totalColleges: number;
    activeColleges: number;
    pendingColleges: number;
    totalConsultancies: number;
    activeConsultancies: number;
    totalCourses: number;
    totalApplications: number;
    confirmedBookings: number;
    totalRevenue: number;
    totalSeats: number;
    availableSeats: number;
    heldSeats: number;
    bookedSeats: number;
    utilizationRate: number;
  };
  colleges: Array<{
    id: string;
    name: string;
    code: string;
    city: string;
    state: string;
    isActive: boolean;
    coursesCount: number;
    applicationsCount: number;
    totalSeats: number;
    availableSeats: number;
    heldSeats: number;
    bookedSeats: number;
    fillRate: number;
  }>;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CollegeAdminReportData {
  college: { id: string; name: string; code: string } | null;
  summary: {
    totalRevenue: number;
    transactionsCount: number;
    applicationsCount: number;
    confirmedBookingsCount: number;
    totalSeats: number;
    availableSeats: number;
    heldSeats: number;
    bookedSeats: number;
    seatFillRate: number;
    bookingConversionRate: number;
  };
  courses: Array<{
    id: string;
    name: string;
    code: string;
    degreeType: string;
    intakeCapacity: number;
    tuitionFee: number;
    bookingFee: number;
    isActive: boolean;
    totalSeats: number;
    availableSeats: number;
    heldSeats: number;
    bookedSeats: number;
    applicationsCount: number;
    fillRate: number;
  }>;
  payments: Array<{
    id: string;
    bookingCode: string;
    courseName: string;
    studentName: string;
    studentEmail: string;
    amount: number;
    currency: string;
    razorpayOrderId: string;
    status: string;
    paidAt: string;
  }>;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ConsultancyReportData {
  consultancy: { id: string; name: string; code: string } | null;
  summary: {
    submittedApplications: number;
    confirmedBookings: number;
    totalBookings: number;
    activeHolds: number;
    activeStaffCounselors: number;
    conversionRate: number;
  };
  activities: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    actorName: string;
    actorRole: string;
    createdAt: string;
  }>;
  recentApplications: Array<{
    id: string;
    applicationNumber: string;
    studentName: string;
    collegeName: string;
    courseName: string;
    status: string;
    createdAt: string;
  }>;
}

export const reportsApi = {
  getSuperAdmin: (
    params: { search?: string; isActive?: boolean; page?: number; limit?: number } = {}
  ) => {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.isActive !== undefined) query.set("isActive", String(params.isActive));
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<ApiResponse<SuperAdminReportData>>(
      `/reports/super-admin?${query.toString()}`
    );
  },
  getCollegeAdmin: (params: { page?: number; limit?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<ApiResponse<CollegeAdminReportData>>(
      `/reports/college-admin?${query.toString()}`
    );
  },
  getConsultancy: () =>
    apiRequest<ApiResponse<ConsultancyReportData>>("/reports/consultancy"),
};

export interface SeatBookingRecord {
  id: string;
  bookingCode: string;
  status: "PENDING_PAYMENT" | "CONFIRMED" | "CANCELLED" | "REFUNDED";
  bookedAt: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  student: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
  };
  consultancy: { id: string; name: string; code: string } | null;
  college: { id: string; name: string; code: string };
  course: { id: string; name: string; code: string };
  academicYear: string;
  quotaType: string;
  amount: number;
  paymentStatus: string | null;
}

export interface SeatBookingListResponse {
  summary: {
    totalBookings: number;
    confirmedCount: number;
    pendingPaymentCount: number;
    cancelledCount: number;
    activeHoldsCount: number;
  };
  items: SeatBookingRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface SeatHoldRecord {
  id: string;
  status: "ACTIVE" | "CONVERTED" | "EXPIRED" | "RELEASED";
  expiresAt: string;
  createdAt: string;
  student: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
  };
  consultancy: { id: string; name: string; code: string } | null;
  college: { id: string; name: string; code: string };
  course: { id: string; name: string; code: string; bookingFee: number };
  academicYear: string;
  quotaType: string;
}

export const bookingsApi = {
  list: (
    params: { search?: string; status?: string; page?: number; limit?: number } = {}
  ) => {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.status) query.set("status", params.status);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<ApiResponse<SeatBookingListResponse>>(
      `/bookings?${query.toString()}`
    );
  },
  listHolds: (
    params: { search?: string; status?: string; page?: number; limit?: number } = {}
  ) => {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.status) query.set("status", params.status);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<PaginatedResponse<SeatHoldRecord>>(
      `/bookings/holds?${query.toString()}`
    );
  },
};

export interface FollowUpNoteItem {
  id: string;
  note: string;
  authorName: string;
  createdAt: string;
}

export interface ApplicationItem {
  id: string;
  applicationNumber: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentPhone: string | null;
  collegeId: string;
  collegeName: string;
  courseId: string;
  courseName: string;
  consultancyId: string | null;
  consultancyName: string | null;
  assignedStaffId: string | null;
  assignedStaffUserId: string | null;
  assignedStaffName: string | null;
  bookingId: string;
  bookingCode: string;
  bookingStatus: string;
  status:
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "ENROLLED"
  | "WITHDRAWN";
  remarks: string | null;
  submittedAt: string;
  lastFollowUpAt: string | null;
  createdAt: string;
  notes: FollowUpNoteItem[];
}

export interface ApplicationListResponse {
  summary: {
    totalApplications: number;
    underReviewCount: number;
    approvedCount: number;
    distinctStudentsCount: number;
  };
  items: ApplicationItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export const applicationsApi = {
  list: (
    params: {
      search?: string;
      status?: string;
      source?: "DIRECT" | "CONSULTANCY";
      page?: number;
      limit?: number;
    } = {}
  ) => {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.status) query.set("status", params.status);
    if (params.source) query.set("source", params.source);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<ApiResponse<ApplicationListResponse>>(
      `/applications?${query.toString()}`
    );
  },
  decide: (
    id: string,
    body: {
      status: "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "ENROLLED";
      remarks?: string;
    }
  ) =>
    apiRequest<
      ApiResponse<{
        id: string;
        applicationNumber: string;
        status: string;
        remarks: string | null;
      }>
    >(`/applications/${id}/decision`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  assignCounselor: (id: string, body: { staffUserId: string }) =>
    apiRequest<
      ApiResponse<{
        id: string;
        assignedStaffId: string | null;
        assignedStaffUserId: string | null;
        assignedStaffName: string | null;
      }>
    >(`/applications/${id}/assign`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  addNote: (id: string, body: { note: string }) =>
    apiRequest<ApiResponse<FollowUpNoteItem>>(`/applications/${id}/notes`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
};

export interface PaymentItem {
  id: string;
  bookingCode: string;
  studentName: string;
  studentEmail: string;
  collegeName: string;
  courseName: string;
  amount: number;
  currency: string;
  status:
  | "CREATED"
  | "AUTHORIZED"
  | "CAPTURED"
  | "FAILED"
  | "REFUNDED"
  | "PARTIALLY_REFUNDED";
  razorpayOrderId: string;
  paidAt: string;
}

export interface PaymentListResponse {
  summary: {
    totalAmount: number;
    capturedAmount: number;
    pendingCount: number;
  };
  items: PaymentItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export const paymentsApi = {
  list: (
    params: { search?: string; status?: string; page?: number; limit?: number } = {}
  ) => {
    const query = new URLSearchParams();
    if (params.search) query.set("search", params.search);
    if (params.status) query.set("status", params.status);
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    return apiRequest<ApiResponse<PaymentListResponse>>(
      `/payments?${query.toString()}`
    );
  },
};

export interface NotificationItem {
  id: string;
  channel: "EMAIL" | "SMS" | "IN_APP";
  title: string;
  message: string;
  status: "QUEUED" | "SENT" | "FAILED";
  read: boolean;
  readAt: string | null;
  createdAt: string;
}

export const notificationsApi = {
  list: () => apiRequest<ApiResponse<NotificationItem[]>>("/notifications"),
  markAllRead: () =>
    apiRequest<ApiResponse<{ updatedCount: number }>>("/notifications/read-all", {
      method: "PATCH",
    }),
  markRead: (id: string) =>
    apiRequest<ApiResponse<{ id: string; read: boolean; readAt: string | null }>>(
      `/notifications/${id}/read`,
      { method: "PATCH" }
    ),
};

