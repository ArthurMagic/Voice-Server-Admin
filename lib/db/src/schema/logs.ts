import { pgTable, serial, text, real, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const logsTable = pgTable("logs", {
  id: serial("id").primaryKey(),
  timestamp: timestamp("timestamp").notNull().defaultNow(),
  callerId: text("caller_id"),
  username: text("username"),
  role: text("role"),
  recognizedText: text("recognized_text"),
  protocolCode: text("protocol_code"),
  confidenceScore: real("confidence_score"),
  result: text("result", { enum: ["success", "failed", "denied", "timeout", "cancelled"] }).notNull(),
  executedCommand: text("executed_command"),
});

export const insertLogSchema = createInsertSchema(logsTable).omit({ id: true, timestamp: true });
export type InsertLog = z.infer<typeof insertLogSchema>;
export type Log = typeof logsTable.$inferSelect;
