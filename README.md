# SeatBlock — College Admission & Seat Booking Platform

Member 1 deliverables: Authentication & User Management backend (Express.js + TypeScript + Prisma + TiDB Cloud + Redis) and Administrative Dashboard UI (Next.js + TypeScript + Tailwind CSS + Lucide React).

## Project Structure

- `backend/` — Express.js API server, Prisma schema (`User`, `Role`, `RefreshToken`, `PasswordResetToken`, and coordinated SeatBlock models), unit & integration tests, Postman collection, and API documentation.
- `frontend/` — Next.js App Router frontend with 17 reusable UI components, centralized API client with automatic refresh token rotation, role-protected routing, and all four administrative dashboards (Super Admin, College Admin, Consultancy Admin, Consultancy Staff).

## Setup Instructions

### 1. Backend

```bash
cd backend
cp .env.example .env
# Update DATABASE_URL (TiDB Cloud with ?sslaccept=strict) and JWT_SECRET
npm install
npx prisma generate
npx prisma db push
npm run seed:super-admin
npm run dev
```

Run backend tests:
```bash
npm test
npm run test:integration
```

### 2. Frontend

```bash
cd frontend
cp .env.example .env.local
# Ensure NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
npm install
npm run dev
```

Open `http://localhost:3000` in your browser to access the administrative portal hub.

