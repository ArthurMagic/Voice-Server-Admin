import { Router, type IRouter } from "express";
import { eq, desc, count } from "drizzle-orm";
import { db, logsTable } from "@workspace/db";
import {
  CreateLogBody,
  GetLogParams,
  ListLogsQueryParams,
  ListLogsResponse,
  GetLogResponse,
  CreateLogResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

function toApiLog(log: typeof logsTable.$inferSelect) {
  return {
    id: log.id,
    timestamp: log.timestamp.toISOString(),
    callerId: log.callerId ?? null,
    username: log.username ?? null,
    role: log.role ?? null,
    recognizedText: log.recognizedText ?? null,
    protocolCode: log.protocolCode ?? null,
    confidenceScore: log.confidenceScore ?? null,
    result: log.result as "success" | "failed" | "denied" | "timeout" | "cancelled",
    executedCommand: log.executedCommand ?? null,
  };
}

router.get("/logs", async (req, res): Promise<void> => {
  const queryParams = ListLogsQueryParams.safeParse(req.query);
  if (!queryParams.success) {
    res.status(400).json({ error: queryParams.error.message });
    return;
  }

  const limit = queryParams.data.limit ?? 50;
  const offset = queryParams.data.offset ?? 0;

  const [totalResult, items] = await Promise.all([
    db.select({ count: count() }).from(logsTable),
    db.select().from(logsTable).orderBy(desc(logsTable.timestamp)).limit(limit).offset(offset),
  ]);

  const total = totalResult[0]?.count ?? 0;
  res.json(ListLogsResponse.parse({ total, items: items.map(toApiLog) }));
});

router.post("/logs", async (req, res): Promise<void> => {
  const parsed = CreateLogBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [log] = await db.insert(logsTable).values(parsed.data).returning();
  res.status(201).json(CreateLogResponse.parse(toApiLog(log)));
});

router.get("/logs/:id", async (req, res): Promise<void> => {
  const params = GetLogParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [log] = await db.select().from(logsTable).where(eq(logsTable.id, params.data.id));
  if (!log) {
    res.status(404).json({ error: "Log not found" });
    return;
  }
  res.json(GetLogResponse.parse(toApiLog(log)));
});

export default router;
