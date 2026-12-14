import type { UserRole } from "@prisma/client";

export interface JwtAccessPayload {
  sub: string;
  email: string | null;
  role: UserRole;
  jti: string;
  type: "access";
  iat?: number;
  exp?: number;
}

export interface JwtRefreshPayload {
  sub: string;
  jti: string;
  type: "refresh";
  iat?: number;
  exp?: number;
}

export interface JwtStudentRegistrationPayload {
  phone: string;
  purpose: "student_registration";
  jti: string;
  type: "registration";
  iat?: number;
  exp?: number;
}

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  fullName: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  emailVerified: boolean;
  tokenJti: string;
  tokenExp?: number;
  collegeIds: string[];
  consultancyId: string | null;
  studentId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      registrationPhone?: string;
    }
  }
}

