export type UserRole =
  | "SUPER_ADMIN"
  | "COLLEGE_ADMIN"
  | "CONSULTANCY_ADMIN"
  | "CONSULTANCY_STAFF"
  | "STUDENT";

export interface AuthUser {
  id: string;
  email: string;
  phone: string | null;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  college?: { id: string; name: string; code: string } | null;
  managedColleges?: Array<{ id: string; name: string; code: string }>;
  consultancy?: { id: string; name: string; code: string; isActive: boolean } | null;
  designation?: string | null;
  studentId?: string | null;
}

export interface AuthSessionResponse {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  code?: string;
  details?: Array<{ path: string; message: string }>;
}

export interface PaginatedResponse<T> {
  success: boolean;
  message: string;
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

