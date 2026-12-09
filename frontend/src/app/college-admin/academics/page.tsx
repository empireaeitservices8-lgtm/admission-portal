"use client";

import React, { useState } from "react";
import { Plus } from "lucide-react";
import { CollegeAdminShell } from "@/components/dashboards/CollegeAdminShell";
import {
  DataTable,
  FormInput,
  PageHeader,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import {
  INITIAL_COURSES,
  INITIAL_DEPARTMENTS,
  type CourseRecord,
  type DepartmentRecord,
} from "@/lib/mock-admin-data";

export default function CollegeAdminAcademicsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const collegeId = user?.college?.id ?? "col_1";

  const [departments, setDepartments] = useState<DepartmentRecord[]>(
    INITIAL_DEPARTMENTS.filter((d) => d.collegeId === collegeId)
  );
  const [courses, setCourses] = useState<CourseRecord[]>(
    INITIAL_COURSES.filter((c) => c.collegeId === collegeId)
  );

  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");
  const [courseName, setCourseName] = useState("");
  const [courseCode, setCourseCode] = useState("");

  function addDepartment(e: React.FormEvent) {
    e.preventDefault();
    setDepartments((prev) => [
      {
        id: `dept_${Date.now()}`,
        collegeId,
        collegeName: user?.college?.name ?? "Assigned College",
        name: deptName,
        code: deptCode.toUpperCase(),
        coursesCount: 0,
      },
      ...prev,
    ]);
    setDeptName("");
    setDeptCode("");
    showToast({ type: "success", title: "Department added" });
  }

  function addCourse(e: React.FormEvent) {
    e.preventDefault();
    setCourses((prev) => [
      {
        id: `crs_${Date.now()}`,
        collegeId,
        collegeName: user?.college?.name ?? "Assigned College",
        departmentName: departments[0]?.name ?? "General",
        name: courseName,
        code: courseCode.toUpperCase(),
        degreeType: "Undergraduate",
        durationYears: 4,
        intakeCapacity: 60,
        tuitionFee: 150000,
        bookingFee: 20000,
        isActive: true,
      },
      ...prev,
    ]);
    setCourseName("");
    setCourseCode("");
    showToast({ type: "success", title: "Course added" });
  }

  return (
    <CollegeAdminShell>
      <PageHeader
        title="Departments & Courses"
        description="Manage academic departments and course offerings for your college."
        breadcrumbs={[
          { label: "College Admin", href: "/college-admin" },
          { label: "Departments & Courses" },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <form
            onSubmit={addDepartment}
            className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="flex-1">
              <FormInput
                label="New Department"
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                required
              />
            </div>
            <div className="w-28">
              <FormInput
                label="Code"
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value)}
                required
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </form>

          <DataTable
            data={departments}
            rowKey={(r) => r.id}
            columns={[
              { key: "name", header: "Department", render: (r) => r.name },
              { key: "code", header: "Code", render: (r) => r.code },
              { key: "courses", header: "Courses", render: (r) => r.coursesCount },
            ]}
          />
        </div>

        <div className="space-y-4">
          <form
            onSubmit={addCourse}
            className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="flex-1">
              <FormInput
                label="New Course"
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                required
              />
            </div>
            <div className="w-28">
              <FormInput
                label="Code"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                required
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </form>

          <DataTable
            data={courses}
            rowKey={(r) => r.id}
            columns={[
              { key: "name", header: "Course", render: (r) => r.name },
              { key: "code", header: "Code", render: (r) => r.code },
              { key: "intake", header: "Intake", render: (r) => r.intakeCapacity },
              {
                key: "status",
                header: "Status",
                render: (r) => (
                  <StatusBadge status={r.isActive ? "ACTIVE" : "INACTIVE"} />
                ),
              },
            ]}
          />
        </div>
      </div>
    </CollegeAdminShell>
  );
}

