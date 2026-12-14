"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BookOpen, Building2, CheckSquare, Globe, Info, Pencil, Plus, Settings2, Users, X } from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  DataTable,
  FormInput,
  FormSelect,
  PageHeader,
  Pagination,
  SearchableSelect,
  SearchInput,
  StatusBadge,
  useToast,
} from "@/components/ui";
import {
  academicsApi,
  ApiClientError,
  collegesApi,
  type CollegeItem,
  type CourseItem,
  type SeatQuotaItem,
} from "@/lib/api-client";

type ViewMode = "courses" | "inventory";

function getQuotaSummary(
  course: CourseItem,
  quotaType: "MANAGEMENT" | "NRI"
): { seatsLabel: string; feeLabel: string | null } {
  const matching = (course.seatQuotas ?? []).filter(
    (q) => q.quotaType === quotaType
  );
  if (matching.length === 0) return { seatsLabel: "—", feeLabel: null };
  const available = matching.reduce((sum, q) => sum + q.availableSeats, 0);
  const total = matching.reduce((sum, q) => sum + q.totalSeats, 0);
  const withFee = matching.find((q) => q.bookingFee !== null && q.bookingFee !== undefined);
  const feeLabel =
    withFee && withFee.bookingFee !== null && withFee.bookingFee !== undefined
      ? `INR ${Number(withFee.bookingFee).toLocaleString("en-IN")}`
      : null;
  return { seatsLabel: `${available}/${total}`, feeLabel };
}

export default function SuperAdminAcademicsPage() {
  const { showToast } = useToast();
  const [view, setView] = useState<ViewMode>("courses");

  // College selector & modal state
  const [colleges, setColleges] = useState<CollegeItem[]>([]);
  const [collegeSearchLoading, setCollegeSearchLoading] = useState(false);
  const [selectedCollegeId, setSelectedCollegeId] = useState("");
  const [selectedCollege, setSelectedCollege] = useState<CollegeItem | null>(null);

  // College Courses Modal (opened when a college is selected)
  const [collegeModalOpen, setCollegeModalOpen] = useState(false);
  const [collegeCourses, setCollegeCourses] = useState<CourseItem[]>([]);
  const [collegeCoursesLoading, setCollegeCoursesLoading] = useState(false);
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [bulkUpdating, setBulkUpdating] = useState(false);

  // Main table state
  const [search, setSearch] = useState("");
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [quotas, setQuotas] = useState<SeatQuotaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  // Add/Edit Course form modal
  const [courseFormOpen, setCourseFormOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null);
  const [savingCourse, setSavingCourse] = useState(false);

  // Set Management & NRI Seats modal
  const [quotaModalCourse, setQuotaModalCourse] = useState<CourseItem | null>(null);
  const [quotaAcademicYear, setQuotaAcademicYear] = useState("2026-27");
  const [managementSeats, setManagementSeats] = useState("");
  const [managementFee, setManagementFee] = useState("");
  const [nriSeats, setNriSeats] = useState("");
  const [nriFee, setNriFee] = useState("");
  const [savingQuotas, setSavingQuotas] = useState(false);

  // Inline seat edit in Seat Inventory tab
  const [editingQuotaId, setEditingQuotaId] = useState<string | null>(null);
  const [editingQuotaSeats, setEditingQuotaSeats] = useState("");
  const [courseForm, setCourseForm] = useState({
    name: "",
    code: "",
    degreeType: "Undergraduate",
    durationYears: "4",
    intakeCapacity: "120",
    tuitionFee: "180000",
    bookingFee: "25000",
    isActive: true,
  });

  const searchColleges = useCallback(async (query: string) => {
    setCollegeSearchLoading(true);
    try {
      const res = await collegesApi.list({
        ...(query ? { search: query } : {}),
        limit: 30,
      });
      setColleges(res.data);
    } catch {
      // Ignore transient search error
    } finally {
      setCollegeSearchLoading(false);
    }
  }, []);

  const loadCoursesForCollege = useCallback(
    async (collegeId: string) => {
      setCollegeCoursesLoading(true);
      setSelectedCourseIds([]);
      try {
        const res = await academicsApi.listCourses({ collegeId, limit: 100 });
        setCollegeCourses(res.data);
      } catch (err) {
        showToast({
          type: "error",
          title: "Could not load college courses",
          message: err instanceof ApiClientError ? err.message : "Network error",
        });
      } finally {
        setCollegeCoursesLoading(false);
      }
    },
    [showToast]
  );

  const loadMainTable = useCallback(async () => {
    setLoading(true);
    try {
      if (view === "courses") {
        const res = await academicsApi.listCourses({
          ...(selectedCollegeId ? { collegeId: selectedCollegeId } : {}),
          ...(search ? { search } : {}),
          page,
          limit: 10,
        });
        setCourses(res.data);
        setTotalPages(res.pagination.totalPages);
        setTotal(res.pagination.total);
      } else {
        const res = await academicsApi.listSeatQuotas({
          ...(search ? { search } : {}),
          page,
          limit: 10,
        });
        setQuotas(res.data);
        setTotalPages(res.pagination.totalPages);
        setTotal(res.pagination.total);
      }
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load data",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [view, selectedCollegeId, search, page, showToast]);

  useEffect(() => {
    void searchColleges("");
  }, [searchColleges]);

  useEffect(() => {
    void loadMainTable();
  }, [loadMainTable]);

  function handleSelectCollege(collegeId: string) {
    setSelectedCollegeId(collegeId);
    setPage(1);
    const found = colleges.find((c) => c.id === collegeId) ?? null;
    setSelectedCollege(found);
    if (collegeId) {
      setCollegeModalOpen(true);
      void loadCoursesForCollege(collegeId);
    }
  }

  function toggleCourseRow(courseId: string) {
    setSelectedCourseIds((prev) =>
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    );
  }

  function toggleAllCourseRows() {
    if (selectedCourseIds.length === collegeCourses.length) {
      setSelectedCourseIds([]);
    } else {
      setSelectedCourseIds(collegeCourses.map((c) => c.id));
    }
  }

  async function handleBulkStatus(isActive: boolean) {
    if (selectedCourseIds.length === 0) return;
    setBulkUpdating(true);
    try {
      await Promise.all(
        selectedCourseIds.map((id) => academicsApi.updateCourse(id, { isActive }))
      );
      showToast({
        type: "success",
        title: isActive ? "Courses activated" : "Courses deactivated",
        message: `${selectedCourseIds.length} course(s) updated.`,
      });
      if (selectedCollegeId) {
        await loadCoursesForCollege(selectedCollegeId);
      }
      void loadMainTable();
    } catch (err) {
      showToast({
        type: "error",
        title: "Update failed",
        message: err instanceof ApiClientError ? err.message : "Could not update courses",
      });
    } finally {
      setBulkUpdating(false);
    }
  }

  function openAddCourse() {
    setEditingCourse(null);
    setCourseForm({
      name: "",
      code: "",
      degreeType: "Undergraduate",
      durationYears: "4",
      intakeCapacity: "120",
      tuitionFee: "180000",
      bookingFee: "25000",
      isActive: true,
    });
    setCourseFormOpen(true);
  }

  function openEditCourse(course: CourseItem) {
    setEditingCourse(course);
    setCourseForm({
      name: course.name,
      code: course.code,
      degreeType: course.degreeType,
      durationYears: String(course.durationYears),
      intakeCapacity: String(course.intakeCapacity),
      tuitionFee: String(course.tuitionFee),
      bookingFee: String(course.bookingFee),
      isActive: course.isActive,
    });
    setCourseFormOpen(true);
  }

  function syncQuotaInputsForYear(course: CourseItem, year: string) {
    const quotas = course.seatQuotas ?? [];
    const mgmt = quotas.find(
      (q) => q.quotaType === "MANAGEMENT" && q.academicYear === year
    );
    const nri = quotas.find(
      (q) => q.quotaType === "NRI" && q.academicYear === year
    );
    setManagementSeats(mgmt ? String(mgmt.totalSeats) : "");
    setManagementFee(
      mgmt && mgmt.bookingFee !== null && mgmt.bookingFee !== undefined
        ? String(mgmt.bookingFee)
        : ""
    );
    setNriSeats(nri ? String(nri.totalSeats) : "");
    setNriFee(
      nri && nri.bookingFee !== null && nri.bookingFee !== undefined
        ? String(nri.bookingFee)
        : ""
    );
  }

  function openQuotaModal(course: CourseItem) {
    const defaultYear = course.seatQuotas?.[0]?.academicYear ?? "2026-27";
    setQuotaModalCourse(course);
    setQuotaAcademicYear(defaultYear);
    syncQuotaInputsForYear(course, defaultYear);
  }

  async function handleSaveCourseQuotas(e: React.FormEvent) {
    e.preventDefault();
    if (!quotaModalCourse) return;

    const year = quotaAcademicYear.trim();
    if (!year) {
      showToast({ type: "error", title: "Academic year is required" });
      return;
    }

    const entries: Array<{
      quotaType: "MANAGEMENT" | "NRI";
      seats: string;
      fee: string;
    }> = [
        { quotaType: "MANAGEMENT", seats: managementSeats.trim(), fee: managementFee.trim() },
        { quotaType: "NRI", seats: nriSeats.trim(), fee: nriFee.trim() },
      ];

    const toSave = entries.filter((item) => item.seats !== "");
    if (toSave.length === 0) {
      showToast({
        type: "error",
        title: "Enter at least one seat count",
        message: "Provide Management seats, NRI seats, or both.",
      });
      return;
    }

    for (const item of toSave) {
      const n = Number(item.seats);
      if (!Number.isInteger(n) || n < 1 || n > 2000) {
        showToast({
          type: "error",
          title: `Invalid ${item.quotaType} seat count`,
          message: "Seat count must be a whole number between 1 and 2000.",
        });
        return;
      }
      if (item.fee !== "") {
        const feeVal = Number(item.fee);
        if (Number.isNaN(feeVal) || feeVal < 0) {
          showToast({
            type: "error",
            title: `Invalid ${item.quotaType} fee`,
            message: "Fee must be 0 or greater.",
          });
          return;
        }
      }
    }

    setSavingQuotas(true);
    try {
      const existingQuotas = quotaModalCourse.seatQuotas ?? [];
      for (const item of toSave) {
        const totalSeats = Number(item.seats);
        const bookingFee = item.fee !== "" ? Number(item.fee) : null;
        const existing = existingQuotas.find(
          (q) => q.quotaType === item.quotaType && q.academicYear === year
        );
        if (existing) {
          await academicsApi.updateSeatQuota(existing.id, { totalSeats, bookingFee });
        } else {
          await academicsApi.createSeatQuota({
            courseId: quotaModalCourse.id,
            academicYear: year,
            quotaType: item.quotaType,
            totalSeats,
            bookingFee,
          });
        }
      }

      showToast({
        type: "success",
        title: "Seat quotas saved",
        message: `Updated Management / NRI seats for ${quotaModalCourse.name}.`,
      });
      setQuotaModalCourse(null);
      if (selectedCollegeId) {
        await loadCoursesForCollege(selectedCollegeId);
      }
      await loadMainTable();
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to save seats",
        message: err instanceof ApiClientError ? err.message : "Could not update quotas",
      });
    } finally {
      setSavingQuotas(false);
    }
  }

  async function handleSaveInlineQuota(id: string) {
    const seats = Number(editingQuotaSeats);
    if (!Number.isInteger(seats) || seats < 1 || seats > 2000) {
      showToast({ type: "error", title: "Enter a valid seat count (1–2000)" });
      return;
    }
    try {
      await academicsApi.updateSeatQuota(id, { totalSeats: seats });
      setEditingQuotaId(null);
      showToast({ type: "success", title: "Seat count updated" });
      await loadMainTable();
    } catch (err) {
      showToast({
        type: "error",
        title: "Update failed",
        message: err instanceof ApiClientError ? err.message : "Could not update seats",
      });
    }
  }

  async function handleSaveCourse(e: React.FormEvent) {
    e.preventDefault();
    const targetCollegeId = editingCourse?.collegeId ?? selectedCollegeId;
    if (!targetCollegeId) return;

    setSavingCourse(true);
    try {
      if (editingCourse) {
        await academicsApi.updateCourse(editingCourse.id, {
          name: courseForm.name,
          code: courseForm.code,
          degreeType: courseForm.degreeType,
          durationYears: Number(courseForm.durationYears),
          intakeCapacity: Number(courseForm.intakeCapacity),
          tuitionFee: Number(courseForm.tuitionFee),
          bookingFee: Number(courseForm.bookingFee),
          isActive: courseForm.isActive,
        });
        showToast({ type: "success", title: "Course updated", message: courseForm.name });
      } else {
        await academicsApi.createCourse({
          collegeId: targetCollegeId,
          name: courseForm.name,
          code: courseForm.code,
          degreeType: courseForm.degreeType,
          durationYears: Number(courseForm.durationYears),
          intakeCapacity: Number(courseForm.intakeCapacity),
          tuitionFee: Number(courseForm.tuitionFee),
          bookingFee: Number(courseForm.bookingFee),
        });
        showToast({ type: "success", title: "Course added", message: courseForm.name });
      }
      setCourseFormOpen(false);
      if (selectedCollegeId) {
        await loadCoursesForCollege(selectedCollegeId);
      }
      void loadMainTable();
    } catch (err) {
      showToast({
        type: "error",
        title: "Save failed",
        message: err instanceof ApiClientError ? err.message : "Could not save course",
      });
    } finally {
      setSavingCourse(false);
    }
  }

  return (
    <SuperAdminShell>
      <PageHeader
        title="Academics & Courses"
        description="Select a college from the dropdown to view and manage its courses in a simple row-wise view."
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "Academics & Courses" },
        ]}
      />

      {/* Simple College Selector Card */}
      <div className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="grid items-end gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <SearchableSelect
              label="Select College (Optional)"
              value={selectedCollegeId}
              onChange={handleSelectCollege}
              onSearchChange={searchColleges}
              loading={collegeSearchLoading}
              placeholder="Search and pick a college to view its courses..."
              options={colleges.map((c) => ({
                label: c.name,
                sublabel: `${c.code} • ${c.city}, ${c.state}`,
                value: c.id,
              }))}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedCollegeId && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setCollegeModalOpen(true);
                    void loadCoursesForCollege(selectedCollegeId);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  <BookOpen className="h-4 w-4" />
                  View College Courses
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCollegeId("");
                    setSelectedCollege(null);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Clear
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* View Switcher & Search */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setPage(1);
              setView("courses");
            }}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium ${view === "courses"
              ? "bg-blue-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-100"
              }`}
          >
            Courses
          </button>
          <button
            type="button"
            onClick={() => {
              setPage(1);
              setView("inventory");
            }}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium ${view === "inventory"
              ? "bg-blue-600 text-white"
              : "bg-white text-slate-600 hover:bg-slate-100"
              }`}
          >
            Seat Inventory
          </button>
        </div>

        <SearchInput
          value={search}
          onChange={(val) => {
            setPage(1);
            setSearch(val);
          }}
          placeholder="Search courses or colleges..."
          className="w-full sm:w-72"
        />
      </div>

      {/* Main Table */}
      {view === "courses" ? (
        <DataTable
          loading={loading}
          data={courses}
          rowKey={(r) => r.id}
          emptyTitle="No courses found"
          emptyDescription="Select a college above to add or inspect its courses."
          columns={[
            {
              key: "name",
              header: "Course & College",
              render: (r) => (
                <div className="max-w-xs">
                  <p className="truncate font-medium text-slate-900" title={r.name}>
                    {r.name}
                  </p>
                  <p className="truncate text-xs text-slate-500" title={r.college.name}>
                    {r.college.name} &bull; {r.code}
                  </p>
                </div>
              ),
            },
            {
              key: "intake",
              header: "Intake & Fee",
              render: (r) => (
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    {r.intakeCapacity} seats
                  </p>
                  <p className="text-xs text-slate-500">
                    INR {Number(r.tuitionFee).toLocaleString("en-IN")}
                  </p>
                </div>
              ),
            },
            {
              key: "quotas",
              header: "Mgmt / NRI Quotas",
              render: (r) => {
                const mgmt = getQuotaSummary(r, "MANAGEMENT");
                const nri = getQuotaSummary(r, "NRI");
                return (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium ${mgmt.seatsLabel === "—"
                        ? "bg-slate-100 text-slate-500"
                        : "bg-blue-50 text-blue-700"
                        }`}
                    >
                      <div>Mgmt: {mgmt.seatsLabel}</div>
                      {mgmt.feeLabel && (
                        <div className="text-[11px] font-normal opacity-90">
                          {mgmt.feeLabel}
                        </div>
                      )}
                    </div>
                    <div
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium ${nri.seatsLabel === "—"
                        ? "bg-slate-100 text-slate-500"
                        : "bg-emerald-50 text-emerald-700"
                        }`}
                    >
                      <div>NRI: {nri.seatsLabel}</div>
                      {nri.feeLabel && (
                        <div className="text-[11px] font-normal opacity-90">
                          {nri.feeLabel}
                        </div>
                      )}
                    </div>
                  </div>
                );
              },
            },
            {
              key: "status",
              header: "Status",
              render: (r) => <StatusBadge status={r.isActive ? "ACTIVE" : "INACTIVE"} />,
            },
            {
              key: "actions",
              header: "Actions",
              render: (r) => (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openQuotaModal(r)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-blue-700"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    Set Seats
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditCourse(r)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                </div>
              ),
            },
          ]}
        />
      ) : (
        <DataTable
          loading={loading}
          data={quotas}
          rowKey={(r) => r.id}
          columns={[
            {
              key: "course",
              header: "Course & College",
              render: (r) => (
                <div className="max-w-sm">
                  <p className="font-medium text-slate-900">{r.course.name}</p>
                  <p className="truncate text-xs text-slate-500" title={r.course.college.name}>
                    {r.course.college.name}
                  </p>
                </div>
              ),
            },
            {
              key: "quota",
              header: "Quota & Year",
              render: (r) => (
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.quotaType} variant="info" />
                  <span className="text-xs text-slate-500">{r.academicYear}</span>
                </div>
              ),
            },
            {
              key: "total",
              header: "Seats (Avail / Total)",
              render: (r) =>
                editingQuotaId === r.id ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={2000}
                      value={editingQuotaSeats}
                      onChange={(e) => setEditingQuotaSeats(e.target.value)}
                      className="w-20 rounded border border-slate-300 px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveInlineQuota(r.id)}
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
                  <span className="text-sm font-medium text-slate-800">
                    {r.availableSeats} / {r.totalSeats}
                  </span>
                ),
            },
            { key: "booked", header: "Booked", render: (r) => r.bookedSeats },
            {
              key: "actions",
              header: "Actions",
              render: (r) => (
                <button
                  type="button"
                  onClick={() => {
                    setEditingQuotaId(r.id);
                    setEditingQuotaSeats(String(r.totalSeats));
                  }}
                  className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200"
                >
                  Update Seats
                </button>
              ),
            },
          ]}
        />
      )}

      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={setPage}
      />

      {/* Selected College Courses Modal (Row-wise Selection) */}
      {collegeModalOpen && selectedCollege && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[88vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">
                    {selectedCollege.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedCollege.code} &bull; {selectedCollege.city}, {selectedCollege.state}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCollegeModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-6 py-3">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <CheckSquare className="h-4 w-4 text-blue-600" />
                <span>
                  {selectedCourseIds.length} of {collegeCourses.length} course(s) selected
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedCourseIds.length > 0 && (
                  <>
                    <button
                      type="button"
                      disabled={bulkUpdating}
                      onClick={() => void handleBulkStatus(true)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      Activate Selected
                    </button>
                    <button
                      type="button"
                      disabled={bulkUpdating}
                      onClick={() => void handleBulkStatus(false)}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      Deactivate Selected
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={openAddCourse}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Course
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {collegeCoursesLoading ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  Loading courses...
                </p>
              ) : collegeCourses.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center">
                  <p className="text-sm font-medium text-slate-800">
                    No courses listed for this college yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Click &ldquo;Add Course&rdquo; above to add a course to {selectedCollege.name}.
                  </p>
                </div>
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="w-10 px-4 py-3">
                          <input
                            type="checkbox"
                            checked={
                              collegeCourses.length > 0 &&
                              selectedCourseIds.length === collegeCourses.length
                            }
                            onChange={toggleAllCourseRows}
                            aria-label="Select all courses"
                            className="h-4 w-4 rounded border-slate-300 text-blue-600"
                          />
                        </th>
                        <th className="px-4 py-3">Course</th>
                        <th className="px-4 py-3">Intake</th>
                        <th className="px-4 py-3">Tuition Fee</th>
                        <th className="px-4 py-3">Booking Fee</th>
                        <th className="px-4 py-3">Mgmt / NRI</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {collegeCourses.map((course) => {
                        const checked = selectedCourseIds.includes(course.id);
                        return (
                          <tr
                            key={course.id}
                            onClick={() => toggleCourseRow(course.id)}
                            className={`cursor-pointer transition-colors ${checked ? "bg-blue-50/60" : "hover:bg-slate-50"
                              }`}
                          >
                            <td
                              className="px-4 py-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleCourseRow(course.id)}
                                aria-label={`Select ${course.name}`}
                                className="h-4 w-4 rounded border-slate-300 text-blue-600"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">{course.name}</p>
                              <p className="text-xs text-slate-500">
                                {course.code} &bull; {course.degreeType} ({course.durationYears} yrs)
                              </p>
                            </td>
                            <td className="px-4 py-3 text-slate-700">
                              {course.intakeCapacity}
                            </td>
                            <td className="px-4 py-3 text-slate-700">
                              INR {Number(course.tuitionFee).toLocaleString("en-IN")}
                            </td>
                            <td className="px-4 py-3 text-slate-700">
                              INR {Number(course.bookingFee).toLocaleString("en-IN")}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-700">
                              <div>
                                Mgmt: {getQuotaSummary(course, "MANAGEMENT").seatsLabel}
                                {getQuotaSummary(course, "MANAGEMENT").feeLabel
                                  ? ` (${getQuotaSummary(course, "MANAGEMENT").feeLabel})`
                                  : ""}
                              </div>
                              <div>
                                NRI: {getQuotaSummary(course, "NRI").seatsLabel}
                                {getQuotaSummary(course, "NRI").feeLabel
                                  ? ` (${getQuotaSummary(course, "NRI").feeLabel})`
                                  : ""}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge
                                status={course.isActive ? "ACTIVE" : "INACTIVE"}
                              />
                            </td>
                            <td
                              className="px-4 py-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => openQuotaModal(course)}
                                  className="text-xs font-medium text-emerald-700 hover:underline"
                                >
                                  Set Seats
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditCourse(course)}
                                  className="text-xs font-medium text-blue-600 hover:underline"
                                >
                                  Edit
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Course Modal */}
      {courseFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                {editingCourse ? "Edit Course" : "Add Course"}
              </h3>
              <button
                type="button"
                onClick={() => setCourseFormOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCourse} className="grid gap-4 sm:grid-cols-2">
              <FormInput
                label="Course Name"
                value={courseForm.name}
                onChange={(e) => setCourseForm({ ...courseForm, name: e.target.value })}
                required
              />
              <FormInput
                label="Course Code"
                value={courseForm.code}
                onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })}
                required
              />
              <FormSelect
                label="Degree Type"
                value={courseForm.degreeType}
                onChange={(e) =>
                  setCourseForm({ ...courseForm, degreeType: e.target.value })
                }
                options={[
                  { label: "Undergraduate", value: "Undergraduate" },
                  { label: "Postgraduate", value: "Postgraduate" },
                  { label: "Diploma", value: "Diploma" },
                ]}
              />
              <FormInput
                label="Duration (Years)"
                type="number"
                value={courseForm.durationYears}
                onChange={(e) =>
                  setCourseForm({ ...courseForm, durationYears: e.target.value })
                }
                required
              />
              <FormInput
                label="Intake Capacity"
                type="number"
                value={courseForm.intakeCapacity}
                onChange={(e) =>
                  setCourseForm({ ...courseForm, intakeCapacity: e.target.value })
                }
                required
              />
              <FormInput
                label="Tuition Fee (INR)"
                type="number"
                value={courseForm.tuitionFee}
                onChange={(e) =>
                  setCourseForm({ ...courseForm, tuitionFee: e.target.value })
                }
                required
              />
              <FormInput
                label="Booking Fee (INR)"
                type="number"
                value={courseForm.bookingFee}
                onChange={(e) =>
                  setCourseForm({ ...courseForm, bookingFee: e.target.value })
                }
                required
              />
              {editingCourse && (
                <FormSelect
                  label="Status"
                  value={courseForm.isActive ? "ACTIVE" : "INACTIVE"}
                  onChange={(e) =>
                    setCourseForm({
                      ...courseForm,
                      isActive: e.target.value === "ACTIVE",
                    })
                  }
                  options={[
                    { label: "Active", value: "ACTIVE" },
                    { label: "Inactive", value: "INACTIVE" },
                  ]}
                />
              )}
              <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setCourseFormOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCourse}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {savingCourse
                    ? "Saving..."
                    : editingCourse
                      ? "Save Changes"
                      : "Create Course"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Set Management & NRI Seats Modal */}
      {quotaModalCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <Settings2 className="h-4 w-4" />
                </div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Set Management &amp; NRI Seats
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setQuotaModalCourse(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-4 rounded-xl bg-blue-50/70 px-4 py-3">
              <p className="text-sm font-semibold text-slate-900">
                {quotaModalCourse.name}
              </p>
              <p className="text-xs text-slate-600">
                ({quotaModalCourse.college.name})
              </p>
            </div>

            <form onSubmit={handleSaveCourseQuotas} className="space-y-4">
              <FormInput
                label="Academic Year"
                placeholder="e.g. 2026-27"
                value={quotaAcademicYear}
                onChange={(e) => {
                  const year = e.target.value;
                  setQuotaAcademicYear(year);
                  syncQuotaInputsForYear(quotaModalCourse, year.trim());
                }}
                required
              />

              <div className="grid gap-5 sm:grid-cols-2 sm:divide-x sm:divide-slate-200">
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-100 text-blue-600">
                      <Users className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-sm font-semibold text-slate-800">
                      Management Seats
                    </span>
                  </div>
                  <FormInput
                    label="Seats Count"
                    type="number"
                    min={1}
                    max={2000}
                    placeholder="e.g. 40"
                    value={managementSeats}
                    onChange={(e) => setManagementSeats(e.target.value)}
                  />
                  <FormInput
                    label="Management Fee (INR)"
                    type="number"
                    min={0}
                    placeholder="e.g. 50000"
                    value={managementFee}
                    onChange={(e) => setManagementFee(e.target.value)}
                  />
                </div>

                <div className="space-y-3 sm:pl-5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                      <Globe className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-sm font-semibold text-slate-800">
                      NRI Seats
                    </span>
                  </div>
                  <FormInput
                    label="Seats Count"
                    type="number"
                    min={1}
                    max={2000}
                    placeholder="e.g. 20"
                    value={nriSeats}
                    onChange={(e) => setNriSeats(e.target.value)}
                  />
                  <FormInput
                    label="NRI Fee (INR)"
                    type="number"
                    min={0}
                    placeholder="e.g. 200000"
                    value={nriFee}
                    onChange={(e) => setNriFee(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                <Info className="h-4 w-4 shrink-0 text-blue-600" />
                <span>
                  Fees are per seat and applicable only for the selected quota.
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setQuotaModalCourse(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingQuotas}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {savingQuotas ? "Updating..." : "Update Quota"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </SuperAdminShell>
  );
}
