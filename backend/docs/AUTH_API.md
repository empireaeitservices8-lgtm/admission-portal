# SeatBlock Authentication & User Management API

Base URL: `http://localhost:4000/api/v1`

## 1. Setup

1. Configure `backend/.env` (see `backend/.env.example`):
   - `DATABASE_URL` (TiDB Cloud MySQL connection string with `?sslaccept=strict`)
   - `REDIS_URL` (optional; falls back gracefully if Redis is unavailable)
   - `JWT_SECRET` (at least 32 characters)
2. Install dependencies & push schema:
   ```bash
   cd backend
   npm install
   npx prisma generate
   npx prisma db push
   npm run seed:super-admin
   ```
3. Run development server:
   ```bash
   npm run dev
   ```
4. Run tests:
   ```bash
   npm test
   npm run test:integration
   ```

## 2. Authentication Endpoints

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register/student` | Public | Register a new student account |
| `POST` | `/auth/register/consultancy` | Public | Register consultancy representative (pending Super Admin approval) |
| `POST` | `/auth/login` | Public | Unified login for any active role |
| `POST` | `/auth/super-admin/login` | Public | Super Admin portal login |
| `POST` | `/auth/college-admin/login` | Public | College Admin portal login |
| `POST` | `/auth/consultancy/login` | Public | Consultancy Admin portal login |
| `POST` | `/auth/staff/login` | Public | Consultancy Staff portal login |
| `POST` | `/auth/student/otp/request` | Public | Request 6-digit OTP for student login (email or phone) |
| `POST` | `/auth/student/otp/verify` | Public | Verify 6-digit OTP and issue JWT access/refresh tokens |
| `POST` | `/auth/refresh` | Public | Rotate refresh token and issue new token pair |
| `POST` | `/auth/logout` | Authenticated | Revoke refresh token & blacklist access token |
| `POST` | `/auth/forgot-password` | Public | Request password reset token |
| `POST` | `/auth/reset-password` | Public | Reset password using token |
| `POST` | `/auth/change-password` | Authenticated | Change password while logged in |
| `GET` | `/auth/me` | Authenticated | Get current user profile and scope |
| `PATCH` | `/auth/me` | Authenticated | Update current user profile |

## 3. User & Consultancy Management Endpoints

| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/users` | `SUPER_ADMIN`, `COLLEGE_ADMIN`, `CONSULTANCY_ADMIN` | List users scoped to caller's authority |
| `GET` | `/users/:id` | Self, `SUPER_ADMIN`, `CONSULTANCY_ADMIN` | Get user details |
| `PATCH` | `/users/:id/status` | `SUPER_ADMIN`, `CONSULTANCY_ADMIN` | Activate or deactivate user (Consultancy Admin scoped to own staff) |
| `POST` | `/users/college-admins` | `SUPER_ADMIN` | Provision a College Admin |
| `POST` | `/users/consultancy-staff` | `CONSULTANCY_ADMIN` | Invite/create Consultancy Staff |
| `GET` | `/users/consultancies` | `SUPER_ADMIN` | List consultancies (filterable by `isActive`) |
| `PATCH` | `/users/consultancies/:consultancyId/approval` | `SUPER_ADMIN` | Approve or reject pending consultancy |

