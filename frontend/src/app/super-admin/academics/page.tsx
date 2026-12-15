"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  FormInput,
  FormSelect,
  PageHeader,
  SearchInput,
  useToast,
} from "@/components/ui";
import {
  academicsApi,
  ApiClientError,
  collegesApi,
  type CollegeItem,
  type CourseItem,
} from "@/lib/api-client";

interface CourseDraft {
  mgmtSeats: string;
  mgmtFee: string;
  nriSeats: string;
  nriFee: string;
}

function toDateInputValue(iso?: string | null): string {
  if (!iso) return "";
  return new Date(iso).toISOString().slice(0, 10);
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getWindowBadge(start?: string | null, end?: string | null): {
  label: "Open" | "Upcoming" | "Closed" | "Not Set";
  classes: string;
} {
  if (!start || !end) {
    return { label: "Not Set", classes: "bg-slate-100 text-slate-500" };
  }
  const now = Date.now();
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (now < s) {
    return { label: "Upcoming", classes: "bg-blue-50 text-blue-700" };
  }
  if (now > e) {
    return { label: "Closed", classes: "bg-slate-100 text-slate-600" };
  }
  return { label: "Open", classes: "bg-emerald-50 text-emerald-700" };
}

function buildDrafts(
  courses: CourseItem[],
  academicYear: string
): Record<string, CourseDraft> {
  const map: Record<string, CourseDraft> = {};
  for (const c of courses) {
    const quotas = c.seatQuotas ?? [];
    const mgmt =
      quotas.find((q) => q.quotaType === "MANAGEMENT" && q.academicYear === academicYear) ??
      quotas.find((q) => q.quotaType === "MANAGEMENT");
    const nri =
      quotas.find((q) => q.quotaType === "NRI" && q.academicYear === academicYear) ??
      quotas.find((q) => q.quotaType === "NRI");

    map[c.id] = {
      mgmtSeats: mgmt ? String(mgmt.totalSeats) : "0",
      mgmtFee:
        mgmt && mgmt.bookingFee !== null && mgmt.bookingFee !== undefined
          ? String(mgmt.bookingFee)
          : "",
      nriSeats: nri ? String(nri.totalSeats) : "0",
      nriFee:
        nri && nri.bookingFee !== null && nri.bookingFee !== undefined
          ? String(nri.bookingFee)
          : "",
    };
  }
  return map;
}

export default function SuperAdminAcademicsPage() {
  const { showToast } = useToast();

  // Left panel: colleges list
  const [collegeSearch, setCollegeSearch] = useState("");
  const [colleges, setColleges] = useState<CollegeItem[]>([]);
  const [collegesLoading, setCollegesLoading] = useState(true);
  const [selectedCollegeId, setSelectedCollegeId] = useState("");

  // Right panel: selected college courses & drafts
  const [academicYear, setAcademicYear] = useState("2026-27");
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [coursesLoading, setCoursesLoading] = useState(false);

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [drafts, setDrafts] = useState<Record<string, CourseDraft>>({});
  const [savingAll, setSavingAll] = useState(false);

  // Add/Edit Course modal
  const [courseFormOpen, setCourseFormOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null);
  const [savingCourse, setSavingCourse] = useState(false);
  const [courseForm, setCourseForm] = useState({
    name: "",
    code: "",
    degreeType: "Undergraduate",
    durationYears: "3",
    intakeCapacity: "60",
    tuitionFee: "50000",
    bookingFee: "10000",
    isActive: true,
  });

  const loadColleges = useCallback(async () => {
    setCollegesLoading(true);
    try {
      const res = await collegesApi.list({
        ...(collegeSearch.trim() ? { search: collegeSearch.trim() } : {}),
        limit: 50,
      });
      setColleges(res.data);
      setSelectedCollegeId((prev) => {
        if (prev && res.data.some((c) => c.id === prev)) return prev;
        return res.data[0]?.id ?? "";
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load colleges",
        message: err instanceof ApiClientError ? err.message : undefined,
      });
    } finally {
      setCollegesLoading(false);
    }
  }, [collegeSearch, showToast]);

  const selectedCollege = useMemo(
    () => colleges.find((c) => c.id === selectedCollegeId) ?? null,
    [colleges, selectedCollegeId]
  );

  const loadSelectedCollegeCourses = useCallback(
    async (collegeId: string) => {
      if (!collegeId) {
        setCourses([]);
        setDrafts({});
        return;
      }
      setCoursesLoading(true);
      try {
        const res = await academicsApi.listCourses({ collegeId, limit: 100 });
        setCourses(res.data);
        setDrafts(buildDrafts(res.data, academicYear));
      } catch (err) {
        showToast({
          type: "error",
          title: "Failed to load courses",
          message: err instanceof ApiClientError ? err.message : undefined,
        });
      } finally {
        setCoursesLoading(false);
      }
    },
    [academicYear, showToast]
  );

  useEffect(() => {
    void loadColleges();
  }, [loadColleges]);

  useEffect(() => {
    if (selectedCollege) {
      setStartDate(toDateInputValue(selectedCollege.admissionStartDate));
      setEndDate(toDateInputValue(selectedCollege.admissionEndDate));
      void loadSelectedCollegeCourses(selectedCollege.id);
    }
  }, [selectedCollege, loadSelectedCollegeCourses]);

  function updateDraft(courseId: string, patch: Partial<CourseDraft>) {
    setDrafts((prev) => ({
      ...prev,
      [courseId]: {
        ...(prev[courseId] ?? {
          mgmtSeats: "0",
          mgmtFee: "",
          nriSeats: "0",
          nriFee: "",
        }),
        ...patch,
      },
    }));
  }

  function handleDiscard() {
    if (!selectedCollege) return;
    setStartDate(toDateInputValue(selectedCollege.admissionStartDate));
    setEndDate(toDateInputValue(selectedCollege.admissionEndDate));
    setDrafts(buildDrafts(courses, academicYear));
    showToast({ type: "info", title: "Changes discarded" });
  }

  async function handleSaveAll() {
    if (!selectedCollege) return;
    if (startDate && endDate && endDate < startDate) {
      showToast({
        type: "error",
        title: "Invalid admission dates",
        message: "Admission closing date must be on or after opening date.",
      });
      return;
    }

    setSavingAll(true);
    try {
      // 1. Update college admission window if changed
      const origStart = toDateInputValue(selectedCollege.admissionStartDate);
      const origEnd = toDateInputValue(selectedCollege.admissionEndDate);
      if (startDate !== origStart || endDate !== origEnd) {
        await collegesApi.update(selectedCollege.id, {
          admissionStartDate: startDate
            ? new Date(`${startDate}T00:00:00.000Z`).toISOString()
            : null,
          admissionEndDate: endDate
            ? new Date(`${endDate}T23:59:59.000Z`).toISOString()
            : null,
        });
      }

      // 2. Save changed Management & NRI quotas per course
      const origDrafts = buildDrafts(courses, academicYear);
      for (const course of courses) {
        const d = drafts[course.id];
        const orig = origDrafts[course.id];
        if (!d || !orig) continue;

        const existingQuotas = course.seatQuotas ?? [];

        // Management
        if (d.mgmtSeats !== orig.mgmtSeats || d.mgmtFee !== orig.mgmtFee) {
          const seats = Number(d.mgmtSeats);
          const fee = d.mgmtFee.trim() === "" ? null : Number(d.mgmtFee);
          if (!Number.isInteger(seats) || seats < 0 || seats > 2000) {
            throw new Error(`Invalid Management seat count for ${course.name}`);
          }
          if (fee !== null && (Number.isNaN(fee) || fee < 0)) {
            throw new Error(`Invalid Management blocking fee for ${course.name}`);
          }
          const existingMgmt =
            existingQuotas.find(
              (q) => q.quotaType === "MANAGEMENT" && q.academicYear === academicYear
            ) ?? existingQuotas.find((q) => q.quotaType === "MANAGEMENT");

          if (existingMgmt) {
            if (seats >= 1) {
              await academicsApi.updateSeatQuota(existingMgmt.id, {
                totalSeats: seats,
                bookingFee: fee,
              });
            }
          } else if (seats >= 1) {
            await academicsApi.createSeatQuota({
              courseId: course.id,
              academicYear,
              quotaType: "MANAGEMENT",
              totalSeats: seats,
              bookingFee: fee,
            });
          }
        }

        // NRI
        if (d.nriSeats !== orig.nriSeats || d.nriFee !== orig.nriFee) {
          const seats = Number(d.nriSeats);
          const fee = d.nriFee.trim() === "" ? null : Number(d.nriFee);
          if (!Number.isInteger(seats) || seats < 0 || seats > 2000) {
            throw new Error(`Invalid NRI seat count for ${course.name}`);
          }
          if (fee !== null && (Number.isNaN(fee) || fee < 0)) {
            throw new Error(`Invalid NRI blocking fee for ${course.name}`);
          }
          const existingNri =
            existingQuotas.find(
              (q) => q.quotaType === "NRI" && q.academicYear === academicYear
            ) ?? existingQuotas.find((q) => q.quotaType === "NRI");

          if (existingNri) {
            if (seats >= 1) {
              await academicsApi.updateSeatQuota(existingNri.id, {
                totalSeats: seats,
                bookingFee: fee,
              });
            }
          } else if (seats >= 1) {
            await academicsApi.createSeatQuota({
              courseId: course.id,
              academicYear,
              quotaType: "NRI",
              totalSeats: seats,
              bookingFee: fee,
            });
          }
        }
      }

      showToast({
        type: "success",
        title: "Changes saved",
        message: `Updated ${selectedCollege.name}.`,
      });
      await Promise.all([
        loadColleges(),
        loadSelectedCollegeCourses(selectedCollege.id),
      ]);
    } catch (err) {
      showToast({
        type: "error",
        title: "Save failed",
        message:
          err instanceof ApiClientError || err instanceof Error
            ? err.message
            : "Could not save changes",
      });
    } finally {
      setSavingAll(false);
    }
  }

  function openAddCourse() {
    setEditingCourse(null);
    setCourseForm({
      name: "",
      code: "",
      degreeType: "Undergraduate",
      durationYears: "3",
      intakeCapacity: "60",
      tuitionFee: "50000",
      bookingFee: "10000",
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
          bookingFee: Number(courseForm.bookingFee),
          isActive: courseForm.isActive,
        });
        showToast({ type: "success", title: "Course updated", message: courseForm.name });
      } else {
        await academicsApi.createCourse({
          collegeId: targetCollegeId,
          name: courseForm.name,
          code: courseForm.code || undefined,
          degreeType: courseForm.degreeType,
          durationYears: Number(courseForm.durationYears),
          intakeCapacity: Number(courseForm.intakeCapacity),
          tuitionFee: Number(courseForm.tuitionFee),
          bookingFee: Number(courseForm.bookingFee),
        });
        showToast({ type: "success", title: "Course added", message: courseForm.name });
      }
      setCourseFormOpen(false);
      await Promise.all([loadColleges(), loadSelectedCollegeCourses(targetCollegeId)]);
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

  const totals = useMemo(() => {
    let totalIntake = 0;
    let totalMgmt = 0;
    let totalNri = 0;
    for (const c of courses) {
      totalIntake += c.intakeCapacity;
      const d = drafts[c.id];
      totalMgmt += Math.max(0, Number(d?.mgmtSeats || 0) || 0);
      totalNri += Math.max(0, Number(d?.nriSeats || 0) || 0);
    }
    const totalGeneral = Math.max(0, totalIntake - totalMgmt - totalNri);
    return { totalIntake, totalMgmt, totalNri, totalGeneral };
  }, [courses, drafts]);

  const liveWindowBadge = getWindowBadge(
    startDate ? `${startDate}T00:00:00.000Z` : null,
    endDate ? `${endDate}T23:59:59.000Z` : null
  );

  return (
    <SuperAdminShell>
      <PageHeader
        title="Academics & Courses"
        description="Pick a college, set its admission window, then split each course's intake into Management and NRI seats."
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "Academics & Courses" },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Panel: Colleges List */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-4 xl:col-span-3">
          <SearchInput
            value={collegeSearch}
            onChange={setCollegeSearch}
            placeholder="Search colleges..."
            className="mb-3"
          />

          <div className="max-h-[70vh] space-y-2.5 overflow-y-auto pr-1">
            {collegesLoading ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Loading colleges...
              </p>
            ) : colleges.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No colleges found.
              </p>
            ) : (
              colleges.map((col) => {
                const selected = col.id === selectedCollegeId;
                const badge = getWindowBadge(col.admissionStartDate, col.admissionEndDate);
                const courseCount = col._count?.courses ?? 0;
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => setSelectedCollegeId(col.id)}
                    className={`w-full rounded-xl border p-3.5 text-left transition-all ${
                      selected
                        ? "border-blue-500 bg-blue-50/40 ring-1 ring-blue-500/20"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60"
                    }`}
                  >
                    <p className="truncate text-sm font-semibold text-slate-900" title={col.name}>
                      {col.name}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {col.city}, {col.state} &bull; {courseCount} course{courseCount === 1 ? "" : "s"}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.classes}`}
                      >
                        {badge.label}
                      </span>
                      {col.admissionStartDate && col.admissionEndDate && (
                        <span className="text-[11px] text-slate-500">
                          {formatShortDate(col.admissionStartDate)} &rarr;{" "}
                          {formatShortDate(col.admissionEndDate)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Panel: Selected College Details, Admission Window & Courses */}
        <div className="space-y-4 lg:col-span-8 xl:col-span-9">
          {!selectedCollege ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
              Select a college from the left list to manage its admission dates and course seats.
            </div>
          ) : (
            <>
              {/* College Header + Admission Dates */}
              <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs xl:flex-row xl:items-center xl:justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Selected College
                  </p>
                  <h2 className="truncate text-lg font-semibold text-slate-900">
                    {selectedCollege.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {selectedCollege.city}, {selectedCollege.state} &bull; {courses.length} course
                    {courses.length === 1 ? "" : "s"} &bull; {totals.totalIntake} total seats
                  </p>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Admission opens
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Admission closes
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <span
                    className={`mb-1 inline-flex rounded-full px-3 py-1 text-xs font-medium ${liveWindowBadge.classes}`}
                  >
                    {liveWindowBadge.label}
                  </span>
                </div>
              </div>

              {/* 4 Summary Stat Cards */}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                  <p className="text-xs font-medium text-slate-500">Total intake</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {totals.totalIntake}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                  <p className="text-xs font-medium text-blue-600">Management seats</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {totals.totalMgmt}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                  <p className="text-xs font-medium text-emerald-600">NRI seats</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {totals.totalNri}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                  <p className="text-xs font-medium text-slate-500">General seats</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {totals.totalGeneral}
                  </p>
                </div>
              </div>

              {/* Courses & Seat Split Table */}
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Courses ({courses.length})
                    </span>
                    <select
                      aria-label="Academic Year"
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                    >
                      <option value="2026-27">2026-27</option>
                      <option value="2027-28">2027-28</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={openAddCourse}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Course
                  </button>
                </div>

                {coursesLoading ? (
                  <p className="py-12 text-center text-sm text-slate-500">
                    Loading courses...
                  </p>
                ) : courses.length === 0 ? (
                  <p className="py-12 text-center text-sm text-slate-500">
                    No courses added for this college yet. Click &ldquo;Add Course&rdquo; above.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                      <thead className="bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-5 py-3">Course</th>
                          <th className="px-4 py-3">Intake</th>
                          <th className="px-4 py-3">Management Seats</th>
                          <th className="px-4 py-3">NRI Seats</th>
                          <th className="px-5 py-3">Seat Split</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {courses.map((course) => {
                          const d = drafts[course.id] ?? {
                            mgmtSeats: "0",
                            mgmtFee: "",
                            nriSeats: "0",
                            nriFee: "",
                          };
                          const mgmtNum = Math.max(0, Number(d.mgmtSeats || 0) || 0);
                          const nriNum = Math.max(0, Number(d.nriSeats || 0) || 0);
                          const generalNum = Math.max(0, course.intakeCapacity - mgmtNum - nriNum);
                          const totalDenom = Math.max(course.intakeCapacity, mgmtNum + nriNum, 1);
                          const mgmtPct = Math.min(100, (mgmtNum / totalDenom) * 100);
                          const nriPct = Math.min(100 - mgmtPct, (nriNum / totalDenom) * 100);

                          return (
                            <tr key={course.id} className="align-top hover:bg-slate-50/50">
                              <td className="max-w-xs px-5 py-4">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p
                                      className="truncate font-semibold text-slate-900"
                                      title={course.name}
                                    >
                                      {course.name}
                                    </p>
                                    <p className="mt-0.5 text-xs text-slate-500">
                                      {course.code}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => openEditCourse(course)}
                                    title="Edit course"
                                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>

                              <td className="whitespace-nowrap px-4 py-4 font-semibold text-slate-800">
                                {course.intakeCapacity} seats
                              </td>

                              <td className="px-4 py-3.5">
                                <div className="w-36 space-y-1.5">
                                  <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50/60 px-2.5 py-1.5 focus-within:border-blue-500 focus-within:bg-white">
                                    <span className="text-[11px] font-medium text-blue-700">
                                      Seats
                                    </span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={2000}
                                      aria-label={`Management seats for ${course.name}`}
                                      value={d.mgmtSeats}
                                      onChange={(e) =>
                                        updateDraft(course.id, { mgmtSeats: e.target.value })
                                      }
                                      className="w-16 bg-transparent text-right text-sm font-semibold text-slate-900 focus:outline-none"
                                    />
                                  </div>
                                  <div
                                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition-colors focus-within:border-blue-500 focus-within:bg-white ${
                                      mgmtNum > 0 && d.mgmtFee.trim() === ""
                                        ? "border-amber-300 bg-amber-50/80"
                                        : "border-slate-200 bg-slate-50/80"
                                    }`}
                                  >
                                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700 shadow-2xs">
                                      INR
                                    </span>
                                    <input
                                      type="number"
                                      min={0}
                                      placeholder="Blocking fee"
                                      aria-label={`Management blocking fee for ${course.name}`}
                                      value={d.mgmtFee}
                                      onChange={(e) =>
                                        updateDraft(course.id, { mgmtFee: e.target.value })
                                      }
                                      className="w-full bg-transparent text-xs font-semibold text-slate-900 placeholder:font-normal placeholder:text-amber-700/70 focus:outline-none"
                                    />
                                  </div>
                                </div>
                              </td>

                              <td className="px-4 py-3.5">
                                <div className="w-36 space-y-1.5">
                                  <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/60 px-2.5 py-1.5 focus-within:border-emerald-500 focus-within:bg-white">
                                    <span className="text-[11px] font-medium text-emerald-700">
                                      Seats
                                    </span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={2000}
                                      aria-label={`NRI seats for ${course.name}`}
                                      value={d.nriSeats}
                                      onChange={(e) =>
                                        updateDraft(course.id, { nriSeats: e.target.value })
                                      }
                                      className="w-16 bg-transparent text-right text-sm font-semibold text-slate-900 focus:outline-none"
                                    />
                                  </div>
                                  <div
                                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition-colors focus-within:border-emerald-500 focus-within:bg-white ${
                                      nriNum > 0 && d.nriFee.trim() === ""
                                        ? "border-amber-300 bg-amber-50/80"
                                        : "border-slate-200 bg-slate-50/80"
                                    }`}
                                  >
                                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700 shadow-2xs">
                                      INR
                                    </span>
                                    <input
                                      type="number"
                                      min={0}
                                      placeholder="Blocking fee"
                                      aria-label={`NRI blocking fee for ${course.name}`}
                                      value={d.nriFee}
                                      onChange={(e) =>
                                        updateDraft(course.id, { nriFee: e.target.value })
                                      }
                                      className="w-full bg-transparent text-xs font-semibold text-slate-900 placeholder:font-normal placeholder:text-amber-700/70 focus:outline-none"
                                    />
                                  </div>
                                </div>
                              </td>

                              <td className="min-w-[170px] px-5 py-4">
                                <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-200">
                                  {mgmtPct > 0 && (
                                    <div
                                      style={{ width: `${mgmtPct}%` }}
                                      className="bg-blue-600"
                                    />
                                  )}
                                  {nriPct > 0 && (
                                    <div
                                      style={{ width: `${nriPct}%` }}
                                      className="bg-emerald-500"
                                    />
                                  )}
                                </div>
                                <p className="mt-2 text-xs text-slate-500">
                                  Mgmt {mgmtNum} &middot; NRI {nriNum} &middot; General{" "}
                                  {generalNum}
                                </p>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Bottom Action Bar */}
              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleDiscard}
                  disabled={savingAll}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveAll()}
                  disabled={savingAll}
                  className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-blue-700 disabled:opacity-60"
                >
                  {savingAll ? "Saving..." : "Save changes"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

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
                required={!editingCourse}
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
                label="Default Booking Fee (INR)"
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
    </SuperAdminShell>
  );
}
