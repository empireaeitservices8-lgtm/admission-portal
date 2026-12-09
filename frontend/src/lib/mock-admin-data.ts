export interface CollegeRecord {
  id: string;
  name: string;
  code: string;
  city: string;
  state: string;
  country: string;
  accreditation: string;
  website: string;
  adminName: string;
  adminEmail: string;
  isActive: boolean;
  totalSeats: number;
  bookedSeats: number;
}

export interface DepartmentRecord {
  id: string;
  collegeId: string;
  collegeName: string;
  name: string;
  code: string;
  coursesCount: number;
}

export interface CourseRecord {
  id: string;
  collegeId: string;
  collegeName: string;
  departmentName: string;
  name: string;
  code: string;
  degreeType: string;
  durationYears: number;
  intakeCapacity: number;
  tuitionFee: number;
  bookingFee: number;
  isActive: boolean;
}

export interface AdmissionCycleRecord {
  id: string;
  academicYear: string;
  name: string;
  startDate: string;
  endDate: string;
  status: "ACTIVE" | "UPCOMING" | "CLOSED";
  openCourses: number;
}

export interface SeatInventoryRecord {
  id: string;
  collegeName: string;
  courseName: string;
  academicYear: string;
  quotaType: "GENERAL" | "MANAGEMENT" | "NRI" | "CONSULTANCY" | "SCHOLARSHIP";
  totalSeats: number;
  availableSeats: number;
  heldSeats: number;
  bookedSeats: number;
}

export interface ApplicationRecord {
  id: string;
  applicationNumber: string;
  studentName: string;
  studentEmail: string;
  collegeId: string;
  collegeName: string;
  courseName: string;
  consultancyName: string | null;
  assignedStaffName: string | null;
  status: "DRAFT" | "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "ENROLLED";
  submittedAt: string;
  remarks?: string;
}

export interface BookingRecord {
  id: string;
  bookingCode: string;
  studentName: string;
  collegeId: string;
  collegeName: string;
  courseName: string;
  quotaType: string;
  amount: number;
  status: "PENDING_PAYMENT" | "CONFIRMED" | "CANCELLED" | "REFUNDED";
  bookedAt: string;
}

export interface PaymentRecord {
  id: string;
  bookingCode: string;
  studentName: string;
  collegeName: string;
  amount: number;
  status: "CREATED" | "AUTHORIZED" | "CAPTURED" | "FAILED" | "REFUNDED";
  razorpayOrderId: string;
  paidAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
}

export interface StaffStudentRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  targetCollege: string;
  targetCourse: string;
  assignedStaffId: string;
  assignedStaffName: string;
  applicationStatus: "DRAFT" | "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "ENROLLED";
  bookingStatus: "NONE" | "PENDING_PAYMENT" | "CONFIRMED";
  lastFollowUp: string;
  notes: string[];
}

export const INITIAL_COLLEGES: CollegeRecord[] = [
  {
    id: "col_1",
    name: "National Institute of Engineering & Tech",
    code: "NIET-BLR",
    city: "Bengaluru",
    state: "Karnataka",
    country: "India",
    accreditation: "NAAC A+",
    website: "https://niet.edu.in",
    adminName: "Dr. Meera Iyer",
    adminEmail: "meera@niet.edu.in",
    isActive: true,
    totalSeats: 600,
    bookedSeats: 412,
  },
  {
    id: "col_2",
    name: "Apex Institute of Management & Sciences",
    code: "AIMS-PUN",
    city: "Pune",
    state: "Maharashtra",
    country: "India",
    accreditation: "NAAC A",
    website: "https://aims-pune.edu.in",
    adminName: "Prof. Rajesh Kulkarni",
    adminEmail: "rajesh@aims-pune.edu.in",
    isActive: true,
    totalSeats: 420,
    bookedSeats: 295,
  },
  {
    id: "col_3",
    name: "Horizon School of Computing",
    code: "HSC-HYD",
    city: "Hyderabad",
    state: "Telangana",
    country: "India",
    accreditation: "NBA Accredited",
    website: "https://hsc.edu.in",
    adminName: "Unassigned",
    adminEmail: "-",
    isActive: false,
    totalSeats: 240,
    bookedSeats: 0,
  },
];

export const INITIAL_DEPARTMENTS: DepartmentRecord[] = [
  { id: "dept_1", collegeId: "col_1", collegeName: "National Institute of Engineering & Tech", name: "Computer Science & Engineering", code: "CSE", coursesCount: 3 },
  { id: "dept_2", collegeId: "col_1", collegeName: "National Institute of Engineering & Tech", name: "Electronics & Communication", code: "ECE", coursesCount: 2 },
  { id: "dept_3", collegeId: "col_2", collegeName: "Apex Institute of Management & Sciences", name: "Business Administration", code: "MBA", coursesCount: 2 },
];

export const INITIAL_COURSES: CourseRecord[] = [
  {
    id: "crs_1",
    collegeId: "col_1",
    collegeName: "National Institute of Engineering & Tech",
    departmentName: "Computer Science & Engineering",
    name: "B.Tech Computer Science",
    code: "BT-CSE",
    degreeType: "Undergraduate",
    durationYears: 4,
    intakeCapacity: 180,
    tuitionFee: 185000,
    bookingFee: 25000,
    isActive: true,
  },
  {
    id: "crs_2",
    collegeId: "col_1",
    collegeName: "National Institute of Engineering & Tech",
    departmentName: "Electronics & Communication",
    name: "B.Tech Electronics & Comm",
    code: "BT-ECE",
    degreeType: "Undergraduate",
    durationYears: 4,
    intakeCapacity: 120,
    tuitionFee: 160000,
    bookingFee: 20000,
    isActive: true,
  },
  {
    id: "crs_3",
    collegeId: "col_2",
    collegeName: "Apex Institute of Management & Sciences",
    departmentName: "Business Administration",
    name: "MBA Finance & Analytics",
    code: "MBA-FA",
    degreeType: "Postgraduate",
    durationYears: 2,
    intakeCapacity: 120,
    tuitionFee: 240000,
    bookingFee: 35000,
    isActive: true,
  },
];

export const INITIAL_CYCLES: AdmissionCycleRecord[] = [
  { id: "cyc_1", academicYear: "2026-27", name: "Fall 2026 Regular Intake", startDate: "2026-04-01", endDate: "2026-08-31", status: "ACTIVE", openCourses: 18 },
  { id: "cyc_2", academicYear: "2026-27", name: "Management & NRI Round 2", startDate: "2026-06-15", endDate: "2026-09-15", status: "UPCOMING", openCourses: 9 },
  { id: "cyc_3", academicYear: "2025-26", name: "Spring 2026 Lateral Entry", startDate: "2025-11-01", endDate: "2026-02-28", status: "CLOSED", openCourses: 6 },
];

export const INITIAL_SEAT_INVENTORY: SeatInventoryRecord[] = [
  { id: "sq_1", collegeName: "National Institute of Engineering & Tech", courseName: "B.Tech Computer Science", academicYear: "2026-27", quotaType: "GENERAL", totalSeats: 100, availableSeats: 24, heldSeats: 6, bookedSeats: 70 },
  { id: "sq_2", collegeName: "National Institute of Engineering & Tech", courseName: "B.Tech Computer Science", academicYear: "2026-27", quotaType: "CONSULTANCY", totalSeats: 40, availableSeats: 11, heldSeats: 4, bookedSeats: 25 },
  { id: "sq_3", collegeName: "Apex Institute of Management & Sciences", courseName: "MBA Finance & Analytics", academicYear: "2026-27", quotaType: "MANAGEMENT", totalSeats: 60, availableSeats: 18, heldSeats: 2, bookedSeats: 40 },
];

export const INITIAL_APPLICATIONS: ApplicationRecord[] = [
  {
    id: "app_1",
    applicationNumber: "SB-2026-0142",
    studentName: "Aarav Sharma",
    studentEmail: "aarav.sharma@example.com",
    collegeId: "col_1",
    collegeName: "National Institute of Engineering & Tech",
    courseName: "B.Tech Computer Science",
    consultancyName: "Horizon Edu Consultants",
    assignedStaffName: "Rohan Verma",
    status: "UNDER_REVIEW",
    submittedAt: "2026-12-01",
    remarks: "Awaiting college seat confirmation",
  },
  {
    id: "app_2",
    applicationNumber: "SB-2026-0143",
    studentName: "Diya Menon",
    studentEmail: "diya.menon@example.com",
    collegeId: "col_1",
    collegeName: "National Institute of Engineering & Tech",
    courseName: "B.Tech Electronics & Comm",
    consultancyName: null,
    assignedStaffName: null,
    status: "SUBMITTED",
    submittedAt: "2026-12-03",
  },
  {
    id: "app_3",
    applicationNumber: "SB-2026-0144",
    studentName: "Kabir Patel",
    studentEmail: "kabir.patel@example.com",
    collegeId: "col_2",
    collegeName: "Apex Institute of Management & Sciences",
    courseName: "MBA Finance & Analytics",
    consultancyName: "Horizon Edu Consultants",
    assignedStaffName: "Ananya Rao",
    status: "APPROVED",
    submittedAt: "2026-11-28",
  },
];

export const INITIAL_BOOKINGS: BookingRecord[] = [
  {
    id: "bk_1",
    bookingCode: "BK-90124",
    studentName: "Aarav Sharma",
    collegeId: "col_1",
    collegeName: "National Institute of Engineering & Tech",
    courseName: "B.Tech Computer Science",
    quotaType: "CONSULTANCY",
    amount: 25000,
    status: "PENDING_PAYMENT",
    bookedAt: "2026-12-02",
  },
  {
    id: "bk_2",
    bookingCode: "BK-90125",
    studentName: "Kabir Patel",
    collegeId: "col_2",
    collegeName: "Apex Institute of Management & Sciences",
    courseName: "MBA Finance & Analytics",
    quotaType: "MANAGEMENT",
    amount: 35000,
    status: "CONFIRMED",
    bookedAt: "2026-11-29",
  },
];

export const INITIAL_PAYMENTS: PaymentRecord[] = [
  {
    id: "pay_1",
    bookingCode: "BK-90125",
    studentName: "Kabir Patel",
    collegeName: "Apex Institute of Management & Sciences",
    amount: 35000,
    status: "CAPTURED",
    razorpayOrderId: "order_Pk92xA12",
    paidAt: "2026-11-29 14:22",
  },
  {
    id: "pay_2",
    bookingCode: "BK-90124",
    studentName: "Aarav Sharma",
    collegeName: "National Institute of Engineering & Tech",
    amount: 25000,
    status: "AUTHORIZED",
    razorpayOrderId: "order_Pk99mB44",
    paidAt: "2026-12-02 11:05",
  },
];

export const INITIAL_AUDIT_LOGS: AuditLogRecord[] = [
  { id: "aud_1", actorName: "SeatBlock Super Admin", actorRole: "SUPER_ADMIN", action: "CONSULTANCY_APPROVED", entityType: "Consultancy", entityId: "con_1", createdAt: "2026-12-08 10:15" },
  { id: "aud_2", actorName: "SeatBlock Super Admin", actorRole: "SUPER_ADMIN", action: "COLLEGE_ADMIN_CREATED", entityType: "User", entityId: "usr_2", createdAt: "2026-12-08 09:42" },
  { id: "aud_3", actorName: "Dr. Meera Iyer", actorRole: "COLLEGE_ADMIN", action: "BOOKING_CONFIRMED", entityType: "SeatBooking", entityId: "bk_2", createdAt: "2026-12-07 17:30" },
];

export const INITIAL_STAFF_STUDENTS: StaffStudentRecord[] = [
  {
    id: "stu_1",
    name: "Aarav Sharma",
    email: "aarav.sharma@example.com",
    phone: "+91 98765 43210",
    targetCollege: "National Institute of Engineering & Tech",
    targetCourse: "B.Tech Computer Science",
    assignedStaffId: "staff_1",
    assignedStaffName: "Rohan Verma",
    applicationStatus: "UNDER_REVIEW",
    bookingStatus: "PENDING_PAYMENT",
    lastFollowUp: "2026-12-06",
    notes: ["Discussed fee schedule with parent", "Seat hold confirmed under Consultancy quota"],
  },
  {
    id: "stu_2",
    name: "Kabir Patel",
    email: "kabir.patel@example.com",
    phone: "+91 98221 11904",
    targetCollege: "Apex Institute of Management & Sciences",
    targetCourse: "MBA Finance & Analytics",
    assignedStaffId: "staff_2",
    assignedStaffName: "Ananya Rao",
    applicationStatus: "APPROVED",
    bookingStatus: "CONFIRMED",
    lastFollowUp: "2026-12-05",
    notes: ["Booking payment captured", "Orientation details shared"],
  },
  {
    id: "stu_3",
    name: "Neha Kulkarni",
    email: "neha.k@example.com",
    phone: "+91 97654 22118",
    targetCollege: "National Institute of Engineering & Tech",
    targetCourse: "B.Tech Electronics & Comm",
    assignedStaffId: "staff_1",
    assignedStaffName: "Rohan Verma",
    applicationStatus: "SUBMITTED",
    bookingStatus: "NONE",
    lastFollowUp: "2026-12-07",
    notes: ["Application submitted; awaiting college review"],
  },
];

