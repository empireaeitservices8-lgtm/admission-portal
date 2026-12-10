"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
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
  type CourseItem,
  type DepartmentItem,
} from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";

export default function CollegeAdminAcademicsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const collegeId = user?.college?.id ?? "";

  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");
  const [savingDept, setSavingDept] = useState(false);

  const [courseName, setCourseName] = useState("");
  const [courseCode, setCourseCode] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [degreeType, setDegreeType] = useState("Undergraduate");
  const [durationYears, setDurationYears] = useState("4");
  const [intakeCapacity, setIntakeCapacity] = useState("60");
  const [tuitionFee, setTuitionFee] = useState("");
  const [savingCourse, setSavingCourse] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [deptRes, courseRes] = await Promise.all([
        academicsApi.listDepartments({ limit: 100 }),
        academicsApi.listCourses({ limit: 100 }),
      ]);
      setDepartments(deptRes.data);
      setCourses(courseRes.data);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load academics",
        message: err instanceof ApiClientError ? err.message : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function addDepartment(e: React.FormEvent) {
    e.preventDefault();
    if (!collegeId) return;
    setSavingDept(true);
    try {
      await academicsApi.createDepartment({
        collegeId,
        name: deptName.trim(),
        ...(deptCode.trim() ? { code: deptCode.trim().toUpperCase() } : {}),
      });
      setDeptName("");
      setDeptCode("");
      showToast({ type: "success", title: "Department added" });
      await loadData();
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to add department",
        message: err instanceof ApiClientError ? err.message : undefined,
      });
    } finally {
      setSavingDept(false);
    }
  }

  async function addCourse(e: React.FormEvent) {
    e.preventDefault();
    if (!collegeId) return;
    setSavingCourse(true);
    try {
      await academicsApi.createCourse({
        collegeId,
        departmentId: departmentId || undefined,
        name: courseName.trim(),
        ...(courseCode.trim() ? { code: courseCode.trim().toUpperCase() } : {}),
        degreeType: degreeType.trim(),
        durationYears: Number(durationYears) || 4,
        intakeCapacity: Number(intakeCapacity) || 60,
        tuitionFee: Number(tuitionFee) || 0,
      });
      setCourseName("");
      setCourseCode("");
      setTuitionFee("");
      showToast({
        type: "success",
        title: "Course added",
        message: "Configure available seats under Admission Dates & Seats.",
      });
      await loadData();
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to add course",
        message: err instanceof ApiClientError ? err.message : undefined,
      });
    } finally {
      setSavingCourse(false);
    }
  }

  return (
    <CollegeAdminShell>
      <PageHeader
        title="Departments, Courses & Fees"
        description="Add departments and courses with your college tuition fees. Courses with 0 available seats are automatically hidden from students."
        breadcrumbs={[
          { label: "College Portal", href: "/college-admin" },
          { label: "Courses & Fees" },
        ]}
      />

      <div className="space-y-8">
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={addDepartment}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <h2 className="text-sm font-semibold text-slate-900">Add Department</h2>
            <FormInput
              label="Department Name"
              placeholder="e.g. Computer Science"
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              required
            />
            <FormInput
              label="Code (Optional)"
              placeholder="Auto-generated if left blank"
              value={deptCode}
              onChange={(e) => setDeptCode(e.target.value)}
            />
            <button
              type="submit"
              disabled={savingDept || !collegeId}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {savingDept ? "Adding..." : "Add Department"}
            </button>
          </form>

          <form
            onSubmit={addCourse}
            className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:grid-cols-2 lg:col-span-2"
          >
            <div className="sm:col-span-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Add Course &amp; Tuition Fee
              </h2>
            </div>
            <FormInput
              label="Course Name"
              placeholder="e.g. B.Tech Computer Science"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              required
            />
            <FormInput
              label="Course Code (Optional)"
              placeholder="Auto-generated if left blank"
              value={courseCode}
              onChange={(e) => setCourseCode(e.target.value)}
            />
            <FormSelect
              label="Department (Optional)"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              options={[
                { label: "None / General", value: "" },
                ...departments.map((d) => ({
                  label: `${d.name} (${d.code})`,
                  value: d.id,
                })),
              ]}
            />
            <FormSelect
              label="Degree Type"
              value={degreeType}
              onChange={(e) => setDegreeType(e.target.value)}
              options={[
                { label: "Undergraduate", value: "Undergraduate" },
                { label: "Postgraduate", value: "Postgraduate" },
                { label: "Diploma", value: "Diploma" },
              ]}
            />
            <FormInput
              label="Duration (Years)"
              type="number"
              min={1}
              max={6}
              value={durationYears}
              onChange={(e) => setDurationYears(e.target.value)}
              required
            />
            <FormInput
              label="Intake Capacity"
              type="number"
              min={1}
              max={2000}
              hint="Total sanctioned college seats for this course (seats open for blocking are added under Admission Dates & Seats)."
              value={intakeCapacity}
              onChange={(e) => setIntakeCapacity(e.target.value)}
              required
            />
            <div className="sm:col-span-2">
              <FormInput
                label="College Tuition Fee (INR / year)"
                type="number"
                min={0}
                placeholder="e.g. 120000"
                hint="Displayed to students as your college fee. Seat-blocking payments are managed separately by the platform."
                value={tuitionFee}
                onChange={(e) => setTuitionFee(e.target.value)}
                required
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={savingCourse || !collegeId}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                {savingCourse ? "Adding..." : "Add Course"}
              </button>
            </div>
          </form>
        </div>

        <div className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Courses ({courses.length})
          </h2>
          <DataTable
            data={courses}
            rowKey={(r) => r.id}
            loading={loading}
            emptyTitle="No courses yet"
            emptyDescription="Add your first course above to start listing fees and available seats."
            columns={[
              {
                key: "name",
                header: "Course",
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-900">{r.name}</p>
                    <p className="text-xs text-slate-500">
                      {r.code} &bull; {r.degreeType} ({r.durationYears} yrs)
                    </p>
                  </div>
                ),
              },
              {
                key: "dept",
                header: "Department",
                render: (r) => r.department?.name ?? "General",
              },
              {
                key: "tuition",
                header: "Tuition Fee",
                render: (r) =>
                  `INR ${Number(r.tuitionFee).toLocaleString("en-IN")}`,
              },
              {
                key: "seats",
                header: "Available Seats",
                render: (r) => {
                  const quotas = r.seatQuotas ?? [];
                  const available = quotas.reduce((s, q) => s + q.availableSeats, 0);
                  const total = quotas.reduce((s, q) => s + q.totalSeats, 0);
                  if (quotas.length === 0) {
                    return <span className="text-xs text-slate-400">No seats configured</span>;
                  }
                  return `${available} / ${total}`;
                },
              },
              {
                key: "visibility",
                header: "Student Visibility",
                render: (r) => {
                  const quotas = r.seatQuotas ?? [];
                  const available = quotas.reduce((s, q) => s + q.availableSeats, 0);
                  if (!r.isActive || quotas.length === 0 || available <= 0) {
                    return <StatusBadge status="Hidden (0 seats)" variant="warning" />;
                  }
                  return <StatusBadge status="Visible" variant="success" />;
                },
              },
            ]}
          />
        </div>

        <div className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Departments ({departments.length})
          </h2>
          <DataTable
            data={departments}
            rowKey={(r) => r.id}
            loading={loading}
            emptyTitle="No departments yet"
            columns={[
              { key: "name", header: "Department", render: (r) => r.name },
              { key: "code", header: "Code", render: (r) => r.code },
              {
                key: "courses",
                header: "Courses",
                render: (r) => r._count?.courses ?? 0,
              },
            ]}
          />
        </div>
      </div>
    </CollegeAdminShell>
  );
}
