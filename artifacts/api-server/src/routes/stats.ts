import { Router, type IRouter } from "express";
import { eq, count, gte, sql } from "drizzle-orm";
import { db, usersTable, protocolsTable, logsTable } from "@workspace/db";
import { GetStatsResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/stats", async (_req, res): Promise<void> => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [
    totalUsersResult,
    activeUsersResult,
    totalProtocolsResult,
    activeProtocolsResult,
    totalCallsResult,
    callsTodayResult,
    successTodayResult,
    failedTodayResult,
    recentActivity,
    protocolsByRoleResult,
  ] = await Promise.all([
    db.select({ count: count() }).from(usersTable),
    db.select({ count: count() }).from(usersTable).where(eq(usersTable.active, true)),
    db.select({ count: count() }).from(protocolsTable),
    db.select({ count: count() }).from(protocolsTable).where(eq(protocolsTable.enabled, true)),
    db.select({ count: count() }).from(logsTable),
    db.select({ count: count() }).from(logsTable).where(gte(logsTable.timestamp, today)),
    db
      .select({ count: count() })
      .from(logsTable)
      .where(sql`${logsTable.result} = 'success' AND ${logsTable.timestamp} >= ${today}`),
    db
      .select({ count: count() })
      .from(logsTable)
      .where(sql`${logsTable.result} IN ('failed', 'denied', 'timeout', 'cancelled') AND ${logsTable.timestamp} >= ${today}`),
    db
      .select()
      .from(logsTable)
      .orderBy(sql`${logsTable.timestamp} DESC`)
      .limit(10),
    db
      .select({ role: protocolsTable.roleRequired, count: count() })
      .from(protocolsTable)
      .groupBy(protocolsTable.roleRequired),
  ]);

  const stats = {
    totalUsers: totalUsersResult[0]?.count ?? 0,
    activeUsers: activeUsersResult[0]?.count ?? 0,
    totalProtocols: totalProtocolsResult[0]?.count ?? 0,
    activeProtocols: activeProtocolsResult[0]?.count ?? 0,
    totalCalls: totalCallsResult[0]?.count ?? 0,
    callsToday: callsTodayResult[0]?.count ?? 0,
    successfulCallsToday: successTodayResult[0]?.count ?? 0,
    failedCallsToday: failedTodayResult[0]?.count ?? 0,
    recentActivity: recentActivity.map((log) => ({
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
    })),
    protocolsByRole: protocolsByRoleResult.map((r) => ({
      role: r.role,
      count: r.count,
    })),
  };

  res.json(GetStatsResponse.parse(stats));
});

export default router;
