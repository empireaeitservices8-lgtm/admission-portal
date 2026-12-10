import type { Request, Response } from "express";
import * as auditService from "../services/audit.service";
import { sendPaginated } from "../utils/apiResponse";

export async function listAuditLogs(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const search = req.query.search as string | undefined;
  const entityType = req.query.entityType as string | undefined;
  const action = req.query.action as string | undefined;

  const { items, total } = await auditService.listAuditLogs({
    search,
    entityType,
    action,
    page,
    limit,
  });

  sendPaginated(res, items, { page, limit, total }, "Audit logs fetched");
}

export async function streamAuditLogs(req: Request, res: Response): Promise<void> {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let closed = false;
  let seenIds = new Set<string>();

  try {
    const initial = await auditService.getRecentAuditLogs(20);
    seenIds = new Set(initial.map((item) => item.id));
  } catch {
    // Non-fatal; stream still attaches
  }

  if (closed) return;
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  let timer: ReturnType<typeof setTimeout> | null = null;
  const pushLatest = async () => {
    if (closed) return;
    try {
      const latest = await auditService.getRecentAuditLogs(20);
      const fresh = latest.filter((item) => !seenIds.has(item.id));
      for (const item of latest) {
        seenIds.add(item.id);
      }
      if (seenIds.size > 200) {
        seenIds = new Set(latest.map((item) => item.id));
      }
      if (!closed && fresh.length > 0) {
        res.write(`event: audit\ndata: ${JSON.stringify(fresh)}\n\n`);
      }
    } catch {
      // Ignore transient query errors on live stream
    }
  };

  const onMutation = () => {
    if (closed) return;
    if (timer) clearTimeout(timer);
    // Small delay lets async post-commit audit writes finish before querying
    timer = setTimeout(() => {
      void pushLatest();
    }, 80);
  };

  auditService.auditEventBus.on("mutation", onMutation);

  const heartbeat = setInterval(() => {
    if (!closed) {
      res.write(`: ping\n\n`);
    }
  }, 25000);

  req.on("close", () => {
    closed = true;
    if (timer) clearTimeout(timer);
    clearInterval(heartbeat);
    auditService.auditEventBus.off("mutation", onMutation);
  });
}

