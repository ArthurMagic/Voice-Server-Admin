import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, protocolsTable } from "@workspace/db";
import {
  CreateProtocolBody,
  UpdateProtocolBody,
  GetProtocolParams,
  UpdateProtocolParams,
  DeleteProtocolParams,
  ListProtocolsResponse,
  GetProtocolResponse,
  CreateProtocolResponse,
  UpdateProtocolResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

function toApiProtocol(protocol: typeof protocolsTable.$inferSelect) {
  return {
    id: protocol.id,
    code: protocol.code,
    name: protocol.name,
    description: protocol.description,
    command: protocol.command,
    roleRequired: protocol.roleRequired as "admin" | "support" | "user",
    confirmationRequired: protocol.confirmationRequired,
    enabled: protocol.enabled,
    createdAt: protocol.createdAt.toISOString(),
  };
}

router.get("/protocols", async (_req, res): Promise<void> => {
  const protocols = await db.select().from(protocolsTable).orderBy(protocolsTable.createdAt);
  res.json(ListProtocolsResponse.parse(protocols.map(toApiProtocol)));
});

router.post("/protocols", async (req, res): Promise<void> => {
  const parsed = CreateProtocolBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [protocol] = await db
    .insert(protocolsTable)
    .values({
      ...parsed.data,
      confirmationRequired: parsed.data.confirmationRequired ?? true,
      enabled: parsed.data.enabled ?? true,
    })
    .returning();

  res.status(201).json(CreateProtocolResponse.parse(toApiProtocol(protocol)));
});

router.get("/protocols/:id", async (req, res): Promise<void> => {
  const params = GetProtocolParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [protocol] = await db.select().from(protocolsTable).where(eq(protocolsTable.id, params.data.id));
  if (!protocol) {
    res.status(404).json({ error: "Protocol not found" });
    return;
  }
  res.json(GetProtocolResponse.parse(toApiProtocol(protocol)));
});

router.put("/protocols/:id", async (req, res): Promise<void> => {
  const params = UpdateProtocolParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateProtocolBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [protocol] = await db
    .update(protocolsTable)
    .set(parsed.data)
    .where(eq(protocolsTable.id, params.data.id))
    .returning();

  if (!protocol) {
    res.status(404).json({ error: "Protocol not found" });
    return;
  }
  res.json(UpdateProtocolResponse.parse(toApiProtocol(protocol)));
});

router.delete("/protocols/:id", async (req, res): Promise<void> => {
  const params = DeleteProtocolParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [protocol] = await db
    .delete(protocolsTable)
    .where(eq(protocolsTable.id, params.data.id))
    .returning();

  if (!protocol) {
    res.status(404).json({ error: "Protocol not found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
