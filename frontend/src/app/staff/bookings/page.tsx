"use client";

import React, { useCallback, useEffect, useState } from "react";
import { StaffShell } from "@/components/dashboards/StaffShell";
import {
  DataTable,
  PageHeader,
  Pagination,
  StatusBadge,
  useToast,
} from "@/components/ui";
import {
  ApiClientError,
  bookingsApi,
  type SeatBookingRecord,
} from "@/lib/api-client";

export default function StaffBookingsPage() {
  const { showToast } = useToast();
  const [bookings, setBookings] = useState<SeatBookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const fetchBookings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await bookingsApi.list({ page, limit: 10 });
      setBookings(res.data.items);
      setTotalPages(res.data.pagination.totalPages);
      setTotal(res.data.pagination.total);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load bookings",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [page, showToast]);

  useEffect(() => {
    void fetchBookings();
  }, [fetchBookings]);

  return (
    <StaffShell>
      <PageHeader
        title="Booking Status"
        description="Monitor seat hold and booking payment status for your consultancy students."
        breadcrumbs={[{ label: "Staff Portal", href: "/staff" }, { label: "Bookings" }]}
      />

      <DataTable
        loading={loading}
        data={bookings}
        rowKey={(r) => r.id}
        emptyTitle="No bookings found"
        emptyDescription="Seat bookings created under your consultancy will appear here."
        columns={[
          { key: "code", header: "Booking Code", render: (r) => r.bookingCode },
          { key: "student", header: "Student", render: (r) => r.student.fullName },
          { key: "college", header: "College", render: (r) => r.college.name },
          { key: "course", header: "Course", render: (r) => r.course.name },
          {
            key: "status",
            header: "Status",
            render: (r) => <StatusBadge status={r.status} />,
          },
        ]}
      />
      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={setPage}
      />
    </StaffShell>
  );
}
