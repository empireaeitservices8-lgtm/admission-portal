"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarRange, Plus, Save } from "lucide-react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import {
  DataTable,
  FormInput,
  FormSelect,
  PageHeader,
  StatusBadge,
  useToast,
} from "@/components/ui";
import {
  academicsApi,
  ApiClientError,
  collegesApi,
  type CourseItem,
  type SeatQuotaItem,
} from "@/lib/api-client";
import { CONSULTANCY_ENABLED } from "@/lib/features";

function toDateInputValue(iso?: string | null) {
  if (!iso) return "";
  return new Date(iso).toISOString().slice(0, 10);
}

export default function CollegeAdminInventoryPage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [savingWindow, setSavingWindow] = useState(false);

  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [quotas, setQuotas] = useState<SeatQuotaItem[]>([]);

  const [courseId, setCourseId] = useState("");
  const [academicYear, setAcademicYear] = useState("2026-27");
  const [quotaType, setQuotaType] = useState("GENERAL");
  const [totalSeats, setTotalSeats] = useState("60");
  const [savingQuota, setSavingQuota] = useState(false);

  const [editingQuotaId, setEditingQuotaId] = useState<string | null>(null);
  const [editingSeats, setEditingSeats] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [colRes, coursesRes, quotasRes] = await Promise.all([
        collegesApi.getMine(),
        academicsApi.listCourses({ limit: 100 }),
        academicsApi.listSeatQuotas({ limit: 100 }),
      ]);
      setStartDate(toDateInputValue(colRes.data.admissionStartDate));
      setEndDate(toDateInputValue(colRes.data.admissionEndDate));
      setCourses(coursesRes.data);
      setQuotas(quotasRes.data);
      if (coursesRes.data.length > 0 && !courseId) {
        setCourseId(coursesRes.data[0]!.id);
      }
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load inventory",
        message: err instanceof ApiClientError ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [courseId, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSaveWindow(e: React.FormEvent) {
    e.preventDefault();
    if (startDate && endDate && endDate < startDate) {
      showToast({
        type: "error",
        title: "Invalid dates",
        message: "Closing date must be on or after starting date.",
      });
      return;
    }
    setSavingWindow(true);
    try {
      await collegesApi.updateMine({
        admissionStartDate: startDate ? new Date(`${startDate}T00:00:00.000Z`).toISOString() : null,
        admissionEndDate: endDate ? new Date(`${endDate}T23:59:59.000Z`).toISOString() : null,
      });
      showToast({
        type: "success",
        title: "Admission window saved",
        message: "Starting and closing dates updated for your college.",
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to save dates",
        message: err instanceof ApiClientError ? err.message : undefined,
      });
    } finally {
      setSavingWindow(false);
    }
  }

  async function handleAddQuota(e: React.FormEvent) {
    e.preventDefault();
    if (!courseId) return;
    setSavingQuota(true);
    try {
      await academicsApi.createSeatQuota({
        courseId,
        academicYear: academicYear.trim(),
        quotaType,
        totalSeats: Number(totalSeats) || 1,
      });
      showToast({ type: "success", title: "Seat inventory added" });
      await loadData();
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to add seat quota",
        message: err instanceof ApiClientError ? err.message : undefined,
      });
    } finally {
      setSavingQuota(false);
    }
  }

  async function handleSaveQuotaSeats(id: string) {
    const seats = Number(editingSeats);
    if (!Number.isInteger(seats) || seats < 1) {
      showToast({ type: "error", title: "Enter a valid seat count (>= 1)" });
      return;
    }
    try {
      await academicsApi.updateSeatQuota(id, { totalSeats: seats });
      setEditingQuotaId(null);
      showToast({ type: "success", title: "Seat count updated" });
      await loadData();
    } catch (err) {
      showToast({
        type: "error",
        title: "Update failed",
        message: err instanceof ApiClientError ? err.message : undefined,
      });
    }
  }

  return (
    <CollegeAdminShell>
      <PageHeader
        title="Admission Dates & Seat Inventory"
        description="Set your college admission starting and closing dates and manage available seats per course. Courses with 0 available seats are automatically hidden from students."
        breadcrumbs={[
          { label: "College Portal", href: "/college-admin" },
          { label: "Admission Dates & Seats" },
        ]}
      />

      <div className="space-y-8">
        {/* Per-college admission window */}
        <form
          onSubmit={handleSaveWindow}
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <div className="mb-4 flex items-center gap-2">
            <CalendarRange className="h-5 w-5 text-blue-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                College Admission Window
              </h2>
              <p className="text-xs text-slate-500">
                Applies across all courses offered by your college.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3 sm:items-end">
            <FormInput
              label="Admission Starting Date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <FormInput
              label="Admission Closing Date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
            <button
              type="submit"
              disabled={savingWindow || loading}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {savingWindow ? "Saving..." : "Save Dates"}
            </button>
          </div>
        </form>

        {/* Add available seats for a course */}
        <form
          onSubmit={handleAddQuota}
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <h2 className="mb-4 text-base font-semibold text-slate-900">
            Add Available Seats for a Course
          </h2>
          <div className="grid gap-4 sm:grid-cols-4 sm:items-end">
            <FormSelect
              label="Course"
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              options={
                courses.length > 0
                  ? courses.map((c) => ({ label: `${c.name} (${c.code})`, value: c.id }))
                  : [{ label: "Add a course first", value: "" }]
              }
            />
            <FormInput
              label="Academic Year"
              placeholder="e.g. 2026-27"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              required
            />
            <FormSelect
              label="Quota Type"
              value={quotaType}
              onChange={(e) => setQuotaType(e.target.value)}
              options={[
                { label: "General", value: "GENERAL" },
                { label: "Management", value: "MANAGEMENT" },
                { label: "NRI", value: "NRI" },
                ...(CONSULTANCY_ENABLED
                  ? [{ label: "Consultancy", value: "CONSULTANCY" }]
                  : []),
                { label: "Scholarship", value: "SCHOLARSHIP" },
              ]}
            />
            <FormInput
              label="Total Seats"
              type="number"
              min={1}
              max={2000}
              value={totalSeats}
              onChange={(e) => setTotalSeats(e.target.value)}
              required
            />
          </div>
          <div className="mt-4">
            <button
              type="submit"
              disabled={savingQuota || !courseId}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {savingQuota ? "Adding..." : "Add Seat Quota"}
            </button>
          </div>
        </form>

        {/* Live seat inventory table */}
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Seat Inventory ({quotas.length})
          </h2>
          <DataTable
            data={quotas}
            rowKey={(r) => r.id}
            loading={loading}
            emptyTitle="No seat quotas configured"
            emptyDescription="Add available seats for your courses above."
            columns={[
              {
                key: "course",
                header: "Course",
                render: (r) => `${r.course.name} (${r.course.code})`,
              },
              { key: "year", header: "Academic Year", render: (r) => r.academicYear },
              {
                key: "quota",
                header: "Quota",
                render: (r) => <StatusBadge status={r.quotaType} variant="info" />,
              },
              {
                key: "total",
                header: "Total Seats",
                render: (r) =>
                  editingQuotaId === r.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        value={editingSeats}
                        onChange={(e) => setEditingSeats(e.target.value)}
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveQuotaSeats(r.id)}
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingQuotaId(null)}
                        className="text-xs text-slate-500 hover:underline"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    r.totalSeats
                  ),
              },
              {
                key: "available",
                header: "Available",
                render: (r) => (
                  <span
                    className={
                      r.availableSeats <= 0
                        ? "font-semibold text-rose-600"
                        : "font-semibold text-emerald-700"
                    }
                  >
                    {r.availableSeats}
                  </span>
                ),
              },
              { key: "held", header: "Blocked / Held", render: (r) => r.heldSeats },
              {
                key: "status",
                header: "Status",
                render: (r) =>
                  r.availableSeats <= 0 ? (
                    <StatusBadge status="Full (Hidden)" variant="warning" />
                  ) : (
                    <StatusBadge status="Open" variant="success" />
                  ),
              },
              {
                key: "actions",
                header: "Actions",
                render: (r) => (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingQuotaId(r.id);
                      setEditingSeats(String(r.totalSeats));
                    }}
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    Update Seats
                  </button>
                ),
              },
            ]}
          />
        </div>
      </div>
    </CollegeAdminShell>
  );
}
