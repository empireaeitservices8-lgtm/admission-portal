"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Ban,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  ConfirmDialog,
  DataTable,
  FilterDropdown,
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
  ApiClientError,
  collegesApi,
  usersApi,
  type CollegeCatalogItem,
  type CollegeDetailsItem,
  type CollegeInput,
  type CollegeItem,
} from "@/lib/api-client";
import type { AuthUser } from "@/types/auth";

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCollegesCsv(rawText: string): CollegeInput[] {
  const cleanText = rawText.replace(/^\uFEFF/, "");
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]!).map((h) => h.toLowerCase().trim());
  const idxOf = (names: string[]) =>
    names.map((n) => headers.indexOf(n)).find((i) => i !== -1) ?? -1;

  const nameIdx = idxOf(["name", "college_name", "college"]);
  const codeIdx = idxOf(["code", "college_code", "college_id"]);
  const cityIdx = idxOf(["city", "district"]);
  const stateIdx = idxOf(["state"]);
  const countryIdx = idxOf(["country"]);
  const accIdx = idxOf(["accreditation", "naac", "university"]);
  const webIdx = idxOf(["website", "url"]);
  const courseIdx = idxOf(["course_name", "course"]);
  const deptIdx = idxOf(["department", "dept"]);
  const durationIdx = idxOf(["duration", "duration_years"]);

  if (nameIdx === -1 || cityIdx === -1) {
    throw new Error(
      "CSV header must include a college name column ('name' or 'college_name') and a city/district column ('city' or 'district')."
    );
  }

  const grouped = new Map<string, CollegeInput>();
  let globalIdx = 0;

  for (const line of lines.slice(1)) {
    const cols = parseCsvLine(line);
    const name = (cols[nameIdx]?.trim() ?? "").slice(0, 200);
    const city = (cols[cityIdx]?.trim() ?? "").slice(0, 100);
    if (!name || !city) continue;

    const state = (
      (stateIdx !== -1 ? cols[stateIdx]?.trim() : "") || "Not Specified"
    ).slice(0, 100);
    const rawCode = codeIdx !== -1 ? cols[codeIdx]?.trim() : "";
    const key = `${name.toLowerCase()}::${city.toLowerCase()}`;

    let entry = grouped.get(key);
    if (!entry) {
      const fallbackCode = `${
        name
          .replace(/[^a-zA-Z0-9\s]/g, "")
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 3)
          .map((w) => w[0]?.toUpperCase() ?? "")
          .join("") || "COL"
      }-${
        city
          .replace(/[^a-zA-Z0-9]/g, "")
          .slice(0, 3)
          .toUpperCase() || "IND"
      }-${String(globalIdx + 1).padStart(5, "0")}`.slice(0, 50);

      const safeCode =
        rawCode && rawCode.length >= 2 ? rawCode.slice(0, 50) : fallbackCode;

      entry = {
        name,
        code: safeCode.toUpperCase(),
        city,
        state,
        country: ((countryIdx !== -1 ? cols[countryIdx]?.trim() : "") || "India").slice(
          0,
          100
        ),
        ...(accIdx !== -1 && cols[accIdx]?.trim()
          ? { accreditation: cols[accIdx]!.trim().slice(0, 100) }
          : {}),
        ...(webIdx !== -1 && cols[webIdx]?.trim()
          ? { website: cols[webIdx]!.trim().slice(0, 255) }
          : {}),
        isActive: true,
        courses: [],
      };
      grouped.set(key, entry);
      globalIdx += 1;
    }

    const courseName = (courseIdx !== -1 ? cols[courseIdx]?.trim() : "").slice(0, 200);
    if (courseName && courseName.length >= 2) {
      entry.courses = entry.courses ?? [];
      entry.courses.push({
        name: courseName,
        ...(deptIdx !== -1 && cols[deptIdx]?.trim()
          ? { department: cols[deptIdx]!.trim().slice(0, 150) }
          : {}),
        ...(durationIdx !== -1 && cols[durationIdx]?.trim()
          ? { duration: cols[durationIdx]!.trim().slice(0, 50) }
          : {}),
      });
    }
  }

  return Array.from(grouped.values()).map((c) =>
    c.courses && c.courses.length === 0 ? { ...c, courses: undefined } : c
  );
}

export default function SuperAdminCollegesPage() {
  const { showToast } = useToast();
  const [colleges, setColleges] = useState<CollegeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [selectedCollege, setSelectedCollege] = useState<CollegeDetailsItem | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editDetailsLoading, setEditDetailsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingCollege, setEditingCollege] = useState<CollegeItem | null>(null);

  const [form, setForm] = useState({
    name: "",
    code: "",
    city: "",
    state: "",
    country: "India",
    accreditation: "",
    website: "",
    isActive: true,
    adminUserId: "",
  });
  const [adminOptions, setAdminOptions] = useState<AuthUser[]>([]);
  const [adminSearchLoading, setAdminSearchLoading] = useState(false);
  const [nameSuggestions, setNameSuggestions] = useState<CollegeCatalogItem[]>([]);
  const [showNameSuggestions, setShowNameSuggestions] = useState(false);
  const [searchingNames, setSearchingNames] = useState(false);
  const [deptRows, setDeptRows] = useState<
    Array<{ id?: string; name: string; code: string }>
  >([]);
  const [courseRows, setCourseRows] = useState<
    Array<{
      id?: string;
      name: string;
      code: string;
      degreeType: string;
      durationYears: string;
      intakeCapacity: string;
      tuitionFee: string;
      bookingFee: string;
      isActive: boolean;
    }>
  >([]);

  const [importOpen, setImportOpen] = useState(false);
  const [parsedRows, setParsedRows] = useState<CollegeInput[]>([]);
  const [importError, setImportError] = useState("");
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<CollegeItem | "ALL" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [approvalTarget, setApprovalTarget] = useState<{
    college: CollegeItem;
    approved: boolean;
    mode: "approve" | "reject" | "deactivate";
  } | null>(null);
  const [approving, setApproving] = useState(false);

  const fetchColleges = useCallback(async () => {
    setLoading(true);
    try {
      const res = await collegesApi.list({
        ...(search ? { search } : {}),
        ...(statusFilter ? { isActive: statusFilter === "ACTIVE" } : {}),
        page,
        limit: 10,
      });
      setColleges(res.data);
      setTotalPages(res.pagination.totalPages);
      setTotal(res.pagination.total);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load colleges",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, page, showToast]);

  const searchCollegeAdmins = useCallback(async (q: string) => {
    setAdminSearchLoading(true);
    try {
      const res = await usersApi.list({
        role: "COLLEGE_ADMIN",
        isActive: true,
        ...(q ? { search: q } : {}),
        limit: 30,
      });
      setAdminOptions(res.data);
    } catch {
      // Ignore transient search error
    } finally {
      setAdminSearchLoading(false);
    }
  }, []);

  const searchUploadedColleges = useCallback(async (q: string) => {
    setSearchingNames(true);
    try {
      const res = await collegesApi.searchCatalog({
        ...(q.trim() ? { search: q.trim() } : {}),
        limit: 12,
      });
      setNameSuggestions(res.data);
      setShowNameSuggestions(true);
    } catch {
      // Ignore transient search errors
    } finally {
      setSearchingNames(false);
    }
  }, []);

  function selectCatalogCollege(item: CollegeCatalogItem) {
    setShowNameSuggestions(false);
    setForm((prev) => ({
      ...prev,
      name: item.name,
      code: item.code,
      city: item.city,
      state: item.state,
      country: item.country || "India",
      accreditation: item.accreditation ?? "",
      website: item.website ?? "",
      isActive: true,
    }));
    setDeptRows(
      Array.isArray(item.departments)
        ? item.departments.map((d) => ({ name: d.name, code: d.code }))
        : []
    );
    setCourseRows(
      Array.isArray(item.courses) && item.courses.length > 0
        ? item.courses.map((c) => ({
            name: c.name,
            code: c.code,
            degreeType: c.degreeType || "Undergraduate",
            durationYears: String(c.durationYears || 3),
            intakeCapacity: String(c.intakeCapacity || 60),
            tuitionFee: String(c.tuitionFee ?? 50000),
            bookingFee: String(c.bookingFee ?? 10000),
            isActive: true,
          }))
        : []
    );
    showToast({
      type: "info",
      title: "Auto-filled college details",
      message: `Loaded ${item.name} from uploaded catalog. Review and click Create College to add it.`,
    });
  }

  useEffect(() => {
    void fetchColleges();
  }, [fetchColleges]);

  useEffect(() => {
    void searchCollegeAdmins("");
  }, [searchCollegeAdmins]);

  async function openDetailsModal(college: CollegeItem) {
    setDetailsLoading(true);
    setSelectedCollege({
      ...college,
      departments: [],
      courses: [],
      _count: {
        departments: 0,
        courses: college._count?.courses ?? 0,
        applications: college._count?.applications ?? 0,
        consultancies: 0,
      },
    });
    try {
      const res = await collegesApi.getById(college.id);
      setSelectedCollege(res.data);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load college details",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setDetailsLoading(false);
    }
  }

  function openAddModal() {
    setEditingCollege(null);
    setNameSuggestions([]);
    setShowNameSuggestions(false);
    setForm({
      name: "",
      code: "",
      city: "",
      state: "",
      country: "India",
      accreditation: "",
      website: "",
      isActive: true,
      adminUserId: "",
    });
    setDeptRows([]);
    setCourseRows([
      {
        name: "",
        code: "",
        degreeType: "Undergraduate",
        durationYears: "3",
        intakeCapacity: "60",
        tuitionFee: "50000",
        bookingFee: "10000",
        isActive: true,
      },
    ]);
    setEditDetailsLoading(false);
    setModalOpen(true);
  }

  async function openEditModal(college: CollegeItem) {
    setEditingCollege(college);
    setShowNameSuggestions(false);
    setForm({
      name: college.name,
      code: college.code,
      city: college.city,
      state: college.state,
      country: college.country || "India",
      accreditation: college.accreditation ?? "",
      website: college.website ?? "",
      isActive: college.isActive,
      adminUserId: college.adminUser?.id ?? "",
    });
    setDeptRows([]);
    setCourseRows([]);
    setEditDetailsLoading(true);
    setModalOpen(true);

    try {
      const res = await collegesApi.getById(college.id);
      const details = res.data;
      setForm({
        name: details.name,
        code: details.code,
        city: details.city,
        state: details.state,
        country: details.country || "India",
        accreditation: details.accreditation ?? "",
        website: details.website ?? "",
        isActive: details.isActive,
        adminUserId: details.adminUser?.id ?? "",
      });
      setDeptRows(
        details.departments.map((d) => ({
          id: d.id,
          name: d.name,
          code: d.code,
        }))
      );
      setCourseRows(
        details.courses.map((c) => ({
          id: c.id,
          name: c.name,
          code: c.code,
          degreeType: c.degreeType,
          durationYears: String(c.durationYears),
          intakeCapacity: String(c.intakeCapacity),
          tuitionFee: String(c.tuitionFee),
          bookingFee: String(c.bookingFee),
          isActive: c.isActive,
        }))
      );
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load college courses",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setEditDetailsLoading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const validDepts = deptRows
      .filter((d) => d.name.trim() && d.code.trim())
      .map((d) => ({
        ...(d.id ? { id: d.id } : {}),
        name: d.name.trim(),
        code: d.code.trim(),
      }));
    const validCourses = courseRows
      .filter((c) => c.name.trim())
      .map((c) => {
        const duration = Number(c.durationYears);
        const intake = Number(c.intakeCapacity);
        const tuition = c.tuitionFee.trim() === "" ? 50000 : Number(c.tuitionFee);
        const booking = c.bookingFee.trim() === "" ? 10000 : Number(c.bookingFee);
        return {
          ...(c.id ? { id: c.id } : {}),
          name: c.name.trim(),
          ...(c.code.trim() ? { code: c.code.trim() } : {}),
          degreeType: c.degreeType,
          durationYears: Number.isFinite(duration) && duration >= 1 ? duration : 3,
          intakeCapacity: Number.isFinite(intake) && intake >= 1 ? intake : 60,
          tuitionFee: Number.isFinite(tuition) && tuition >= 0 ? tuition : 50000,
          bookingFee: Number.isFinite(booking) && booking >= 0 ? booking : 10000,
          isActive: c.isActive,
        };
      });

    try {
      if (editingCollege) {
        await collegesApi.update(editingCollege.id, {
          name: form.name,
          code: form.code,
          city: form.city,
          state: form.state,
          country: form.country,
          accreditation: form.accreditation || undefined,
          website: form.website || undefined,
          isActive: form.isActive,
          adminUserId: form.adminUserId || null,
          ...(validDepts.length > 0 ? { departments: validDepts } : {}),
          ...(validCourses.length > 0 ? { courses: validCourses } : {}),
        });
        showToast({ type: "success", title: "College updated", message: form.name });
      } else {
        await collegesApi.create({
          name: form.name,
          code: form.code || undefined,
          city: form.city,
          state: form.state,
          country: form.country,
          accreditation: form.accreditation || undefined,
          website: form.website || undefined,
          isActive: form.isActive,
          adminUserId: form.adminUserId || null,
          ...(validDepts.length > 0 ? { departments: validDepts } : {}),
          ...(validCourses.length > 0 ? { courses: validCourses } : {}),
        });
        showToast({ type: "success", title: "College added", message: form.name });
      }
      setModalOpen(false);
      void fetchColleges();
    } catch (err) {
      if (err instanceof ApiClientError) {
        const detailText = err.details
          ?.slice(0, 3)
          .map((d) => `${d.path.replace(/^body\./, "")}: ${d.message}`)
          .join(" • ");
        showToast({
          type: "error",
          title: "Save failed",
          message: detailText ? `${err.message} — ${detailText}` : err.message,
        });
      } else {
        showToast({
          type: "error",
          title: "Save failed",
          message: "Could not save college",
        });
      }
    } finally {
      setSaving(false);
    }
  }

  function handleCsvFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setImportError("");
    setParsedRows([]);
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? "");
        const rows = parseCollegesCsv(text);
        if (rows.length === 0) {
          setImportError("No valid college rows found in the selected CSV.");
          return;
        }
        setParsedRows(rows);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : "Failed to parse CSV");
      }
    };
    reader.readAsText(file);
  }

  async function handleImportSubmit() {
    if (parsedRows.length === 0) return;
    setImporting(true);
    setImportError("");
    const CHUNK_SIZE = 200;
    const totalBatches = Math.ceil(parsedRows.length / CHUNK_SIZE);
    let totalInserted = 0;
    let totalSkipped = 0;
    let totalCoursesInserted = 0;

    try {
      for (let i = 0; i < totalBatches; i += 1) {
        setImportProgress(`Importing batch ${i + 1} of ${totalBatches}...`);
        const chunk = parsedRows.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        const res = await collegesApi.importBulk(chunk);
        totalInserted += res.data.insertedCount;
        totalSkipped += res.data.skippedCount;
        totalCoursesInserted += res.data.coursesInserted ?? 0;
      }

      showToast({
        type: "success",
        title: "CSV import complete",
        message: `${totalInserted} college(s) added, ${totalSkipped} skipped${
          totalCoursesInserted > 0 ? `, ${totalCoursesInserted} course(s) added` : ""
        }.`,
      });
      setImportOpen(false);
      setParsedRows([]);
      setPage(1);
      void fetchColleges();
    } catch (err) {
      if (err instanceof ApiClientError) {
        const detailText = err.details
          ?.slice(0, 3)
          .map((d) => `${d.path}: ${d.message}`)
          .join(" | ");
        setImportError(detailText ? `${err.message}: ${detailText}` : err.message);
      } else {
        setImportError("Could not import CSV batch");
      }
    } finally {
      setImporting(false);
      setImportProgress("");
    }
  }

  async function handleConfirmApproval() {
    if (!approvalTarget) return;
    setApproving(true);
    try {
      await collegesApi.approve(approvalTarget.college.id, {
        approved: approvalTarget.approved,
        ...(approvalTarget.mode === "reject"
          ? { reason: "Rejected by Super Admin" }
          : approvalTarget.mode === "deactivate"
            ? { reason: "Deactivated by Super Admin" }
            : {}),
      });
      showToast({
        type: "success",
        title:
          approvalTarget.mode === "approve"
            ? "College approved"
            : approvalTarget.mode === "reject"
              ? "College rejected"
              : "College deactivated",
        message: approvalTarget.college.name,
      });
      setApprovalTarget(null);
      window.dispatchEvent(new Event("superadmin:notifications-updated"));
      void fetchColleges();
    } catch (err) {
      showToast({
        type: "error",
        title: "Approval update failed",
        message: err instanceof ApiClientError ? err.message : "Could not update college",
      });
    } finally {
      setApproving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget === "ALL") {
        const res = await collegesApi.removeAll();
        showToast({
          type: "success",
          title: "Colleges cleared",
          message: `Deleted ${res.data.deletedCount} college(s).`,
        });
      } else {
        await collegesApi.remove(deleteTarget.id);
        showToast({
          type: "success",
          title: "College deleted",
          message: deleteTarget.name,
        });
      }
      setDeleteTarget(null);
      setPage(1);
      void fetchColleges();
    } catch (err) {
      showToast({
        type: "error",
        title: "Delete failed",
        message: err instanceof ApiClientError ? err.message : "Could not delete",
      });
    } finally {
      setDeleting(false);
    }
  }

  function downloadSampleCsv() {
    const sample =
      "name,code,city,state,country,accreditation,website\n" +
      "National Institute of Engineering & Tech,NIET-BLR,Bengaluru,Karnataka,India,NAAC A+,https://niet.edu.in\n";
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "colleges-sample.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <SuperAdminShell>
      <PageHeader
        title="College Management"
        description="Search, add, edit, and bulk-import participating colleges into TiDB Cloud."
        breadcrumbs={[{ label: "Super Admin", href: "/super-admin" }, { label: "Colleges" }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {total > 0 && (
              <button
                type="button"
                onClick={() => setDeleteTarget("ALL")}
                className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-4 w-4" />
                Clear All
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setParsedRows([]);
                setImportError("");
                setImportOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-4 w-4" />
              Import CSV
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Add College
            </button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={(val) => {
            setPage(1);
            setSearch(val);
          }}
          placeholder="Search college name, code, city, or state..."
          className="w-full sm:w-80"
        />
        <FilterDropdown
          label="Status"
          value={statusFilter}
          onChange={(val) => {
            setPage(1);
            setStatusFilter(val);
          }}
          options={[
            { label: "Active", value: "ACTIVE" },
            { label: "Inactive", value: "INACTIVE" },
          ]}
        />
      </div>

      <DataTable
        loading={loading}
        data={colleges}
        rowKey={(row) => row.id}
        emptyTitle="No colleges found"
        emptyDescription="Add a college manually or import your mined dataset via CSV."
        columns={[
          {
            key: "name",
            header: "College",
            render: (row) => (
              <div>
                <p className="font-medium text-slate-900">{row.name}</p>
                <p className="text-xs text-slate-500">{row.code}</p>
              </div>
            ),
          },
          {
            key: "location",
            header: "Location",
            render: (row) => `${row.city}, ${row.state}`,
          },
          {
            key: "admin",
            header: "College Admin",
            render: (row) => row.adminUser?.fullName ?? "Unassigned",
          },
          {
            key: "accreditation",
            header: "Accreditation",
            render: (row) => row.accreditation ?? "-",
          },
          {
            key: "status",
            header: "Status",
            render: (row) => (
              <StatusBadge
                status={
                  row.isActive
                    ? "ACTIVE"
                    : row.adminUser
                      ? "PENDING"
                      : "INACTIVE"
                }
                label={
                  row.isActive
                    ? "Active"
                    : row.adminUser
                      ? "Pending Approval"
                      : "Inactive"
                }
              />
            ),
          },
          {
            key: "actions",
            header: "Actions",
            render: (row) => (
              <div className="flex flex-nowrap items-center gap-1.5">
                <button
                  type="button"
                  title="View details"
                  aria-label={`View details for ${row.name}`}
                  onClick={() => void openDetailsModal(row)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-blue-600 transition-colors hover:border-blue-200 hover:bg-blue-50"
                >
                  <Eye className="h-4 w-4" />
                </button>
                {!row.isActive && row.adminUser && (
                  <>
                    <button
                      type="button"
                      title="Approve college"
                      aria-label={`Approve ${row.name}`}
                      onClick={() =>
                        setApprovalTarget({
                          college: row,
                          approved: true,
                          mode: "approve",
                        })
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 transition-colors hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Reject registration"
                      aria-label={`Reject ${row.name}`}
                      onClick={() =>
                        setApprovalTarget({
                          college: row,
                          approved: false,
                          mode: "reject",
                        })
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 transition-colors hover:bg-rose-100"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  </>
                )}
                {row.isActive && row.adminUser && (
                  <button
                    type="button"
                    title="Deactivate college"
                    aria-label={`Deactivate ${row.name}`}
                    onClick={() =>
                      setApprovalTarget({
                        college: row,
                        approved: false,
                        mode: "deactivate",
                      })
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700 transition-colors hover:bg-amber-100"
                  >
                    <Ban className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  title="Edit college"
                  aria-label={`Edit ${row.name}`}
                  onClick={() => void openEditModal(row)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Delete college"
                  aria-label={`Delete ${row.name}`}
                  onClick={() => setDeleteTarget(row)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-rose-600 transition-colors hover:border-rose-200 hover:bg-rose-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ),
          },
        ]}
      />
      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={setPage}
      />

      {/* College Details Modal */}
      {selectedCollege && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-semibold text-slate-900">
                      {selectedCollege.name}
                    </h3>
                    <StatusBadge
                      status={selectedCollege.isActive ? "ACTIVE" : "INACTIVE"}
                    />
                  </div>
                  <p className="text-xs text-slate-500">{selectedCollege.code}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCollege(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-6">
              {detailsLoading ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Fetching college details...
                </p>
              ) : (
                <>
                  {/* Summary Counts */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-xs text-slate-500">Departments</p>
                      <p className="mt-1 text-lg font-semibold text-slate-900">
                        {selectedCollege._count.departments}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-xs text-slate-500">Courses</p>
                      <p className="mt-1 text-lg font-semibold text-slate-900">
                        {selectedCollege._count.courses}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-xs text-slate-500">Quota Seats</p>
                      <p className="mt-1 text-lg font-semibold text-slate-900">
                        {selectedCollege.courses.reduce(
                          (sum, c) =>
                            sum + c.seatQuotas.reduce((s, q) => s + q.totalSeats, 0),
                          0
                        )}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-xs text-slate-500">Applications</p>
                      <p className="mt-1 text-lg font-semibold text-slate-900">
                        {selectedCollege._count.applications}
                      </p>
                    </div>
                  </div>

                  {/* Institution Info */}
                  <dl className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 p-4 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-slate-500">Location</dt>
                      <dd className="font-medium text-slate-900">
                        {selectedCollege.city}, {selectedCollege.state},{" "}
                        {selectedCollege.country}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Accreditation</dt>
                      <dd className="font-medium text-slate-900">
                        {selectedCollege.accreditation || "N/A"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Assigned Admin</dt>
                      <dd className="font-medium text-slate-900">
                        {selectedCollege.adminUser?.fullName ?? "Unassigned"}
                        {selectedCollege.adminUser?.email && (
                          <span className="block text-xs font-normal text-slate-500">
                            {selectedCollege.adminUser.email}
                          </span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Website</dt>
                      <dd className="truncate font-medium text-blue-600">
                        {selectedCollege.website ? (
                          <a
                            href={selectedCollege.website}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:underline"
                          >
                            {selectedCollege.website}
                          </a>
                        ) : (
                          "-"
                        )}
                      </dd>
                    </div>
                  </dl>

                  {/* Departments */}
                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-slate-900">
                      Departments ({selectedCollege.departments.length})
                    </h4>
                    {selectedCollege.departments.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No departments added for this college yet.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {selectedCollege.departments.map((d) => (
                          <span
                            key={d.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700"
                          >
                            <span>{d.name}</span>
                            <span className="text-slate-400">({d.code})</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Courses */}
                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-slate-900">
                      Courses ({selectedCollege.courses.length})
                    </h4>
                    {selectedCollege.courses.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No courses added for this college yet.
                      </p>
                    ) : (
                      <div className="max-h-80 overflow-auto rounded-xl border border-slate-200">
                        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                          <thead className="sticky top-0 z-10 bg-slate-50/95 font-semibold uppercase text-slate-500 shadow-[inset_0_-1px_0_0_#e2e8f0] backdrop-blur-xs">
                            <tr>
                              <th className="px-3 py-2.5">Course</th>
                              <th className="px-3 py-2.5">Degree</th>
                              <th className="px-3 py-2.5">Intake</th>
                              <th className="px-3 py-2.5">Tuition Fee</th>
                              <th className="px-3 py-2.5">Booking Fee</th>
                              <th className="px-3 py-2.5">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {selectedCollege.courses.map((c) => (
                              <tr key={c.id}>
                                <td className="px-3 py-2.5">
                                  <p className="font-medium text-slate-900">{c.name}</p>
                                  <p className="text-slate-400">{c.code}</p>
                                </td>
                                <td className="px-3 py-2.5 text-slate-700">
                                  {c.degreeType} ({c.durationYears}y)
                                </td>
                                <td className="px-3 py-2.5 text-slate-700">
                                  {c.intakeCapacity}
                                </td>
                                <td className="px-3 py-2.5 text-slate-700">
                                  INR {Number(c.tuitionFee).toLocaleString("en-IN")}
                                </td>
                                <td className="px-3 py-2.5 text-slate-700">
                                  INR {Number(c.bookingFee).toLocaleString("en-IN")}
                                </td>
                                <td className="px-3 py-2.5">
                                  <StatusBadge
                                    status={c.isActive ? "ACTIVE" : "INACTIVE"}
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit College Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {editingCollege ? "Edit College" : "Add New College"}
                </h3>
                <p className="text-xs text-slate-500">
                  Fill institution details, departments, and courses so students can view complete college information.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="flex-1 space-y-6 overflow-y-auto p-6"
            >
              {/* Institution Details */}
              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-slate-900">
                  Institution Information
                </h4>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="relative sm:col-span-2">
                    <label
                      htmlFor="college-name-input"
                      className="mb-1.5 block text-sm font-medium text-slate-700"
                    >
                      College Name <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="college-name-input"
                        type="text"
                        autoComplete="off"
                        value={form.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setForm({ ...form, name: val });
                          if (!editingCollege) {
                            if (val.trim().length >= 2) {
                              void searchUploadedColleges(val);
                            } else {
                              setShowNameSuggestions(false);
                            }
                          }
                        }}
                        placeholder="Type college name or click search icon to pick from uploaded colleges..."
                        required
                        className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (showNameSuggestions) {
                            setShowNameSuggestions(false);
                          } else {
                            void searchUploadedColleges(form.name);
                          }
                        }}
                        title="Search uploaded colleges"
                        aria-label="Search uploaded colleges"
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                      >
                        <Search className="h-4 w-4" />
                      </button>
                    </div>

                    {showNameSuggestions && (
                      <div className="absolute z-50 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-lg">
                        <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 text-xs text-slate-500">
                          <span>
                            {searchingNames
                              ? "Searching uploaded colleges..."
                              : `Uploaded colleges (${nameSuggestions.length})`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowNameSuggestions(false)}
                            className="text-slate-400 hover:text-slate-600"
                          >
                            Close
                          </button>
                        </div>
                        <div className="max-h-52 overflow-y-auto py-1">
                          {!searchingNames && nameSuggestions.length === 0 ? (
                            <p className="px-3 py-2.5 text-xs text-slate-500">
                              No matching uploaded colleges found. Continue typing to add as new.
                            </p>
                          ) : (
                            nameSuggestions.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => selectCatalogCollege(item)}
                                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-blue-50"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-slate-900">
                                    {item.name}
                                  </p>
                                  <p className="truncate text-xs text-slate-500">
                                    {item.code} &bull; {item.city}, {item.state}
                                  </p>
                                </div>
                                <span className="ml-2 shrink-0 text-xs font-medium text-blue-600">
                                  Select
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  <FormInput
                    label="College Code"
                    placeholder="Auto-generated if blank"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                  />
                  <FormInput
                    label="Accreditation / University"
                    placeholder="e.g. NAAC A+ or University of Calicut"
                    value={form.accreditation}
                    onChange={(e) => setForm({ ...form, accreditation: e.target.value })}
                  />
                  <FormInput
                    label="City / District"
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    required
                  />
                  <FormInput
                    label="State"
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    required
                  />
                  <FormInput
                    label="Country"
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value })}
                    required
                  />
                  <FormSelect
                    label="Status"
                    value={form.isActive ? "ACTIVE" : "INACTIVE"}
                    onChange={(e) =>
                      setForm({ ...form, isActive: e.target.value === "ACTIVE" })
                    }
                    options={[
                      { label: "Active", value: "ACTIVE" },
                      { label: "Inactive", value: "INACTIVE" },
                    ]}
                  />
                  <div className="sm:col-span-2">
                    <FormInput
                      label="Website"
                      placeholder="https://example.edu.in"
                      value={form.website}
                      onChange={(e) => setForm({ ...form, website: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <SearchableSelect
                      label="Assign College Admin (Optional)"
                      value={form.adminUserId}
                      onChange={(val) => setForm({ ...form, adminUserId: val })}
                      onSearchChange={searchCollegeAdmins}
                      loading={adminSearchLoading}
                      placeholder="Unassigned — search College Admin by name or email..."
                      options={[
                        { label: "Unassigned (No admin)", value: "" },
                        ...adminOptions.map((a) => ({
                          label: a.fullName,
                          sublabel: a.email,
                          value: a.id,
                        })),
                      ]}
                    />
                  </div>
                </div>
              </div>

              {/* Departments */}
              <div className="space-y-3 border-t border-slate-200 pt-5">
                {editDetailsLoading && (
                  <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-700">
                    Loading existing departments and courses...
                  </p>
                )}
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">
                      Departments ({deptRows.length})
                    </h4>
                    <p className="text-xs text-slate-500">
                      Manage academic departments under this college.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDeptRows((prev) => [...prev, { name: "", code: "" }])
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Department
                  </button>
                </div>

                {deptRows.map((dept, idx) => (
                  <div
                    key={idx}
                    className="grid items-end gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-5"
                  >
                    <div className="sm:col-span-3">
                      <FormInput
                        label="Department Name"
                        placeholder="e.g. Computer Science"
                        value={dept.name}
                        onChange={(e) =>
                          setDeptRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, name: e.target.value } : r
                            )
                          )
                        }
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <FormInput
                        label="Code"
                        placeholder="CSE"
                        value={dept.code}
                        onChange={(e) =>
                          setDeptRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, code: e.target.value } : r
                            )
                          )
                        }
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setDeptRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded-lg px-2.5 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Courses */}
              <div className="space-y-3 border-t border-slate-200 pt-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">
                      Courses Offered ({courseRows.length})
                    </h4>
                    <p className="text-xs text-slate-500">
                      Edit existing courses or add new courses with degree, duration, intake, tuition fee, and booking fee.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCourseRows((prev) => [
                        ...prev,
                        {
                          name: "",
                          code: "",
                          degreeType: "Undergraduate",
                          durationYears: "3",
                          intakeCapacity: "60",
                          tuitionFee: "50000",
                          bookingFee: "10000",
                          isActive: true,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Course
                  </button>
                </div>

                {courseRows.map((course, idx) => (
                  <div
                    key={idx}
                    className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <FormInput
                          label="Course Name"
                          placeholder="e.g. B.Sc Computer Science Honours"
                          value={course.name}
                          onChange={(e) =>
                            setCourseRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, name: e.target.value } : r
                              )
                            )
                          }
                        />
                      </div>
                      <FormInput
                        label="Course Code"
                        placeholder="Auto if blank"
                        value={course.code}
                        onChange={(e) =>
                          setCourseRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, code: e.target.value } : r
                            )
                          )
                        }
                      />
                    </div>

                    <div className="grid gap-3 sm:grid-cols-5">
                      <FormSelect
                        label="Degree"
                        value={course.degreeType}
                        onChange={(e) =>
                          setCourseRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, degreeType: e.target.value } : r
                            )
                          )
                        }
                        options={[
                          { label: "Undergraduate", value: "Undergraduate" },
                          { label: "Postgraduate", value: "Postgraduate" },
                          { label: "Diploma", value: "Diploma" },
                        ]}
                      />
                      <FormInput
                        label="Duration (Yrs)"
                        type="number"
                        value={course.durationYears}
                        onChange={(e) =>
                          setCourseRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, durationYears: e.target.value } : r
                            )
                          )
                        }
                      />
                      <FormInput
                        label="Intake"
                        type="number"
                        value={course.intakeCapacity}
                        onChange={(e) =>
                          setCourseRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, intakeCapacity: e.target.value } : r
                            )
                          )
                        }
                      />
                      <FormInput
                        label="Tuition Fee"
                        type="number"
                        value={course.tuitionFee}
                        onChange={(e) =>
                          setCourseRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, tuitionFee: e.target.value } : r
                            )
                          )
                        }
                      />
                      <FormInput
                        label="Booking Fee"
                        type="number"
                        value={course.bookingFee}
                        onChange={(e) =>
                          setCourseRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, bookingFee: e.target.value } : r
                            )
                          )
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={course.isActive}
                          onChange={(e) =>
                            setCourseRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, isActive: e.target.checked } : r
                              )
                            )
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                        <span>Active course</span>
                      </label>
                      {!course.id && (
                        <button
                          type="button"
                          onClick={() =>
                            setCourseRows((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-xs font-medium text-rose-600 hover:underline"
                        >
                          Remove Course
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="sticky bottom-0 -mx-6 -mb-6 flex justify-end gap-2 border-t border-slate-200 bg-white/95 px-6 py-4 backdrop-blur-xs">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? "Saving..." : editingCollege ? "Save Changes" : "Create College"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Import Colleges from CSV
                </h3>
                <p className="text-xs text-slate-500">
                  Required columns: name, city, state. Optional: code, country, accreditation, website.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFileChange}
                  className="text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-3.5 file:py-2 file:text-xs file:font-medium file:text-white hover:file:bg-blue-700"
                />
                <button
                  type="button"
                  onClick={downloadSampleCsv}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Sample CSV
                </button>
              </div>

              {importError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                  {importError}
                </div>
              )}

              {parsedRows.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-slate-800">
                    Ready to import <span className="text-blue-600">{parsedRows.length}</span>{" "}
                    college(s)
                    {parsedRows.some((r) => r.courses?.length) && (
                      <>
                        {" "}
                        and{" "}
                        <span className="text-blue-600">
                          {parsedRows.reduce((s, r) => s + (r.courses?.length ?? 0), 0)}
                        </span>{" "}
                        course(s)
                      </>
                    )}{" "}
                    (showing first {Math.min(5, parsedRows.length)}):
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="min-w-full divide-y divide-slate-200 text-xs">
                      <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Name</th>
                          <th className="px-3 py-2">Code</th>
                          <th className="px-3 py-2">City</th>
                          <th className="px-3 py-2">State</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedRows.slice(0, 5).map((r, i) => (
                          <tr key={i}>
                            <td className="px-3 py-2 font-medium text-slate-900">{r.name}</td>
                            <td className="px-3 py-2 text-slate-500">{r.code ?? "Auto"}</td>
                            <td className="px-3 py-2 text-slate-700">{r.city}</td>
                            <td className="px-3 py-2 text-slate-700">{r.state}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={parsedRows.length === 0 || importing}
                  onClick={() => void handleImportSubmit()}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {importing
                    ? importProgress || "Importing..."
                    : `Import ${parsedRows.length || ""} Colleges`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget === "ALL" ? "Delete All Colleges" : "Delete College"
        }
        description={
          deleteTarget === "ALL"
            ? "Are you sure you want to delete all colleges (and their departments/courses) from the database? Colleges with existing student applications will be preserved."
            : `Are you sure you want to delete ${deleteTarget?.name ?? ""}?`
        }
        confirmLabel={deleteTarget === "ALL" ? "Clear All" : "Delete"}
        variant="danger"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(approvalTarget)}
        title={
          approvalTarget?.mode === "approve"
            ? "Approve College"
            : approvalTarget?.mode === "reject"
              ? "Reject College Registration"
              : "Deactivate College"
        }
        description={
          approvalTarget?.mode === "approve"
            ? `Approve ${approvalTarget.college.name} and activate its College Admin account?`
            : approvalTarget?.mode === "reject"
              ? `Reject ${approvalTarget?.college.name ?? ""}? Its admin account will remain blocked from signing in.`
              : `Deactivate ${approvalTarget?.college.name ?? ""}? Its admin account and active sessions will be disabled.`
        }
        confirmLabel={
          approvalTarget?.mode === "approve"
            ? "Approve"
            : approvalTarget?.mode === "reject"
              ? "Reject"
              : "Deactivate"
        }
        variant={approvalTarget?.approved ? "primary" : "danger"}
        loading={approving}
        onConfirm={() => void handleConfirmApproval()}
        onCancel={() => setApprovalTarget(null)}
      />
    </SuperAdminShell>
  );
}
