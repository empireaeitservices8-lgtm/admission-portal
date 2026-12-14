"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, Radio, RefreshCw, X } from "lucide-react";
import { SuperAdminShell } from "@/components/dashboards/SuperAdminShell";
import {
  DataTable,
  FilterDropdown,
  PageHeader,
  Pagination,
  SearchInput,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { ApiClientError, auditLogsApi, type AuditLogEntry } from "@/lib/api-client";
import { CONSULTANCY_ENABLED } from "@/lib/features";

function inferActionVariant(action: string): "success" | "danger" | "warning" | "info" {
  const upper = action.toUpperCase();
  if (
    upper.includes("APPROVED") ||
    upper.includes("CREATED") ||
    upper.includes("ACTIVATED") ||
    upper.includes("REGISTERED") ||
    upper.includes("IMPORTED")
  ) {
    return "success";
  }
  if (
    upper.includes("REJECTED") ||
    upper.includes("DELETED") ||
    upper.includes("CLEARED") ||
    upper.includes("DEACTIVATED")
  ) {
    return "danger";
  }
  if (upper.includes("RESET") || upper.includes("PENDING")) {
    return "warning";
  }
  return "info";
}

function matchesFilters(
  log: AuditLogEntry,
  search: string,
  entityType: string
): boolean {
  if (entityType && log.entityType !== entityType) return false;
  if (!search.trim()) return true;
  const q = search.trim().toLowerCase();
  return (
    log.action.toLowerCase().includes(q) ||
    log.entityType.toLowerCase().includes(q) ||
    (log.entityId ?? "").toLowerCase().includes(q) ||
    (log.actor?.fullName ?? "").toLowerCase().includes(q) ||
    (log.actor?.email ?? "").toLowerCase().includes(q)
  );
}

export default function SuperAdminAuditLogsPage() {
  const { showToast } = useToast();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [liveEnabled, setLiveEnabled] = useState(true);
  const [streamStatus, setStreamStatus] = useState<
    "connected" | "connecting" | "paused" | "reconnecting"
  >("connecting");
  const [highlightedIds, setHighlightedIds] = useState<Record<string, boolean>>({});
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");

  const filtersRef = useRef({ search: "", entityType: "", page: 1 });
  filtersRef.current = { search: debouncedSearch, entityType: entityFilter, page };

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await auditLogsApi.list({
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        ...(entityFilter ? { entityType: entityFilter } : {}),
        page,
        limit: 20,
      });
      setLogs(res.data);
      setTotalPages(res.pagination.totalPages);
      setTotal(res.pagination.total);
      setLastSyncedAt(new Date().toLocaleTimeString());
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load audit logs",
        message: err instanceof ApiClientError ? err.message : "Network error",
      });
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, entityFilter, page, showToast]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    if (!liveEnabled) {
      setStreamStatus("paused");
      return;
    }

    let unsubscribe: (() => void) | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      setStreamStatus("connecting");
      unsubscribe = auditLogsApi.subscribeStream({
        onConnected: () => {
          if (!cancelled) setStreamStatus("connected");
        },
        onEvents: (freshLogs) => {
          if (cancelled) return;
          setLastSyncedAt(new Date().toLocaleTimeString());

          const {
            search: currentSearch,
            entityType: currentEntity,
            page: currentPage,
          } = filtersRef.current;

          const matching = freshLogs.filter((item) =>
            matchesFilters(item, currentSearch, currentEntity)
          );
          if (matching.length === 0) return;

          setTotal((prev) => prev + matching.length);
          if (currentPage === 1) {
            setLogs((prev) => {
              const existingIds = new Set(prev.map((p) => p.id));
              const uniqueFresh = matching.filter((m) => !existingIds.has(m.id));
              if (uniqueFresh.length === 0) return prev;
              return [...uniqueFresh, ...prev].slice(0, 20);
            });

            const freshMap: Record<string, boolean> = {};
            for (const item of matching) {
              freshMap[item.id] = true;
            }
            setHighlightedIds((prev) => ({ ...prev, ...freshMap }));
            setTimeout(() => {
              if (cancelled) return;
              setHighlightedIds((prev) => {
                const next = { ...prev };
                for (const item of matching) {
                  delete next[item.id];
                }
                return next;
              });
            }, 4000);
          }
        },
        onError: () => {
          if (cancelled) return;
          setStreamStatus("reconnecting");
          reconnectTimer = setTimeout(() => {
            unsubscribe?.();
            connect();
          }, 4000);
        },
      });
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      unsubscribe?.();
    };
  }, [liveEnabled]);

  return (
    <SuperAdminShell>
      <PageHeader
        title="Audit Logs"
        description="Real-time immutable security and administrative event trail."
        breadcrumbs={[
          { label: "Super Admin", href: "/super-admin" },
          { label: "Audit Logs" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
                streamStatus === "connected"
                  ? "bg-emerald-50 text-emerald-700"
                  : streamStatus === "paused"
                    ? "bg-slate-100 text-slate-600"
                    : "bg-amber-50 text-amber-700"
              }`}
            >
              <Radio
                className={`h-3.5 w-3.5 ${
                  streamStatus === "connected" ? "animate-pulse text-emerald-600" : ""
                }`}
              />
              {streamStatus === "connected"
                ? "Live Stream"
                : streamStatus === "paused"
                  ? "Paused"
                  : streamStatus === "reconnecting"
                    ? "Reconnecting..."
                    : "Connecting..."}
            </span>

            <button
              type="button"
              onClick={() => setLiveEnabled((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {liveEnabled ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause Live</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>Resume Live</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void fetchLogs()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput
            value={search}
            onChange={(val) => {
              setPage(1);
              setSearch(val);
            }}
            placeholder="Search action, actor, email, or entity..."
            className="w-full sm:w-80"
          />
          <FilterDropdown
            label="Entity"
            value={entityFilter}
            onChange={(val) => {
              setPage(1);
              setEntityFilter(val);
            }}
            options={[
              { label: "User", value: "User" },
              { label: "College", value: "College" },
              ...(CONSULTANCY_ENABLED
                ? [{ label: "Consultancy", value: "Consultancy" }]
                : []),
            ]}
          />
        </div>
        {lastSyncedAt && (
          <p className="text-xs text-slate-500">
            Last synced: {lastSyncedAt} • {total} total events
          </p>
        )}
      </div>

      <DataTable
        loading={loading && logs.length === 0}
        data={logs}
        rowKey={(r) => r.id}
        emptyTitle="No audit events found"
        emptyDescription="Actions such as logins, registrations, approvals, and college updates will appear here in real time."
        columns={[
          {
            key: "time",
            header: "Timestamp",
            render: (r) => (
              <div className="flex items-center gap-2">
                {highlightedIds[r.id] && (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                )}
                <span className="whitespace-nowrap text-xs text-slate-700">
                  {new Date(r.createdAt).toLocaleString()}
                </span>
              </div>
            ),
          },
          {
            key: "actor",
            header: "Actor",
            render: (r) =>
              r.actor ? (
                <div>
                  <p className="font-medium text-slate-900">{r.actor.fullName}</p>
                  <p className="text-xs text-slate-500">
                    {r.actor.email} • {r.actor.role.replace(/_/g, " ")}
                  </p>
                </div>
              ) : (
                <span className="text-xs text-slate-500">System / Unauthenticated</span>
              ),
          },
          {
            key: "action",
            header: "Action",
            render: (r) => (
              <StatusBadge status={r.action} variant={inferActionVariant(r.action)} />
            ),
          },
          {
            key: "entity",
            header: "Entity",
            render: (r) => (
              <div>
                <p className="text-sm font-medium text-slate-800">{r.entityType}</p>
                <p className="font-mono text-xs text-slate-500">
                  {r.entityId ?? "-"}
                </p>
              </div>
            ),
          },
          {
            key: "details",
            header: "Details",
            render: (r) => (
              <button
                type="button"
                onClick={() => setSelectedLog(r)}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                Inspect
              </button>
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

      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Audit Event Details
                </h3>
                <p className="font-mono text-xs text-slate-500">{selectedLog.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
                <div>
                  <p className="text-slate-500">Action</p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {selectedLog.action}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Timestamp</p>
                  <p className="mt-0.5 font-medium text-slate-900">
                    {new Date(selectedLog.createdAt).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Entity</p>
                  <p className="mt-0.5 font-medium text-slate-900">
                    {selectedLog.entityType} ({selectedLog.entityId ?? "-"})
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Actor</p>
                  <p className="mt-0.5 font-medium text-slate-900">
                    {selectedLog.actor
                      ? `${selectedLog.actor.fullName} (${selectedLog.actor.role})`
                      : "System"}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">IP Address</p>
                  <p className="mt-0.5 font-mono text-slate-800">
                    {selectedLog.ipAddress ?? "-"}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">User Agent</p>
                  <p className="mt-0.5 truncate text-slate-800">
                    {selectedLog.userAgent ?? "-"}
                  </p>
                </div>
              </div>

              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Metadata
                </p>
                <pre className="max-h-52 overflow-auto rounded-xl border border-slate-200 bg-slate-900 p-3 text-xs text-slate-100">
                  {selectedLog.metadata
                    ? JSON.stringify(selectedLog.metadata, null, 2)
                    : "{}"}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </SuperAdminShell>
  );
}
