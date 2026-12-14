import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  BookingStatus,
  NotificationStatus,
  PaymentStatus,
  QuotaType,
  SeatHoldStatus,
  UserRole,
} from "@prisma/client";
import { prisma } from "../../src/config/database.js";
import * as academicService from "../../src/services/academic.service.js";
import * as bookingService from "../../src/services/booking.service.js";
import * as studentBookingService from "../../src/services/studentBooking.service.js";
import * as studentBookingExpiryService from "../../src/services/studentBookingExpiry.service.js";
import type { AuthenticatedUser } from "../../src/types/auth.types.js";

interface StoreQuota {
  id: string;
  courseId: string;
  academicYear: string;
  quotaType: QuotaType;
  totalSeats: number;
  availableSeats: number;
  heldSeats: number;
  bookedSeats: number;
  version: number;
  bookingFee: number | null;
}

interface StoreCourse {
  id: string;
  collegeId: string;
  name: string;
  code: string;
  degreeType: string;
  durationYears: number;
  tuitionFee: number;
  bookingFee: number;
  isActive: boolean;
}

interface StoreCollege {
  id: string;
  name: string;
  code: string;
  city: string;
  state: string;
  isActive: boolean;
  admissionStartDate: Date | null;
  admissionEndDate: Date | null;
}

interface StoreStudent {
  id: string;
  userId: string;
  fullName: string;
  email: string | null;
  phone: string;
  state: string | null;
  district: string | null;
  preferredCourse: string | null;
}

interface StoreHold {
  id: string;
  seatQuotaId: string;
  studentId: string | null;
  createdByUserId: string;
  status: SeatHoldStatus;
  idempotencyKey: string | null;
  expiresAt: Date;
  createdAt: Date;
}

interface StoreBooking {
  id: string;
  bookingCode: string;
  seatQuotaId: string;
  seatHoldId: string | null;
  studentId: string | null;
  createdByUserId: string;
  status: BookingStatus;
  idempotencyKey: string | null;
  bookedAt: Date;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
}

interface StorePayment {
  id: string;
  bookingId: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  paidAt: Date | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

interface StoreNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  status: NotificationStatus;
  channel?: string;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  metadata?: unknown;
  createdAt: Date;
}

class InMemoryInventoryDb {
  quotas = new Map<string, StoreQuota>();
  courses = new Map<string, StoreCourse>();
  colleges = new Map<string, StoreCollege>();
  students = new Map<string, StoreStudent>();
  holds = new Map<string, StoreHold>();
  bookings = new Map<string, StoreBooking>();
  payments = new Map<string, StorePayment>();
  auditLogs: Array<{ id: string; actorUserId: string; action: string; entityType: string; entityId: string; metadata?: unknown; createdAt: Date }> = [];
  notifications: StoreNotification[] = [];

  private idSeq = 1;
  private failOnAuditAction: string | null = null;
  private beforeQuotaUpdateHook: (() => Promise<void>) | null = null;

  setFailOnAuditAction(action: string | null) {
    this.failOnAuditAction = action;
  }

  setBeforeQuotaUpdateHook(hook: (() => Promise<void>) | null) {
    this.beforeQuotaUpdateHook = hook;
  }

  private nextId(prefix: string): string {
    this.idSeq += 1;
    return `${prefix}-${this.idSeq}`;
  }

  seedScenario(opts?: {
    totalSeats?: number;
    availableSeats?: number;
    heldSeats?: number;
    bookedSeats?: number;
  }) {
    const now = new Date();
    const college: StoreCollege = {
      id: "college-1",
      name: "St. Joseph's College of Nursing",
      code: "SJCN",
      city: "Ernakulam",
      state: "Kerala",
      isActive: true,
      admissionStartDate: new Date(now.getTime() - 86_400_000),
      admissionEndDate: new Date(now.getTime() + 86_400_000 * 30),
    };
    const course: StoreCourse = {
      id: "course-1",
      collegeId: college.id,
      name: "B.Sc. Nursing",
      code: "BSCN",
      degreeType: "UG",
      durationYears: 4,
      tuitionFee: 85000,
      bookingFee: 500,
      isActive: true,
    };
    const quota: StoreQuota = {
      id: "quota-1",
      courseId: course.id,
      academicYear: "2025-26",
      quotaType: QuotaType.GENERAL,
      totalSeats: opts?.totalSeats ?? 5,
      availableSeats: opts?.availableSeats ?? 5,
      heldSeats: opts?.heldSeats ?? 0,
      bookedSeats: opts?.bookedSeats ?? 0,
      version: 1,
      bookingFee: 500,
    };
    const studentA: StoreStudent = {
      id: "student-a",
      userId: "user-a",
      fullName: "Anjali S",
      email: "anjali@example.com",
      phone: "9876543210",
      state: "Kerala",
      district: "Ernakulam",
      preferredCourse: "B.Sc. Nursing",
    };
    const studentB: StoreStudent = {
      id: "student-b",
      userId: "user-b",
      fullName: "Rahul M",
      email: "rahul@example.com",
      phone: "9876543211",
      state: "Kerala",
      district: "Ernakulam",
      preferredCourse: "B.Sc. Nursing",
    };
    this.colleges.set(college.id, college);
    this.courses.set(course.id, course);
    this.quotas.set(quota.id, quota);
    this.students.set(studentA.id, studentA);
    this.students.set(studentB.id, studentB);
    return { college, course, quota, studentA, studentB };
  }

  private hydrateQuota(quota: StoreQuota) {
    const course = this.courses.get(quota.courseId);
    const college = course ? this.colleges.get(course.collegeId) : undefined;
    return {
      ...quota,
      course: course
        ? {
            ...course,
            college: college ? { ...college } : undefined,
          }
        : undefined,
    };
  }

  private hydrateHold(hold: StoreHold) {
    const quota = this.quotas.get(hold.seatQuotaId);
    const student = hold.studentId ? this.students.get(hold.studentId) ?? null : null;
    const booking = Array.from(this.bookings.values()).find((b) => b.seatHoldId === hold.id) ?? null;
    const payments = booking
      ? Array.from(this.payments.values()).filter((p) => p.bookingId === booking.id)
      : [];
    return {
      ...hold,
      seatQuota: quota ? this.hydrateQuota(quota) : undefined,
      student: student ? { ...student } : null,
      booking: booking
        ? {
            ...booking,
            payments,
          }
        : null,
    };
  }

  private hydrateBooking(booking: StoreBooking) {
    const quota = this.quotas.get(booking.seatQuotaId);
    const hold = booking.seatHoldId ? this.holds.get(booking.seatHoldId) ?? null : null;
    const student = booking.studentId ? this.students.get(booking.studentId) ?? null : null;
    const payments = Array.from(this.payments.values()).filter((p) => p.bookingId === booking.id);
    return {
      ...booking,
      seatQuota: quota ? this.hydrateQuota(quota) : undefined,
      seatHold: hold ? { ...hold } : null,
      student: student
        ? {
            ...student,
            user: { fullName: student.fullName, email: student.email, phone: student.phone },
          }
        : null,
      payments,
    };
  }

  private matchesWhere(record: Record<string, unknown>, where?: Record<string, unknown>): boolean {
    if (!where) return true;
    for (const [key, cond] of Object.entries(where)) {
      if (cond === undefined) continue;
      if (key === "OR" && Array.isArray(cond)) {
        if (!cond.some((sub) => this.matchesWhere(record, sub as Record<string, unknown>))) {
          return false;
        }
        continue;
      }
      if (key === "payments" && typeof cond === "object" && cond !== null) {
        const payments = (record.payments as StorePayment[]) ?? [];
        const someCond = (cond as { some?: Record<string, unknown> }).some;
        if (someCond && !payments.some((p) => this.matchesWhere(p as unknown as Record<string, unknown>, someCond))) {
          return false;
        }
        continue;
      }
      if (key === "seatHold" && typeof cond === "object" && cond !== null) {
        const hold = record.seatHold as Record<string, unknown> | null;
        if (!hold || !this.matchesWhere(hold, cond as Record<string, unknown>)) return false;
        continue;
      }
      if (key === "seatQuota" && typeof cond === "object" && cond !== null) {
        const q = record.seatQuota as Record<string, unknown> | undefined;
        if (!q || !this.matchesWhere(q, cond as Record<string, unknown>)) return false;
        continue;
      }
      const val = record[key];
      if (cond !== null && typeof cond === "object" && !(cond instanceof Date)) {
        const obj = cond as Record<string, unknown>;
        if ("gte" in obj && !(Number(val) >= Number(obj.gte))) return false;
        if ("gt" in obj) {
          if (val instanceof Date && obj.gt instanceof Date) {
            if (!(val.getTime() > obj.gt.getTime())) return false;
          } else if (!(Number(val) > Number(obj.gt))) {
            return false;
          }
        }
        if ("lte" in obj) {
          if (val instanceof Date && obj.lte instanceof Date) {
            if (!(val.getTime() <= obj.lte.getTime())) return false;
          } else if (!(Number(val) <= Number(obj.lte))) {
            return false;
          }
        }
        if ("lt" in obj) {
          if (val instanceof Date && obj.lt instanceof Date) {
            if (!(val.getTime() < obj.lt.getTime())) return false;
          } else if (!(Number(val) < Number(obj.lt))) {
            return false;
          }
        }
        if ("in" in obj && Array.isArray(obj.in)) {
          if (!obj.in.includes(val)) return false;
        }
      } else if (val !== cond) {
        return false;
      }
    }
    return true;
  }

  private applyUpdateData(target: Record<string, unknown>, data: Record<string, unknown>) {
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      if (value !== null && typeof value === "object" && !(value instanceof Date)) {
        const op = value as Record<string, number>;
        if ("increment" in op) {
          target[key] = Number(target[key] ?? 0) + Number(op.increment);
          continue;
        }
        if ("decrement" in op) {
          target[key] = Number(target[key] ?? 0) - Number(op.decrement);
          continue;
        }
      }
      target[key] = value;
    }
  }

  createDelegates(undoLog?: Array<() => void>) {
    const db = this;

    const recordQuotaSnapshot = (id: string) => {
      const current = db.quotas.get(id);
      if (current && undoLog) {
        const copy = { ...current };
        undoLog.push(() => db.quotas.set(id, copy));
      }
    };

    const recordHoldSnapshot = (id: string) => {
      const current = db.holds.get(id);
      if (current && undoLog) {
        const copy = { ...current };
        undoLog.push(() => db.holds.set(id, copy));
      }
    };

    const recordBookingSnapshot = (id: string) => {
      const current = db.bookings.get(id);
      if (current && undoLog) {
        const copy = { ...current };
        undoLog.push(() => db.bookings.set(id, copy));
      }
    };

    return {
      student: {
        findUnique: async ({ where }: { where: { id?: string; userId?: string } }) => {
          for (const s of db.students.values()) {
            if ((where.id && s.id === where.id) || (where.userId && s.userId === where.userId)) {
              return {
                ...s,
                user: {
                  id: s.userId,
                  fullName: s.fullName,
                  email: s.email,
                  phone: s.phone,
                  isActive: true,
                },
              };
            }
          }
          return null;
        },
      },
      seatQuota: {
        findUnique: async ({ where }: { where: { id: string } }) => {
          const q = db.quotas.get(where.id);
          return q ? db.hydrateQuota(q) : null;
        },
        findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
          const q = db.quotas.get(where.id);
          if (!q) throw new Error("Quota not found");
          return db.hydrateQuota(q);
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => {
          if (db.beforeQuotaUpdateHook) {
            const hook = db.beforeQuotaUpdateHook;
            db.beforeQuotaUpdateHook = null;
            await hook();
          }
          let count = 0;
          for (const q of db.quotas.values()) {
            if (db.matchesWhere(q as unknown as Record<string, unknown>, where)) {
              recordQuotaSnapshot(q.id);
              db.applyUpdateData(q as unknown as Record<string, unknown>, data);
              count += 1;
            }
          }
          return { count };
        },
      },
      seatHold: {
        findUnique: async ({ where }: { where: { id: string } }) => {
          const h = db.holds.get(where.id);
          return h ? db.hydrateHold(h) : null;
        },
        findMany: async ({ where }: { where?: Record<string, unknown> }) => {
          return Array.from(db.holds.values())
            .map((h) => db.hydrateHold(h))
            .filter((h) => db.matchesWhere(h as unknown as Record<string, unknown>, where));
        },
        create: async ({ data }: { data: Partial<StoreHold> & { seatQuotaId: string; createdByUserId: string; status: SeatHoldStatus; expiresAt: Date } }) => {
          const id = db.nextId("hold");
          const created: StoreHold = {
            id,
            seatQuotaId: data.seatQuotaId,
            studentId: data.studentId ?? null,
            createdByUserId: data.createdByUserId,
            status: data.status,
            idempotencyKey: data.idempotencyKey ?? null,
            expiresAt: data.expiresAt,
            createdAt: new Date(),
          };
          db.holds.set(id, created);
          if (undoLog) {
            undoLog.push(() => db.holds.delete(id));
          }
          return { ...created };
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => {
          let count = 0;
          for (const h of db.holds.values()) {
            if (db.matchesWhere(h as unknown as Record<string, unknown>, where)) {
              recordHoldSnapshot(h.id);
              db.applyUpdateData(h as unknown as Record<string, unknown>, data);
              count += 1;
            }
          }
          return { count };
        },
      },
      seatBooking: {
        findUnique: async ({ where }: { where: { id?: string; idempotencyKey?: string } }) => {
          for (const b of db.bookings.values()) {
            if (
              (where.id && b.id === where.id) ||
              (where.idempotencyKey && b.idempotencyKey === where.idempotencyKey)
            ) {
              return db.hydrateBooking(b);
            }
          }
          return null;
        },
        findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
          const b = db.bookings.get(where.id);
          if (!b) throw new Error("Booking not found");
          return db.hydrateBooking(b);
        },
        findFirst: async ({ where }: { where?: Record<string, unknown> }) => {
          for (const b of db.bookings.values()) {
            const hydrated = db.hydrateBooking(b);
            if (db.matchesWhere(hydrated as unknown as Record<string, unknown>, where)) {
              return hydrated;
            }
          }
          return null;
        },
        create: async ({
          data,
        }: {
          data: {
            bookingCode: string;
            seatQuotaId: string;
            seatHoldId?: string | null;
            studentId?: string | null;
            createdByUserId: string;
            status: BookingStatus;
            idempotencyKey?: string | null;
          };
        }) => {
          const id = db.nextId("booking");
          const created: StoreBooking = {
            id,
            bookingCode: data.bookingCode,
            seatQuotaId: data.seatQuotaId,
            seatHoldId: data.seatHoldId ?? null,
            studentId: data.studentId ?? null,
            createdByUserId: data.createdByUserId,
            status: data.status,
            idempotencyKey: data.idempotencyKey ?? null,
            bookedAt: new Date(),
            confirmedAt: null,
            cancelledAt: null,
          };
          db.bookings.set(id, created);
          if (undoLog) {
            undoLog.push(() => db.bookings.delete(id));
          }
          return db.hydrateBooking(created);
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => {
          let count = 0;
          for (const b of db.bookings.values()) {
            if (db.matchesWhere(b as unknown as Record<string, unknown>, where)) {
              recordBookingSnapshot(b.id);
              db.applyUpdateData(b as unknown as Record<string, unknown>, data);
              count += 1;
            }
          }
          return { count };
        },
      },
      auditLog: {
        create: async ({
          data,
        }: {
          data: { actorUserId: string; action: string; entityType: string; entityId: string; metadata?: unknown };
        }) => {
          if (db.failOnAuditAction && data.action === db.failOnAuditAction) {
            throw new Error(`Simulated failure during auditLog (${data.action})`);
          }
          const entry = { id: db.nextId("audit"), ...data, createdAt: new Date() };
          db.auditLogs.push(entry);
          if (undoLog) {
            undoLog.push(() => {
              const idx = db.auditLogs.findIndex((a) => a.id === entry.id);
              if (idx >= 0) db.auditLogs.splice(idx, 1);
            });
          }
          return entry;
        },
        findMany: async ({ where }: { where?: Record<string, unknown> }) => {
          return db.auditLogs.filter((a) =>
            db.matchesWhere(a as unknown as Record<string, unknown>, where)
          );
        },
      },
      notification: {
        findMany: async ({ where }: { where?: Record<string, unknown> }) => {
          return db.notifications.filter((n) =>
            db.matchesWhere(n as unknown as Record<string, unknown>, where)
          );
        },
        findFirst: async ({ where }: { where?: Record<string, unknown> }) => {
          return (
            db.notifications.find((n) =>
              db.matchesWhere(n as unknown as Record<string, unknown>, where)
            ) ?? null
          );
        },
        create: async ({ data }: { data: Omit<StoreNotification, "id" | "createdAt"> }) => {
          const entry: StoreNotification = { id: db.nextId("notif"), ...data, createdAt: new Date() };
          db.notifications.push(entry);
          if (undoLog) {
            undoLog.push(() => {
              const idx = db.notifications.findIndex((n) => n.id === entry.id);
              if (idx >= 0) db.notifications.splice(idx, 1);
            });
          }
          return entry;
        },
      },
      $queryRaw: async () => [],
      $executeRaw: async () => 0,
    };
  }
}

const restorers: Array<() => void> = [];

function installMockDb(db: InMemoryInventoryDb) {
  const delegates = db.createDelegates();
  for (const key of ["student", "seatQuota", "seatHold", "seatBooking", "auditLog", "notification"] as const) {
    const original = Object.getOwnPropertyDescriptor(prisma, key);
    Object.defineProperty(prisma, key, {
      value: delegates[key],
      configurable: true,
      writable: true,
    });
    restorers.push(() => {
      if (original) Object.defineProperty(prisma, key, original);
    });
  }

  const originalTx = Object.getOwnPropertyDescriptor(prisma, "$transaction");
  Object.defineProperty(prisma, "$transaction", {
    value: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const undoLog: Array<() => void> = [];
      const txDelegates = db.createDelegates(undoLog);
      try {
        return await fn(txDelegates);
      } catch (err) {
        while (undoLog.length > 0) {
          const undo = undoLog.pop();
          undo?.();
        }
        throw err;
      }
    },
    configurable: true,
    writable: true,
  });
  restorers.push(() => {
    if (originalTx) Object.defineProperty(prisma, "$transaction", originalTx);
  });

  const originalQueryRaw = Object.getOwnPropertyDescriptor(prisma, "$queryRaw");
  Object.defineProperty(prisma, "$queryRaw", {
    value: delegates.$queryRaw,
    configurable: true,
    writable: true,
  });
  restorers.push(() => {
    if (originalQueryRaw) Object.defineProperty(prisma, "$queryRaw", originalQueryRaw);
  });
}

afterEach(() => {
  while (restorers.length > 0) {
    restorers.pop()?.();
  }
});

const collegeAdminActor: AuthenticatedUser = {
  userId: "admin-1",
  role: UserRole.COLLEGE_ADMIN,
  email: "collegeadmin@example.com",
  fullName: "College Admin",
  collegeIds: ["college-1"],
  consultancyId: null,
  studentId: null,
};

describe("Seat Inventory Concurrency & Scheduler Safety (Unit)", () => {
  it("Test 1 - Normal expiry restores 5->4->5 seat count once", async () => {
    const db = new InMemoryInventoryDb();
    db.seedScenario({ totalSeats: 5, availableSeats: 5, heldSeats: 0, bookedSeats: 0 });
    installMockDb(db);

    const blocked = await studentBookingService.blockStudentSeat("user-a", {
      seatQuotaId: "quota-1",
      idempotencyKey: "t1-key",
    });

    const afterBlock = db.quotas.get("quota-1")!;
    assert.equal(afterBlock.availableSeats, 4);
    assert.equal(afterBlock.heldSeats, 1);

    const holdId = db.bookings.get(blocked.bookingId)!.seatHoldId!;
    const hold = db.holds.get(holdId)!;
    hold.expiresAt = new Date(Date.now() - 10_000);

    const cycle = await studentBookingExpiryService.runStudentExpiryCycle();
    assert.equal(cycle.expiry?.expiredHoldCount, 1);
    assert.equal(cycle.expiry?.restoredSeatsCount, 1);

    const afterExpiry = db.quotas.get("quota-1")!;
    assert.equal(afterExpiry.availableSeats, 5);
    assert.equal(afterExpiry.heldSeats, 0);
    assert.equal(db.holds.get(hold.id)!.status, SeatHoldStatus.EXPIRED);
    assert.equal(db.bookings.get(blocked.bookingId)!.status, BookingStatus.CANCELLED);
  });

  it("Test 2 - Duplicate expiry execution restores inventory only once", async () => {
    const db = new InMemoryInventoryDb();
    db.seedScenario({ totalSeats: 5, availableSeats: 4, heldSeats: 1, bookedSeats: 0 });
    db.holds.set("hold-exp", {
      id: "hold-exp",
      seatQuotaId: "quota-1",
      studentId: "student-a",
      createdByUserId: "user-a",
      status: SeatHoldStatus.ACTIVE,
      idempotencyKey: "k2",
      expiresAt: new Date(Date.now() - 30_000),
      createdAt: new Date(Date.now() - 1_000_000),
    });
    db.bookings.set("booking-exp", {
      id: "booking-exp",
      bookingCode: "SBK2026000001",
      seatQuotaId: "quota-1",
      seatHoldId: "hold-exp",
      studentId: "student-a",
      createdByUserId: "user-a",
      status: BookingStatus.PENDING_PAYMENT,
      idempotencyKey: "k2",
      bookedAt: new Date(Date.now() - 1_000_000),
      confirmedAt: null,
      cancelledAt: null,
    });
    installMockDb(db);

    const [r1, r2] = await Promise.all([
      studentBookingExpiryService.expireAllOverdueHoldsBatch(),
      studentBookingExpiryService.expireAllOverdueHoldsBatch(),
    ]);

    assert.equal(r1.expiredHoldCount + r2.expiredHoldCount, 1);
    assert.equal(r1.restoredSeatsCount + r2.restoredSeatsCount, 1);
    const secondRun = await studentBookingExpiryService.expireAllOverdueHoldsBatch();
    assert.equal(secondRun.expiredHoldCount, 0);

    const quota = db.quotas.get("quota-1")!;
    assert.equal(quota.availableSeats, 5);
    assert.equal(quota.heldSeats, 0);
  });

  it("Test 3 - Scheduler expiry vs shared bookingService.blockSeatForStudent inline cleanup race", async () => {
    const db = new InMemoryInventoryDb();
    db.seedScenario({ totalSeats: 5, availableSeats: 4, heldSeats: 1, bookedSeats: 0 });
    db.holds.set("hold-a", {
      id: "hold-a",
      seatQuotaId: "quota-1",
      studentId: "student-a",
      createdByUserId: "user-a",
      status: SeatHoldStatus.ACTIVE,
      idempotencyKey: "race-a",
      expiresAt: new Date(Date.now() - 15_000),
      createdAt: new Date(Date.now() - 960_000),
    });
    db.bookings.set("booking-a", {
      id: "booking-a",
      bookingCode: "SBK2026000002",
      seatQuotaId: "quota-1",
      seatHoldId: "hold-a",
      studentId: "student-a",
      createdByUserId: "user-a",
      status: BookingStatus.PENDING_PAYMENT,
      idempotencyKey: "race-a",
      bookedAt: new Date(Date.now() - 960_000),
      confirmedAt: null,
      cancelledAt: null,
    });
    installMockDb(db);

    const [expiryRes, sharedBlockRes] = await Promise.all([
      studentBookingExpiryService.expireAllOverdueHoldsBatch(),
      bookingService.blockSeatForStudent("user-b", "student-b", {
        seatQuotaId: "quota-1",
        idempotencyKey: "race-b",
      }),
    ]);

    assert.ok(sharedBlockRes.id);
    assert.equal(db.holds.get("hold-a")!.status, SeatHoldStatus.EXPIRED);
    assert.equal(db.bookings.get("booking-a")!.status, BookingStatus.CANCELLED);

    const quota = db.quotas.get("quota-1")!;
    assert.equal(quota.availableSeats, 4);
    assert.equal(quota.heldSeats, 1);
    assert.ok(expiryRes.expiredHoldCount <= 1);
  });

  it("Test 4 - Manual cancelMyBooking & releaseStudentSeatBooking vs scheduler expiry race", async () => {
    const db = new InMemoryInventoryDb();
    db.seedScenario({ totalSeats: 5, availableSeats: 4, heldSeats: 1, bookedSeats: 0 });
    db.holds.set("hold-4", {
      id: "hold-4",
      seatQuotaId: "quota-1",
      studentId: "student-a",
      createdByUserId: "user-a",
      status: SeatHoldStatus.ACTIVE,
      idempotencyKey: "k4",
      expiresAt: new Date(Date.now() - 5_000),
      createdAt: new Date(Date.now() - 900_000),
    });
    db.bookings.set("booking-4", {
      id: "booking-4",
      bookingCode: "SBK2026000004",
      seatQuotaId: "quota-1",
      seatHoldId: "hold-4",
      studentId: "student-a",
      createdByUserId: "user-a",
      status: BookingStatus.PENDING_PAYMENT,
      idempotencyKey: "k4",
      bookedAt: new Date(Date.now() - 900_000),
      confirmedAt: null,
      cancelledAt: null,
    });
    installMockDb(db);

    const settled = await Promise.allSettled([
      bookingService.cancelMyBooking("user-a", "student-a", "booking-4"),
      studentBookingExpiryService.expireAllOverdueHoldsBatch(),
    ]);

    assert.equal(settled.length, 2);
    const quotaAfterRace = db.quotas.get("quota-1")!;
    assert.equal(quotaAfterRace.availableSeats, 5);
    assert.equal(quotaAfterRace.heldSeats, 0);

    // Repeated cancellation must be rejected without changing seat counts
    await assert.rejects(
      () => bookingService.cancelMyBooking("user-a", "student-a", "booking-4"),
      (err: { code?: string }) => err.code === "CANNOT_CANCEL_BOOKING"
    );
    assert.equal(db.quotas.get("quota-1")!.availableSeats, 5);

    // Verify student release vs expiry race as well
    db.quotas.get("quota-1")!.availableSeats = 4;
    db.quotas.get("quota-1")!.heldSeats = 1;
    db.holds.set("hold-4b", {
      id: "hold-4b",
      seatQuotaId: "quota-1",
      studentId: "student-b",
      createdByUserId: "user-b",
      status: SeatHoldStatus.ACTIVE,
      idempotencyKey: "k4b",
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
    });
    db.bookings.set("booking-4b", {
      id: "booking-4b",
      bookingCode: "SBK202600004B",
      seatQuotaId: "quota-1",
      seatHoldId: "hold-4b",
      studentId: "student-b",
      createdByUserId: "user-b",
      status: BookingStatus.PENDING_PAYMENT,
      idempotencyKey: "k4b",
      bookedAt: new Date(),
      confirmedAt: null,
      cancelledAt: null,
    });

    const [rel1, rel2] = await Promise.all([
      studentBookingService.releaseStudentSeatBooking("user-b", "booking-4b"),
      studentBookingService.releaseStudentSeatBooking("user-b", "booking-4b"),
    ]);
    assert.equal((rel1.seatRestored ? 1 : 0) + (rel2.seatRestored ? 1 : 0), 1);
    assert.equal(db.quotas.get("quota-1")!.availableSeats, 5);
    assert.equal(db.quotas.get("quota-1")!.heldSeats, 0);
  });

  it("Test 5 - Concurrent last seat blocking permits only one winner", async () => {
    const db = new InMemoryInventoryDb();
    db.seedScenario({ totalSeats: 5, availableSeats: 1, heldSeats: 4, bookedSeats: 0 });
    installMockDb(db);

    const results = await Promise.allSettled([
      bookingService.blockSeatForStudent("user-a", "student-a", {
        seatQuotaId: "quota-1",
        idempotencyKey: "last-a",
      }),
      bookingService.blockSeatForStudent("user-b", "student-b", {
        seatQuotaId: "quota-1",
        idempotencyKey: "last-b",
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal((rejected[0].reason as { code?: string }).code, "NO_SEATS_AVAILABLE");

    const quota = db.quotas.get("quota-1")!;
    assert.equal(quota.availableSeats, 0);
    assert.equal(quota.heldSeats, 5);
  });

  it("Test 6 - College Admin updateSeatQuota prevents stale overwrites and negative inventory", async () => {
    const db = new InMemoryInventoryDb();
    db.seedScenario({ totalSeats: 5, availableSeats: 4, heldSeats: 1, bookedSeats: 0 });
    installMockDb(db);

    // Cannot reduce totalSeats below existing held + booked (1)
    await assert.rejects(
      () => academicService.updateSeatQuota(collegeAdminActor, "quota-1", { totalSeats: 0 }),
      (err: { code?: string }) => err.code === "INVALID_TOTAL_SEATS"
    );

    // Concurrent student block changes version between admin read and conditional write
    db.setBeforeQuotaUpdateHook(async () => {
      const q = db.quotas.get("quota-1")!;
      q.availableSeats -= 1;
      q.heldSeats += 1;
      q.version += 1;
    });

    await assert.rejects(
      () => academicService.updateSeatQuota(collegeAdminActor, "quota-1", { totalSeats: 10 }),
      (err: { code?: string; statusCode?: number }) =>
        err.code === "SEAT_QUOTA_CONFLICT" && err.statusCode === 409
    );

    // Now retry cleanly without concurrent interference: heldSeats=2, totalSeats=10 => availableSeats=8
    const updated = await academicService.updateSeatQuota(collegeAdminActor, "quota-1", {
      totalSeats: 10,
    });
    assert.equal(updated.totalSeats, 10);
    assert.equal(updated.heldSeats, 2);
    assert.equal(updated.availableSeats, 8);
  });

  it("Test 7 - Confirmed and captured-payment bookings are never expired or cancelled", async () => {
    const db = new InMemoryInventoryDb();
    db.seedScenario({ totalSeats: 5, availableSeats: 4, heldSeats: 0, bookedSeats: 1 });
    db.holds.set("hold-paid", {
      id: "hold-paid",
      seatQuotaId: "quota-1",
      studentId: "student-a",
      createdByUserId: "user-a",
      status: SeatHoldStatus.ACTIVE,
      idempotencyKey: "k-paid",
      expiresAt: new Date(Date.now() - 60_000),
      createdAt: new Date(Date.now() - 1_000_000),
    });
    db.bookings.set("booking-paid", {
      id: "booking-paid",
      bookingCode: "SBK2026000099",
      seatQuotaId: "quota-1",
      seatHoldId: "hold-paid",
      studentId: "student-a",
      createdByUserId: "user-a",
      status: BookingStatus.CONFIRMED,
      idempotencyKey: "k-paid",
      bookedAt: new Date(Date.now() - 1_000_000),
      confirmedAt: new Date(Date.now() - 500_000),
      cancelledAt: null,
    });
    db.payments.set("pay-1", {
      id: "pay-1",
      bookingId: "booking-paid",
      status: PaymentStatus.CAPTURED,
      amount: 520,
      currency: "INR",
      razorpayOrderId: "ord_1",
      razorpayPaymentId: "pay_1",
      paidAt: new Date(),
      metadata: null,
      createdAt: new Date(),
    });
    installMockDb(db);

    const exp = await studentBookingExpiryService.expireAllOverdueHoldsBatch();
    assert.equal(exp.expiredHoldCount, 0);
    assert.equal(exp.restoredSeatsCount, 0);

    await assert.rejects(
      () => bookingService.cancelMyBooking("user-a", "student-a", "booking-paid"),
      (err: { code?: string }) => err.code === "CANNOT_CANCEL_BOOKING"
    );

    // Inline cleanup during another student's block must also skip paid hold
    await bookingService.blockSeatForStudent("user-b", "student-b", {
      seatQuotaId: "quota-1",
      idempotencyKey: "other-after-paid",
    });

    assert.equal(db.bookings.get("booking-paid")!.status, BookingStatus.CONFIRMED);
    assert.equal(db.quotas.get("quota-1")!.availableSeats, 3);
    assert.equal(db.quotas.get("quota-1")!.bookedSeats, 1);
  });

  it("Test 8 - Multi-instance scheduler batch execution never double-restores overdue holds", async () => {
    const db = new InMemoryInventoryDb();
    db.seedScenario({ totalSeats: 5, availableSeats: 3, heldSeats: 2, bookedSeats: 0 });

    for (const [idx, sId, uId] of [
      ["1", "student-a", "user-a"],
      ["2", "student-b", "user-b"],
    ] as const) {
      db.holds.set(`hold-m${idx}`, {
        id: `hold-m${idx}`,
        seatQuotaId: "quota-1",
        studentId: sId,
        createdByUserId: uId,
        status: SeatHoldStatus.ACTIVE,
        idempotencyKey: `km-${idx}`,
        expiresAt: new Date(Date.now() - 20_000),
        createdAt: new Date(Date.now() - 960_000),
      });
      db.bookings.set(`booking-m${idx}`, {
        id: `booking-m${idx}`,
        bookingCode: `SBK20260000M${idx}`,
        seatQuotaId: "quota-1",
        seatHoldId: `hold-m${idx}`,
        studentId: sId,
        createdByUserId: uId,
        status: BookingStatus.PENDING_PAYMENT,
        idempotencyKey: `km-${idx}`,
        bookedAt: new Date(Date.now() - 960_000),
        confirmedAt: null,
        cancelledAt: null,
      });
    }
    installMockDb(db);

    const [inst1, inst2] = await Promise.all([
      studentBookingExpiryService.expireAllOverdueHoldsBatch(),
      studentBookingExpiryService.expireAllOverdueHoldsBatch(),
    ]);

    assert.equal(inst1.expiredHoldCount + inst2.expiredHoldCount, 2);
    assert.equal(inst1.restoredSeatsCount + inst2.restoredSeatsCount, 2);
    const quota = db.quotas.get("quota-1")!;
    assert.equal(quota.availableSeats, 5);
    assert.equal(quota.heldSeats, 0);
  });

  it("Test 9 - Transaction rollback leaves inventory, hold, and booking untouched on failure", async () => {
    const db = new InMemoryInventoryDb();
    db.seedScenario({ totalSeats: 5, availableSeats: 5, heldSeats: 0, bookedSeats: 0 });
    installMockDb(db);

    db.setFailOnAuditAction("SEAT_BLOCKED");
    await assert.rejects(() =>
      bookingService.blockSeatForStudent("user-a", "student-a", {
        seatQuotaId: "quota-1",
        idempotencyKey: "rollback-key",
      })
    );
    assert.equal(db.quotas.get("quota-1")!.availableSeats, 5);
    assert.equal(db.quotas.get("quota-1")!.heldSeats, 0);
    assert.equal(db.holds.size, 0);
    assert.equal(db.bookings.size, 0);

    // Seed hold+booking and verify rollback during cancelMyBooking
    db.setFailOnAuditAction("SEAT_BOOKING_CANCELLED");
    db.quotas.get("quota-1")!.availableSeats = 4;
    db.quotas.get("quota-1")!.heldSeats = 1;
    db.holds.set("hold-rb", {
      id: "hold-rb",
      seatQuotaId: "quota-1",
      studentId: "student-a",
      createdByUserId: "user-a",
      status: SeatHoldStatus.ACTIVE,
      idempotencyKey: "rb-1",
      expiresAt: new Date(Date.now() + 60_000),
      createdAt: new Date(),
    });
    db.bookings.set("booking-rb", {
      id: "booking-rb",
      bookingCode: "SBK20260000RB",
      seatQuotaId: "quota-1",
      seatHoldId: "hold-rb",
      studentId: "student-a",
      createdByUserId: "user-a",
      status: BookingStatus.PENDING_PAYMENT,
      idempotencyKey: "rb-1",
      bookedAt: new Date(),
      confirmedAt: null,
      cancelledAt: null,
    });

    await assert.rejects(() =>
      bookingService.cancelMyBooking("user-a", "student-a", "booking-rb")
    );
    assert.equal(db.quotas.get("quota-1")!.availableSeats, 4);
    assert.equal(db.quotas.get("quota-1")!.heldSeats, 1);
    assert.equal(db.holds.get("hold-rb")!.status, SeatHoldStatus.ACTIVE);
    assert.equal(db.bookings.get("booking-rb")!.status, BookingStatus.PENDING_PAYMENT);
  });
});
