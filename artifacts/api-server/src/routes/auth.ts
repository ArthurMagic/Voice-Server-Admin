import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { verifyPassword } from "../lib/password";
import { z } from "zod";

const router: IRouter = Router();

const VerifyBody = z.object({
  spokenUserId: z.string().min(1),
  password: z.string().min(1),
});

/**
 * POST /auth/verify
 *
 * AGI-interner Endpunkt: Prüft Benutzerkennung + Passphrase.
 * Gibt bei Erfolg Benutzerdaten zurück, bei Fehler 401.
 *
 * Dieser Endpunkt ist bewusst NICHT durch adminAuth geschützt –
 * er wird ausschließlich von localhost-AGI-Skripten aufgerufen.
 * Bind Asterisk auf localhost, um externen Zugriff zu unterbinden.
 */
router.post("/auth/verify", async (req, res) => {
  const parsed = VerifyBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Ungültige Anfrage", details: parsed.error.flatten() });
    return;
  }

  const { spokenUserId, password } = parsed.data;

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.spokenUserId, spokenUserId.toLowerCase().trim()))
    .limit(1);

  if (!user || !user.active) {
    // Konstante Verzögerung gegen Timing-Angriffe
    await new Promise((r) => setTimeout(r, 150 + Math.random() * 100));
    res.status(401).json({ error: "Authentifizierung fehlgeschlagen" });
    return;
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "Authentifizierung fehlgeschlagen" });
    return;
  }

  res.json({
    id:           user.id,
    username:     user.username,
    spokenUserId: user.spokenUserId,
    role:         user.role,
    active:       user.active,
  });
});

export default router;
