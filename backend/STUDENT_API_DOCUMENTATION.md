# Student-Side Backend API Documentation (Flutter Handover)

**Base URL:** `/api/v1/student` *(Mounted in `backend/src/routes/index.ts`)*  
**Authentication Header:** `Authorization: Bearer <accessToken>` (JWT issued by `/api/v1/auth/*`, role `STUDENT`).  
**Payment Gateway Status:** **DEFERRED** (Payment Summary is live; Payment Order creation, Checkout, Verification, Webhooks, and Refunds remain deferred.)  
**Database Integration Status:** All tables (`users`, `students`, `colleges`, `courses`, `seat_quotas`, `saved_colleges`) are synchronized on TiDB Cloud. All 28 endpoints are verified via TypeScript build and mocked-DB unit + local Express HTTP tests; **live TiDB HTTP endpoint testing** remains blocked until an isolated test database & student fixture are provisioned.

---

## Existing Authentication Reference (Preserved – Do Not Duplicate)

| Step | Method & Path | Purpose | Status |
|---|---|---|---|
| Request Mobile OTP | `POST /api/v1/auth/otp/request` | Sends OTP for mobile number | Existing (Untouched) |
| Verify Mobile OTP | `POST /api/v1/auth/otp/verify` | Logs in existing student or returns `USER_NOT_FOUND` for registration | Existing (Untouched) |
| Register Student | `POST /api/v1/auth/register/student` | Registers student (`phone` required, `email` & `password` optional) and returns tokens | Existing (Untouched) |
| Get / Edit Profile | `GET / PATCH /api/v1/auth/me` | Reads or updates `fullName`, `phone`, `email`, `state`, `district`, `preferredCourse` | Existing (Untouched) |

---

## Complete Flutter Screen-to-API Mapping (18 Screens)

| # | Figma / App Screen | Primary Endpoint(s) | Status |
|---|---|---|---|
| 1 | **Student Login** | `POST /api/v1/auth/otp/request`, `POST /api/v1/auth/otp/verify` | Existing (Untouched) |
| 2 | **Student Registration** | `POST /api/v1/auth/register/student` | Existing (Untouched) |
| 3 | **Home Dashboard** | `GET /api/v1/student/dashboard`, `GET /api/v1/student/notifications/unread-count` | Implemented (Mocked-DB HTTP tested) |
| 4 | **Admission Started** | `GET /api/v1/student/colleges?admissionOpen=true&state=...&district=...` | Implemented (Mocked-DB HTTP tested) |
| 5 | **Preferred Course Colleges** | `GET /api/v1/student/colleges?courseName=...&state=...&district=...` | Implemented (Mocked-DB HTTP tested) |
| 6 | **NRI Seats** | `GET /api/v1/student/colleges?quotaType=NRI&hasAvailableSeats=true&admissionOpen=true` | Implemented (Mocked-DB HTTP tested) |
| 7 | **All Colleges** | `GET /api/v1/student/colleges` (search, filters, `managementType`, sort, pagination) | Implemented (Mocked-DB HTTP tested) |
| 8 | **College Details** | `GET /api/v1/student/colleges/:collegeId`, `GET /api/v1/student/colleges/:collegeId/courses` | Implemented (Mocked-DB HTTP tested) |
| 9 | **Available Seats** | `GET /api/v1/student/colleges/:collegeId/courses/:courseId/seats` | Implemented (Mocked-DB HTTP tested) |
| 10 | **Seat Blocked (Timer)** | `POST /api/v1/student/bookings/block`, `GET /api/v1/student/bookings/active-reservations`, `POST /api/v1/student/bookings/:bookingId/release` | Implemented (Mocked-DB HTTP tested) |
| 11 | **Payment Summary** | `GET /api/v1/student/bookings/:bookingId/payment-summary` (`POST /payment/order` & `/payment/verify` **DEFERRED**) | Summary Live; Gateway **Deferred** |
| 12 | **Booking Confirmed** | `GET /api/v1/student/bookings/:bookingId/confirmation` | **Deferred** for live payments (fixture-tested) |
| 13 | **My Bookings** | `GET /api/v1/student/bookings?tab=active\|past` | Implemented (Mocked-DB HTTP tested) |
| 14 | **Booking Details** | `GET /api/v1/student/bookings/:bookingId` | Implemented (Mocked-DB HTTP tested) |
| 15 | **Saved Colleges** | `GET / POST /api/v1/student/saved-colleges`, `DELETE /api/v1/student/saved-colleges/:collegeId` | Implemented (Mocked-DB HTTP tested) |
| 16 | **Notifications** | `GET /api/v1/student/notifications`, `PATCH /notifications/:notificationId/read`, `PATCH /notifications/read-all` | Implemented (Mocked-DB HTTP tested) |
| 17 | **My Profile** | `GET /api/v1/auth/me` + `GET /api/v1/student/profile/statistics` | Implemented (Mocked-DB HTTP tested) |
| 18 | **Edit Profile** | `PATCH /api/v1/auth/me`, `GET / PATCH /api/v1/student/preferences` | Existing Profile Untouched; Preferences Implemented |

---

## Flutter Integration Rules & Edge-Case Behavior

1. **Server-Side Reservation Countdown & App Restart:** Do not hardcode a 15-minute client countdown. On every hold response (`POST /bookings/block`, `GET /bookings/active-reservations`, `GET /bookings/:bookingId`, `GET /payment-summary`), use `expiresAt` (ISO-8601 UTC) and `serverTime` (offset-corrected on the client) or call `GET /api/v1/student/bookings/active-reservations` when the app resumes.
2. **Expired Reservations:** Expired holds are returned in `GET /bookings?tab=past` with `displayStatus: "EXPIRED"` and rejected from payment (`409 RESERVATION_EXPIRED_OR_INACTIVE`).
3. **Booking Conflicts:** Two concurrent requests for the last seat resolve atomically; the loser receives HTTP `409` (`SEAT_UNAVAILABLE`). Refresh `/seats` and prompt category re-selection.
4. **Google Maps Location URL (`locationMapUrl`) & Nearest Sorting Fallback:** Colleges store `locationMapUrl` (`string | null`, e.g., `https://maps.app.goo.gl/...`) instead of numeric coordinates. Open non-null URLs via `url_launcher`. `distanceKm` is always `null`; `sortBy=nearest` deterministically falls back to alphabetical sorting by `collegeName` and discloses this in `message`.
5. **Nullable College Metadata:** Fields not yet populated by College Admin (`description`, `managementType`, `district`, `address`, `pincode`, `locationMapUrl`, `affiliatedUniversity`, `approvalInfo`, `officialPhone`, `officialEmail`) return `null`; `facilities` returns `string[]` (empty array `[]` when unset).
6. **Payment Unavailable State:** Check `paymentSupported` / `onlinePaymentAvailable` (`false` while gateway is deferred). Do not treat `POST /payment/order` or `/payment/verify` errors (`503 PAYMENT_GATEWAY_NOT_CONFIGURED`) as confirmation.
7. **Receipts (JSON + Downloadable PDF):** `GET /bookings/:bookingId/receipt` returns structured JSON by default (`bookingStatus`, `pdfAvailable: true`) and streams a downloadable PDF (`Content-Type: application/pdf`, `Content-Disposition: attachment; filename="SeatBlock-Receipt-<bookingCode>.pdf"`) when `?format=pdf` is passed. Only `CONFIRMED` bookings with `CAPTURED` payment can download receipts (`409 RECEIPT_NOT_AVAILABLE` otherwise).

---

## Standard Envelopes & Pagination

- **Success:** `{ "success": true, "message": "...", "data": ... }`
- **Paginated (`GET /colleges`, `GET /courses`, `GET /saved-colleges`):**
```json
{
  "success": true,
  "message": "...",
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 24,
    "totalPages": 3,
    "hasNextPage": true
  }
}
```
- **Error:** `{ "success": false, "code": "ERROR_CODE", "message": "Human-readable reason" }`

---

## Endpoint Inventory (28 Routes Under `/api/v1/student`)

### 1. Dashboard & Preferences
- **`GET /api/v1/student/dashboard`** *(Auth: `STUDENT`)*
  - Query: `state?: string`, `district?: string` *(browsing override; does not overwrite saved profile)*
  - Response `data`: `{ student: { id, userId, name, initials, profileImageUrl }, location: { state, district }, preferredCourse: { id, name } | null, preferredCategory: string | null, cards: { admissionStarted: { collegeCount }, preferredCourse: { collegeCount }, nriSeats: { collegeCount } }, unreadNotificationCount: number }`
- **`GET /api/v1/student/states`** → `Array<{ id: string, name: string }>`
- **`GET /api/v1/student/districts`** *(Query: `state?`, `stateId?`)* → `Array<{ id: string, name: string, state: string }>`
- **`GET /api/v1/student/courses`** *(Query: `search?`, `state?`, `district?`, `page=1`, `limit=50`)* → Paginated courses with college & available seat counts
- **`GET /api/v1/student/preferences`** & **`PATCH /api/v1/student/preferences`** *(Body: `{ state?, district?, preferredCourse?, category? }`)*
- **`GET /api/v1/student/profile/statistics`** → `{ student, statistics: { totalBookings, activeBookings, pastBookings, activeTemporaryHolds, savedColleges, unreadNotifications }, preferences }`

### 2. College, Course & Seat Discovery (Read-Only)
- **`GET /api/v1/student/colleges`**
  - Query: `search`, `state`, `stateId`, `district`, `districtId`, `courseId`, `courseName`, `managementType` (`GOVERNMENT | PRIVATE | AIDED | SELF_FINANCING`), `admissionOpen` (`"true"|"false"`), `quotaType` (`GENERAL | MANAGEMENT | NRI | SCHOLARSHIP | RESERVED`), `seatCategoryId`, `hasAvailableSeats` (`"true"|"false"`), `sortBy` (`nearest | name_asc | name_desc | available_seats | fee_asc | fee_desc`), `sortOrder` (`asc | desc`), `page=1`, `limit=10` (max `50`)
  - Item Fields: `collegeId`, `collegeName`, `collegeCode`, `managementType`, `affiliatedUniversity`, `locationMapUrl`, `location: { state, district, city, country, address, pincode }`, `distanceKm: null`, `distanceSortingAvailable: false`, `admissionOpen`, `academicYear`, `course`, `courses[]`, `requiresCourseSelection`, `courseCount`, `availableSeats`, `minAnnualFee`, `canBook`, `isSaved`
- **`GET /api/v1/student/colleges/:collegeId`** *(Query: `courseId?`)*
  - Returns `college` *(all metadata fields + `departments` + `locationMapUrl`)*, `selectedCourse`, `courses[]`, `facilities: string[]`, `contact: { officialPhone, officialEmail, website, address }`, `studentContext: { isSaved, canBook, requiresCourseSelection }`
- **`GET /api/v1/student/colleges/:collegeId/courses`**
  - Returns `courseId`, `collegeId`, `departmentId`, `departmentName`, `department`, `courseName`, `courseCode`, `degreeType`, `description`, `durationYears`, `durationMonths`, `intakeCapacity`, `tuitionFee`, `annualFee`, `bookingFee`, `academicYear`, `availableCategories[]`, `totalSeats`, `availableSeats`, `canBook`
- **`GET /api/v1/student/colleges/:collegeId/courses/:courseId/seats`** *(Query: `academicYear?`)*
  - Returns `categories[]` (excluding `CONSULTANCY`): `seatQuotaId`, `categoryId`, `quotaType`, `categoryName` (`General Merit | Management | NRI | Scholarship | Reserved`), `academicYear`, `totalSeats`, `availableSeats`, `heldSeats`, `bookedSeats`, `bookingFee` *(priority: `SeatQuota.bookingFee` → `Course.bookingFee`, preserving explicit `0`)*, `convenienceFee` (`20` if `bookingFee > 0` else `0`), `totalAmount`, `feeSource` (`QUOTA | COURSE`), `currency: "INR"`, `status` (`AVAILABLE | LIMITED | FULL | CLOSED`), `isFull`, `eligible`, `canBook`

### 3. Seat Blocking, Active Reservations & Bookings
- **`POST /api/v1/student/bookings/block`**
  - Body: `{ seatQuotaId?: string, collegeId?: string, courseId?: string, categoryId?: string, quotaType?: QuotaType, academicYear?: string, idempotencyKey?: string }`
  - Success `201 Created` (`200 OK` on idempotent replay). Errors: `400`, `403 QUOTA_NOT_ELIGIBLE`, `404 SEAT_QUOTA_NOT_FOUND`, `409 SEAT_UNAVAILABLE / DUPLICATE_RESERVATION / ADMISSION_CLOSED`.
- **`GET /api/v1/student/bookings/active-reservations`**
  - Returns `{ serverTime, paymentSupported: false, reservations: [...] }`.
- **`GET /api/v1/student/bookings`** *(Query: `tab=active|past`, `status?`, `page=1`, `limit=10`)*
  - Returns `{ counts: { active, past, total }, items, pagination }`.
- **`GET /api/v1/student/bookings/:bookingId`**
  - Returns summary + `locationMapUrl` + `collegeContact` + `payment` + real DB `timeline[]` (`SEAT_BLOCKED`, `PAYMENT_PENDING`, `PAYMENT_SUCCESSFUL`, `SEAT_CONFIRMED`, `SEAT_EXPIRED`, `SEAT_RELEASED`, `BOOKING_CANCELLED`).
- **`POST /api/v1/student/bookings/:bookingId/release`**
  - Atomically releases unpaid reservation and restores `1` seat (`409 CONFIRMED_BOOKING_CANNOT_BE_RELEASED` on paid bookings).

### 4. Payments (Deferred) & Receipts
- **`GET /api/v1/student/bookings/:bookingId/payment-summary`** – **Active** (`onlinePaymentAvailable: false`, fee snapshot from reservation creation).
- **`POST /api/v1/student/bookings/:bookingId/payment/order`** – **DEFERRED** (`503 PAYMENT_GATEWAY_NOT_CONFIGURED`: `"Online payment is currently unavailable."`).
- **`POST /api/v1/student/bookings/:bookingId/payment/verify`** – **DEFERRED** (`503 PAYMENT_GATEWAY_NOT_CONFIGURED`).
- **`GET /api/v1/student/bookings/:bookingId/confirmation`** – **DEFERRED** until live payment (`409 BOOKING_NOT_CONFIRMED` for unpaid holds; fixture-tested).
- **`GET /api/v1/student/bookings/:bookingId/receipt`** *(Query: `format=json|pdf`)* – Returns structured JSON receipt (`format=json` / default) or downloadable PDF (`format=pdf`, `Content-Type: application/pdf`) strictly for verified `CONFIRMED` + `CAPTURED` bookings. (`409 RECEIPT_NOT_AVAILABLE` for unpaid/cancelled holds).

### 5. Saved Colleges & Notifications
- **`GET /api/v1/student/saved-colleges`** *(Query: `page=1`, `limit=20`)*
- **`POST /api/v1/student/saved-colleges`** *(Body: `{ "collegeId": "..." }`)*
- **`DELETE /api/v1/student/saved-colleges/:collegeId`**
- **`GET /api/v1/student/notifications`** *(Query: `isRead?`, `type?`, `page=1`, `limit=20`)*
- **`GET /api/v1/student/notifications/unread-count`**
- **`PATCH /api/v1/student/notifications/:notificationId/read`**
- **`PATCH /api/v1/student/notifications/read-all`**
