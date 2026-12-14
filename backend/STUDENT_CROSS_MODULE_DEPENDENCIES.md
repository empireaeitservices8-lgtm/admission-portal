# Student-Side Backend – Shared Approvals & Cross-Module Dependencies

This document details every pending shared-file approval and cross-module dependency required for full production readiness.

---

## 1. Completed Shared Synchronizations
- **`backend/src/routes/index.ts`**: Mounted `studentRoutes` at `/api/v1/student`.
- **TiDB Database Synced:** `students`, `colleges` (including `locationMapUrl`, `managementType`, `district`, `facilities`, `officialPhone`, `officialEmail`, etc.), `courses` (`description`), `seat_quotas` (`bookingFee`, `RESERVED` quota enum), `saved_colleges`, and `users` (`email` & `passwordHash` nullable).

---

## 2. Shared Files Status (Completed vs. Pending)

### 2.1 Automatic Seat Expiry Scheduler Hook (`backend/src/server.ts`) — **Wired & Gated Pending Inventory Fixes**
- **Updated File:** [server.ts](file:///c:/Projects/admission-portal/backend/src/server.ts)
- **Status:** Lifecycle hooks (`startStudentExpiryScheduler`, `stopStudentExpiryScheduler`) are integrated in `startServer()` and `shutdown()`, **kept disabled by default** (`process.env.ENABLE_STUDENT_EXPIRY_SCHEDULER === "true"`) until shared concurrency issues in `booking.service.ts` and `academic.service.ts` (Section 3.1 below) are resolved.
- **How to Activate Once Safe:** Set `ENABLE_STUDENT_EXPIRY_SCHEDULER=true` in deployment environment after verifying Section 3.1 fixes.

### 2.2 Binary PDF Receipt Library (`backend/package.json` & `package-lock.json`) — **Completed**
- **Installed Packages:** `pdfkit` and `@types/pdfkit`.
- **Implementation:** `GET /api/v1/student/bookings/:bookingId/receipt?format=pdf` streams `application/pdf` in memory cleanly for `CONFIRMED` + `CAPTURED` bookings.

---

## 3. Cross-Module Dependencies for Other Developers

### 3.1 Shared Seat Inventory Concurrency Gaps (**Blocks Production Readiness**)
1. **Shared Booking Service (`backend/src/services/booking.service.ts`)**
   - **Developer:** Bookings Backend Developer
   - **Affected Lines:** `blockSeatForStudent` inline hold cleanup (`lines 488–512`) and `cancelMyBooking` (`lines 639–667`).
   - **Existing Problem:**
     - `lines 488–512` query overdue holds and increment `availableSeats` by `expiredHolds.length` without verifying per-hold `updateMany` row counts; two concurrent `blockSeatForStudent` or expiry runs can double-restore seats under `READ COMMITTED`.
     - `cancelMyBooking` reads `booking.status === BookingStatus.PENDING_PAYMENT` outside an atomic conditional `updateMany({ where: { id, status: PENDING_PAYMENT } })`, allowing concurrent cancel requests to restore inventory twice.
   - **Required Fix & Acceptance Criteria:** Perform conditional `updateMany` (`where: { id, status: ... }` checking `count === 1`) before incrementing `availableSeats` / decrementing `heldSeats`, and execute concurrent two-request cancellation + expiry tests confirming `availableSeats` increases once.

2. **Shared Academic Seat Quota Service (`backend/src/services/academic.service.ts`)**
   - **Developer:** College / Academic Backend Developer
   - **Affected Function:** `updateSeatQuota` (`lines 409–450`).
   - **Existing Problem:** Recomputes `nextAvailable = Math.max(0, nextTotal - existing.bookedSeats - existing.heldSeats)` outside a transaction and performs an unversioned write (`availableSeats: nextAvailable`) without checking `version`. If a Student reservation decrements `availableSeats` concurrently, `updateSeatQuota` overwrites that active hold.
   - **Required Fix & Acceptance Criteria:** Wrap in `prisma.$transaction`, enforce optimistic lock (`where: { id, version: existing.version }`), and increment `version: { increment: 1 }`.

### 3.2 College Admin CRUD Extensions (`backend/src/services/college.service.ts` & Validators/UI)
- **Developer:** College Admin Developer
- **Existing Problem:** Newly synced `colleges` columns (`description`, `managementType`, `district`, `address`, `pincode`, `locationMapUrl`, `affiliatedUniversity`, `approvalInfo`, `facilities`, `officialPhone`, `officialEmail`) are not yet populated by College Create/Update endpoints, so Student endpoints return `null` / `[]` for unpopulated colleges.
- **Required Change:** Accept and persist those fields in College Admin validators/services (accepting standard & shortened `locationMapUrl` Google Maps links; **no** college images or coordinates required).
- **Blocks Student Functionality?** Does not crash APIs (`null`/`[]` handled safely), but limits College Discovery filters (`managementType`, `district`) and College Details richness until populated.

### 3.3 Course Management Extensions (`backend/src/services/academic.service.ts`)
- **Developer:** Course Management Developer
- **Required Change:** Expose optional `Course.description` in Course create/update APIs while preserving `durationYears`, `tuitionFee`, `bookingFee`, and `Department` links.

### 3.4 Seat Quota Management (`backend/src/services/academic.service.ts` & Seat UI)
- **Developer:** Seat Management / Admin Developer
- **Required Change:** Support optional `SeatQuota.bookingFee` and `QuotaType.RESERVED` category creation/eligibility rules in quota management APIs (Student APIs already prioritize `SeatQuota.bookingFee`, falling back to `Course.bookingFee`, and preserve explicit `0` fees).

### 3.5 Super Admin & Web Frontend Enum Compatibility
- **Developer:** Super Admin / Web Frontend Developer
- **Affected Files:** [api-client.ts](file:///c:/Projects/admission-portal/frontend/src/lib/api-client.ts#L553), [mock-admin-data.ts](file:///c:/Projects/admission-portal/frontend/src/data/mock-admin-data.ts#L56)
- **Required Change:** Extend client-side `quotaType` union to include `"RESERVED"` and display newly synced College/Course/SeatQuota fields.

### 3.6 Cross-Module Notification Triggers
- **Developers:** College Admin & Super Admin Backend Developers
- **Required Change:** Call `createStudentNotification(...)` from [studentNotification.service.ts](file:///c:/Projects/admission-portal/backend/src/services/studentNotification.service.ts) on:
  - New seats added (`NEW_SEATS_AVAILABLE`)
  - New matching college / admission opened (`NEW_COLLEGES_MATCHING_PREFERENCES` / `ADMISSION_UPDATE`)
  - Student document/profile verified (`PROFILE_VERIFIED`)

### 3.7 Isolated Test Database Provisioning (**Blocks Live DB Integration Suite**)
- **Current Blocker:** Shared TiDB has `colleges: 1, courses: 0, quotas: 0, bookings: 0, students: 0` (no student test fixture) and is shared with active developers.
- **Required Setup:** Provision an isolated dev/test MySQL/TiDB database URL for `npm run test:integration` so live HTTP tests (concurrent last-seat lock, TiDB transactions, `saved_colleges`, mobile OTP registration) run safely without polluting shared data.
