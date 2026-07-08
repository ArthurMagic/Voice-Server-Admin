#!/usr/bin/env tsx
/**
 * VoiceAdmin – Seed-Skript
 * Befüllt die Datenbank mit initialen Benutzern, Protokollen und Beispiel-Logs.
 * Wird vom Installer in Phase 10 ausgeführt.
 *
 * Aufruf:  pnpm --filter @workspace/scripts run seed
 *       oder direkt: tsx scripts/src/seed.ts
 */

import { db, usersTable, protocolsTable, logsTable } from "@workspace/db";
import { createHash } from "crypto";
import { scrypt, randomBytes } from "crypto";

function scryptAsync(password: string, salt: string, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = await scryptAsync(password, salt, 64);
  return `${salt}:${key.toString("hex")}`;
}

// ── Benutzer ──────────────────────────────────────────────────────────────────
const USERS = [
  {
    username: "admin",
    spokenUserId: "alpha-one",
    password: "admin1234",
    role: "admin" as const,
    active: true,
  },
  {
    username: "support_frank",
    spokenUserId: "bravo-seven",
    password: "frank5678",
    role: "support" as const,
    active: true,
  },
  {
    username: "viewer_lisa",
    spokenUserId: "charlie-three",
    password: "lisa9012",
    role: "user" as const,
    active: true,
  },
  {
    username: "backup_admin",
    spokenUserId: "delta-nine",
    password: "backup3456",
    role: "admin" as const,
    active: false,
  },
];

// ── Protokolle ────────────────────────────────────────────────────────────────
const PROTOCOLS = [
  {
    code: "X37",
    name: "System-Neustart",
    description: "Fährt das System herunter und startet es neu",
    command: "shutdown -r +1 'VoiceAdmin: Neustart angeordnet'",
    roleRequired: "admin" as const,
    confirmationRequired: true,
    enabled: true,
  },
  {
    code: "A12",
    name: "Docker-Dienste neustarten",
    description: "Startet alle Docker-Container neu",
    command: "docker restart $(docker ps -q)",
    roleRequired: "admin" as const,
    confirmationRequired: true,
    enabled: true,
  },
  {
    code: "B99",
    name: "System-Update",
    description: "Führt apt-get upgrade durch",
    command: "DEBIAN_FRONTEND=noninteractive apt-get upgrade -y",
    roleRequired: "admin" as const,
    confirmationRequired: true,
    enabled: true,
  },
  {
    code: "T55",
    name: "Nginx neustarten",
    description: "Startet den Nginx-Webserver neu",
    command: "systemctl restart nginx",
    roleRequired: "support" as const,
    confirmationRequired: false,
    enabled: true,
  },
  {
    code: "S10",
    name: "System-Status",
    description: "Gibt den aktuellen Systemstatus aus (Logging)",
    command: "systemctl status --no-pager | head -20",
    roleRequired: "user" as const,
    confirmationRequired: false,
    enabled: true,
  },
  {
    code: "N21",
    name: "Netzwerkdienste neustarten",
    description: "Startet Networking und DNS neu",
    command: "systemctl restart networking systemd-resolved",
    roleRequired: "admin" as const,
    confirmationRequired: true,
    enabled: true,
  },
  {
    code: "D44",
    name: "Datenbank-Backup",
    description: "Erstellt ein PostgreSQL-Dump-Backup",
    command: "pg_dump voiceadmin > /var/backups/voiceadmin-$(date +%Y%m%d).sql",
    roleRequired: "support" as const,
    confirmationRequired: false,
    enabled: true,
  },
  {
    code: "F08",
    name: "Festplattenplatz prüfen",
    description: "Zeigt die aktuelle Festplattennutzung",
    command: "df -h",
    roleRequired: "user" as const,
    confirmationRequired: false,
    enabled: false,
  },
];

// ── Anruf-Logs ────────────────────────────────────────────────────────────────
function minsAgo(n: number): Date {
  return new Date(Date.now() - n * 60 * 1000);
}

const LOGS = [
  { minsAgo: 5,    caller: "+4930123456", user: "admin",        role: "admin",   text: "X-Ray drei sieben",          code: "X37",  conf: 0.91, result: "success"   as const, cmd: "shutdown -r +1 'VoiceAdmin: Neustart angeordnet'" },
  { minsAgo: 42,   caller: "+4930123456", user: "support_frank",role: "support", text: "Tango fünf fünf",             code: "T55",  conf: 0.87, result: "success"   as const, cmd: "systemctl restart nginx" },
  { minsAgo: 135,  caller: "+4930123456", user: "admin",        role: "admin",   text: "Bravo neun neun",             code: "B99",  conf: 0.83, result: "success"   as const, cmd: "DEBIAN_FRONTEND=noninteractive apt-get upgrade -y" },
  { minsAgo: 195,  caller: "+491701234",  user: "Unknown",      role: "user",    text: "Unbekannte Benutzerkennung",  code: null,   conf: 0.32, result: "failed"    as const, cmd: null },
  { minsAgo: 255,  caller: "+4930123456", user: "support_frank",role: "support", text: "November zwei eins",          code: "N21",  conf: 0.78, result: "denied"    as const, cmd: null },
  { minsAgo: 975,  caller: "+4930123456", user: "admin",        role: "admin",   text: "Alpha eins zwei",             code: "A12",  conf: 0.89, result: "success"   as const, cmd: "docker restart $(docker ps -q)" },
  { minsAgo: 1440, caller: "+4930123456", user: "viewer_lisa",  role: "user",    text: "Sierra eins null",            code: "S10",  conf: 0.92, result: "success"   as const, cmd: "systemctl status --no-pager | head -20" },
  { minsAgo: 2100, caller: "+4930123456", user: "admin",        role: "admin",   text: "Delta vier vier",             code: "D44",  conf: 0.85, result: "cancelled" as const, cmd: null },
  { minsAgo: 2940, caller: "+4930123456", user: "support_frank",role: "support", text: "Tango fünf fünf",             code: "T55",  conf: 0.76, result: "success"   as const, cmd: "systemctl restart nginx" },
  { minsAgo: 4260, caller: "+4930123456", user: "admin",        role: "admin",   text: "Xray drei sieben",            code: "X37",  conf: 0.94, result: "success"   as const, cmd: "shutdown -r +1 'VoiceAdmin: Neustart angeordnet'" },
];

// ── Haupt-Funktion ─────────────────────────────────────────────────────────────
async function seed() {
  console.log("🌱 VoiceAdmin Seed gestartet...\n");

  // ── Benutzer anlegen ─────────────────────────────────────────────────────────
  console.log("👤 Benutzer anlegen...");
  for (const u of USERS) {
    try {
      const passwordHash = await hashPassword(u.password);
      await db
        .insert(usersTable)
        .values({
          username: u.username,
          spokenUserId: u.spokenUserId,
          passwordHash,
          role: u.role,
          active: u.active,
        })
        .onConflictDoNothing();
      console.log(`  ✓ ${u.username} (${u.role})`);
    } catch (err) {
      console.warn(`  ⚠ ${u.username}: ${(err as Error).message}`);
    }
  }

  // ── Protokolle anlegen ───────────────────────────────────────────────────────
  console.log("\n📋 Protokolle anlegen...");
  for (const p of PROTOCOLS) {
    try {
      await db.insert(protocolsTable).values(p).onConflictDoNothing();
      console.log(`  ✓ ${p.code} – ${p.name}`);
    } catch (err) {
      console.warn(`  ⚠ ${p.code}: ${(err as Error).message}`);
    }
  }

  // ── Anruf-Logs anlegen ───────────────────────────────────────────────────────
  console.log("\n📞 Anruf-Logs anlegen...");
  for (const l of LOGS) {
    try {
      await db.insert(logsTable).values({
        timestamp: minsAgo(l.minsAgo),
        callerId: l.caller,
        username: l.user,
        role: l.role,
        recognizedText: l.text,
        protocolCode: l.code,
        confidenceScore: l.conf,
        result: l.result,
        executedCommand: l.cmd,
      });
      console.log(`  ✓ ${l.user} → ${l.code ?? "–"} [${l.result}]`);
    } catch (err) {
      console.warn(`  ⚠ Log-Eintrag: ${(err as Error).message}`);
    }
  }

  console.log("\n✅ Seed abgeschlossen.\n");
  process.exit(0);
}

seed().catch((err) => {
  console.error("❌ Seed fehlgeschlagen:", err);
  process.exit(1);
});
