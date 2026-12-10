"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, Lock, RefreshCw, Ticket, X } from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  DataTable,
  FilterDropdown,
  PageHeader,
  Pagination,
  SearchInput,
  StatCard,
  StatusBadge,
  useToast,
} from "@/components/ui";
import {
  ApiClientError,
  bookingsApi,
  type SeatBookingListResponse,
  type SeatBookingRecord,
  type SeatHoldRecord,
} from "@/lib/api-client";
import { CONSULTANCY_ENABLED } from "@/lib/features";

export default function SuperAdminAdmissionsPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<"bookings" | "holds">("bookings");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

  const [bookingData, setBookingData] = useState<SeatBookingListResponse | null>(null);
  const [holds, setHolds] = useState<SeatHoldRecord[]>([]);
  const [holdsPagination, setHoldsPagination] = useState({
    page: 1,
    totalPages: 1,
    total: 0,
  });
  const [loading, setLoading] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState("");

  const [selectedBooking, setSelectedBooking] = useState<SeatBookingRecord | null>(null);
  const [selectedHold, setSelectedHold] = useState<SeatHoldRecord | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === "bookings") {
        const res = await bookingsApi.list({
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
          page,
          limit: 20,
        });
        setBookingData(res.data);
      } else {
        const [summaryRes, holdsRes] = await Promise.all([
          bookingsApi.list({ page: 1, limit: 1 }),
          bookingsApi.listHolds({
            ...(debouncedSearch ? { search: debouncedSearch } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
            page,
            limit: 20,
          }),
        ]);
        setBookingData(summaryRes.data);
        setHolds(holdsRes.data);
        setHoldsPagination({
          page: holdsRes.pagination.page,
          totalPages: holdsRes.pagination.totalPages,
          total: holdsRes.pagination.total,
        });
      }
      setLastSyncedAt(new Date().toLocaleTimeString());
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load seat bookings",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [tab, debouncedSearch, statusFilter, page, showToast]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    const interval = setInterval(() => {
      void fetchData();
    }, 15000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const summary = bookingData?.summary;

  return (
    <SuperAdminShell>
      <PageHeader
        title="Seat Bookings"
        description="Live confirmed seat bookings, pending payments, and active seat holds across all colleges."
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "Seat Bookings" },
        ]}
        actions={
          <div className="flex items-center gap-2">
            {lastSyncedAt && (
              <span className="hidden text-xs text-slate-500 sm:inline">
                Synced {lastSyncedAt}
              </span>
            )}
            <button
              type="button"
              onClick={() => void fetchData()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Bookings"
          value={summary?.totalBookings ?? 0}
          icon={Ticket}
          accent="blue"
        />
        <StatCard
          label="Confirmed Seat Bookings"
          value={summary?.confirmedCount ?? 0}
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          label="Pending Payment"
          value={summary?.pendingPaymentCount ?? 0}
          icon={Clock}
          accent="amber"
        />
        <StatCard
          label="Active Blocked Seats"
          value={summary?.activeHoldsCount ?? 0}
          subtitle="Live 15-min seat holds"
          icon={Lock}
          accent="violet"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setTab("bookings");
              setStatusFilter("");
              setPage(1);
            }}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
              tab === "bookings"
                ? "bg-blue-600 text-white"
                : "bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            Seat Bookings ({summary?.totalBookings ?? 0})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("holds");
              setStatusFilter("");
              setPage(1);
            }}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
              tab === "holds"
                ? "bg-blue-600 text-white"
                : "bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            Blocked Seats / Holds ({summary?.activeHoldsCount ?? 0} active)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <SearchInput
            value={search}
            onChange={(val) => {
              setPage(1);
              setSearch(val);
            }}
            placeholder="Search student, code, college, or course..."
            className="w-full sm:w-72"
          />
          <FilterDropdown
            label="Status"
            value={statusFilter}
            onChange={(val) => {
              setPage(1);
              setStatusFilter(val);
            }}
            options={
              tab === "bookings"
                ? [
                    { label: "Confirmed", value: "CONFIRMED" },
                    { label: "Pending Payment", value: "PENDING_PAYMENT" },
                    { label: "Cancelled", value: "CANCELLED" },
                    { label: "Refunded", value: "REFUNDED" },
                  ]
                : [
                    { label: "Active", value: "ACTIVE" },
                    { label: "Converted", value: "CONVERTED" },
                    { label: "Expired", value: "EXPIRED" },
                    { label: "Released", value: "RELEASED" },
                  ]
            }
          />
        </div>
      </div>

      {tab === "bookings" ? (
        <>
          <DataTable
            loading={loading && !bookingData}
            data={bookingData?.items ?? []}
            rowKey={(r) => r.id}
            onRowClick={(r) => setSelectedBooking(r)}
            emptyTitle="No seat bookings found"
            emptyDescription="Real student and consultancy seat bookings will appear here once created."
            columns={[
              {
                key: "code",
                header: "Booking Code",
                render: (r) => (
                  <span className="font-mono text-xs font-semibold text-slate-900">
                    {r.bookingCode}
                  </span>
                ),
              },
              {
                key: "student",
                header: "Student",
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-900">{r.student.fullName}</p>
                    <p className="text-xs text-slate-500">{r.student.email}</p>
                  </div>
                ),
              },
              {
                key: "college",
                header: "College",
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-800">{r.college.name}</p>
                    <p className="text-xs text-slate-500">{r.course.name}</p>
                  </div>
                ),
              },
              ...(CONSULTANCY_ENABLED
                ? [
                    {
                      key: "consultancy",
                      header: "Source",
                      render: (r: SeatBookingRecord) => r.consultancy?.name ?? "Direct",
                    },
                  ]
                : []),
              {
                key: "quota",
                header: "Quota",
                render: (r) => <StatusBadge status={r.quotaType} variant="info" />,
              },
              {
                key: "amount",
                header: "Booking Fee",
                render: (r) => `INR ${r.amount.toLocaleString("en-IN")}`,
              },
              {
                key: "status",
                header: "Status",
                render: (r) => <StatusBadge status={r.status} />,
              },
            ]}
          />
          <Pagination
            page={bookingData?.pagination.page ?? page}
            totalPages={bookingData?.pagination.totalPages ?? 1}
            totalItems={bookingData?.pagination.total ?? 0}
            onPageChange={setPage}
          />
        </>
      ) : (
        <>
          <DataTable
            loading={loading && holds.length === 0}
            data={holds}
            rowKey={(r) => r.id}
            onRowClick={(r) => setSelectedHold(r)}
            emptyTitle="No seat holds found"
            emptyDescription="Active and historical 15-minute seat holds across colleges will appear here."
            columns={[
              {
                key: "student",
                header: "Student",
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-900">{r.student.fullName}</p>
                    <p className="text-xs text-slate-500">{r.student.email}</p>
                  </div>
                ),
              },
              {
                key: "college",
                header: "College & Course",
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-800">{r.college.name}</p>
                    <p className="text-xs text-slate-500">{r.course.name}</p>
                  </div>
                ),
              },
              {
                key: "quota",
                header: "Quota",
                render: (r) => <StatusBadge status={r.quotaType} variant="info" />,
              },
              ...(CONSULTANCY_ENABLED
                ? [
                    {
                      key: "consultancy",
                      header: "Consultancy",
                      render: (r: SeatHoldRecord) => r.consultancy?.name ?? "Direct",
                    },
                  ]
                : []),
              {
                key: "expiresAt",
                header: "Expires At",
                render: (r) => new Date(r.expiresAt).toLocaleString(),
              },
              {
                key: "status",
                header: "Status",
                render: (r) => <StatusBadge status={r.status} />,
              },
            ]}
          />
          <Pagination
            page={holdsPagination.page}
            totalPages={holdsPagination.totalPages}
            totalItems={holdsPagination.total}
            onPageChange={setPage}
          />
        </>
      )}

      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Booking {selectedBooking.bookingCode}
                </h3>
                <p className="text-xs text-slate-500">
                  Booked on {new Date(selectedBooking.bookedAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Student</dt>
                <dd className="font-medium text-slate-900">
                  {selectedBooking.student.fullName}
                </dd>
                <dd className="text-xs text-slate-500">
                  {selectedBooking.student.email}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Status</dt>
                <dd className="mt-1">
                  <StatusBadge status={selectedBooking.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">College</dt>
                <dd className="font-medium text-slate-900">
                  {selectedBooking.college.name}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Course</dt>
                <dd className="font-medium text-slate-900">
                  {selectedBooking.course.name}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Quota &amp; Year</dt>
                <dd className="font-medium text-slate-900">
                  {selectedBooking.quotaType} ({selectedBooking.academicYear})
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Booking Fee</dt>
                <dd className="font-medium text-slate-900">
                  INR {selectedBooking.amount.toLocaleString("en-IN")}
                </dd>
              </div>
              {CONSULTANCY_ENABLED && (
                <div>
                  <dt className="text-xs text-slate-500">Consultancy</dt>
                  <dd className="font-medium text-slate-900">
                    {selectedBooking.consultancy?.name ?? "Direct"}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-slate-500">Payment Status</dt>
                <dd className="font-medium text-slate-900">
                  {selectedBooking.paymentStatus ?? "Not initiated"}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {selectedHold && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Seat Hold Details</h3>
                <p className="text-xs text-slate-500">
                  Created {new Date(selectedHold.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedHold(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Student</dt>
                <dd className="font-medium text-slate-900">
                  {selectedHold.student.fullName}
                </dd>
                <dd className="text-xs text-slate-500">{selectedHold.student.email}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Status</dt>
                <dd className="mt-1">
                  <StatusBadge status={selectedHold.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">College</dt>
                <dd className="font-medium text-slate-900">
                  {selectedHold.college.name}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Course</dt>
                <dd className="font-medium text-slate-900">
                  {selectedHold.course.name}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Quota &amp; Year</dt>
                <dd className="font-medium text-slate-900">
                  {selectedHold.quotaType} ({selectedHold.academicYear})
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Expires At</dt>
                <dd className="font-medium text-slate-900">
                  {new Date(selectedHold.expiresAt).toLocaleString()}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </SuperAdminShell>
  );
}
