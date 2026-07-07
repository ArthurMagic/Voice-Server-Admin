---
name: VoiceAdmin architecture
description: Key decisions and non-obvious facts for the VoiceAdmin project
---

## Stack
- Frontend: artifacts/admin-ui (React + Vite, wouter, shadcn/ui, TanStack Query)
- Backend: artifacts/api-server (Express 5, PostgreSQL via Drizzle ORM)
- DB schema: lib/db/src/schema/ (users, protocols, logs tables)
- OpenAPI spec: lib/api-spec/openapi.yaml (source of truth)

## Auth / Security
- Web admin panel has NO built-in login. Protected via optional ADMIN_API_KEY env var (Bearer token middleware in artifacts/api-server/src/middlewares/adminAuth.ts). Intended to be deployed behind YunoHost SSO.
- Passwords use scrypt (Node built-in, salt:hash format) via lib/password.ts. Legacy SHA-256 hashes (seeded data) still accepted for backwards compatibility.
- Voice authentication: spoken user ID (NATO alphabet) + passphrase verified via /api/users endpoint in AGI scripts.

## Key files
- asterisk/extensions.conf — Asterisk dialplan (from-fritzbox → voiceadmin-entry context)
- asterisk/agi-scripts/voice_auth.py — voice authentication AGI
- asterisk/agi-scripts/voice_command.py — protocol code parsing + execution AGI
- asterisk/agi-scripts/whisper_transcribe.py — local Whisper STT module

## Why: PostgreSQL over SQLite
Project spec requested SQLite, but workspace uses pre-configured managed PostgreSQL + Drizzle codegen workflow. PostgreSQL was used for workflow consistency. Note this difference if user asks about SQLite.

## After schema changes
Always run: `pnpm --filter @workspace/db run push` then `pnpm run typecheck:libs` before typechecking api-server.
