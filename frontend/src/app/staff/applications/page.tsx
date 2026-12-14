"use client";

import React, { useCallback, useEffect, useState } from "react";
import { StaffShell } from "@/components/dashboards/StaffShell";
import {
  DataTable,
  FormInput,
  PageHeader,
  StatusBadge,
  useToast,
} from "@/components/ui";
import {
  ApiClientError,
  applicationsApi,
  type ApplicationItem,
} from "@/lib/api-client";

export default function StaffApplicationsPage() {
  const { showToast } = useToast();
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [activeApp, setActiveApp] = useState<ApplicationItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [noteInput, setNoteInput] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await applicationsApi.list({ limit: 50 });
      setApplications(res.data.items);
      setActiveApp((prev) => {
        if (!prev) return res.data.items[0] ?? null;
        return res.data.items.find((item) => item.id === prev.id) ?? res.data.items[0] ?? null;
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load applications",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchApplications();
  }, [fetchApplications]);

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeApp || !noteInput.trim()) return;
    setSaving(true);
    try {
      await applicationsApi.addNote(activeApp.id, { note: noteInput.trim() });
      setNoteInput("");
      showToast({ type: "success", title: "Follow-up note saved" });
      await fetchApplications();
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to save note",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <StaffShell>
      <PageHeader
        title="Application Assistance & Follow-Up Notes"
        description="Track assigned student applications and record counseling follow-ups."
        breadcrumbs={[
          { label: "Staff Portal", href: "/staff" },
          { label: "Applications" },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <DataTable
            loading={loading}
            data={applications}
            rowKey={(r) => r.id}
            onRowClick={(r) => setActiveApp(r)}
            emptyTitle="No assigned applications"
            emptyDescription="Applications assigned to you will appear here."
            columns={[
              { key: "name", header: "Student", render: (r) => r.studentName },
              { key: "course", header: "Course", render: (r) => r.courseName },
              {
                key: "status",
                header: "Application",
                render: (r) => <StatusBadge status={r.status} />,
              },
              {
                key: "followUp",
                header: "Last Follow-Up",
                render: (r) =>
                  r.lastFollowUpAt
                    ? new Date(r.lastFollowUpAt).toLocaleDateString()
                    : "-",
              },
            ]}
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          {activeApp ? (
            <>
              <h3 className="text-base font-semibold text-slate-900">
                Follow-Up Notes: {activeApp.studentName}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">{activeApp.courseName}</p>

              <form onSubmit={handleAddNote} className="mt-4 space-y-3">
                <FormInput
                  label="New Follow-Up Note"
                  placeholder="Call summary or next action..."
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  required
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Note"}
                </button>
              </form>

              <ul className="mt-5 space-y-2.5">
                {activeApp.notes.length === 0 ? (
                  <li className="text-xs text-slate-400">No follow-up notes yet.</li>
                ) : (
                  activeApp.notes.map((n) => (
                    <li
                      key={n.id}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700"
                    >
                      <p>{n.note}</p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {n.authorName} &bull; {new Date(n.createdAt).toLocaleString()}
                      </p>
                    </li>
                  ))
                )}
              </ul>
            </>
          ) : (
            <p className="text-sm text-slate-500">Select a student to view notes.</p>
          )}
        </div>
      </div>
    </StaffShell>
  );
}
