# VoiceAdmin

A voice-controlled server administration platform. Users call a phone number (via Asterisk + FritzBox), authenticate entirely by voice, and speak protocol codes to trigger server actions like reboots, service restarts, and updates. A web panel provides full management of users, protocols, and call audit logs.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/admin-ui run dev` — run the web admin UI (port assigned by workflow)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string, `SESSION_SECRET`

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5, PostgreSQL + Drizzle ORM, Zod validation
- Frontend: React 18 + Vite + TanStack Query + Wouter + shadcn/ui
- AGI: Python 3 + pyst2 + OpenAI Whisper (local STT)
- Telephony: Asterisk + FritzBox SIP gateway
- API codegen: Orval (from OpenAPI spec)
- Deployment: Docker Compose

## Where things live

- `lib/api-spec/openapi.yaml` — single source of truth for all API contracts
- `lib/db/src/schema/` — Drizzle schema: `users.ts`, `protocols.ts`, `logs.ts`
- `artifacts/api-server/src/routes/` — Express route handlers: users, protocols, logs, stats
- `artifacts/admin-ui/src/` — React frontend
- `asterisk/extensions.conf` — Asterisk dialplan (FritzBox → VoiceAdmin)
- `asterisk/agi-scripts/` — Python AGI: `voice_auth.py`, `voice_command.py`, `whisper_transcribe.py`
- `docker-compose.yml` — production deployment
- `docs/INSTALLATION.md` — full installation guide (Debian 12, YunoHost, Asterisk)
- `docs/ARCHITECTURE.md` — architecture diagrams and database schema

## Architecture decisions

- **Voice-only auth**: No DTMF/keypad — everything via Whisper STT for German + NATO alphabet parsing
- **PostgreSQL over SQLite**: Uses the project's pre-configured managed Postgres for reliability and the Drizzle codegen workflow
- **OpenAPI-first**: All API contracts defined in `openapi.yaml`; hooks and Zod schemas auto-generated via Orval
- **Role hierarchy**: admin ≥ support ≥ user; protocol `roleRequired` checked against caller's role before execution
- **Confidence threshold**: Whisper STT results below 0.6 are rejected and re-recorded; up to 3 retries

## Product

- **Dashboard**: Live stats (users, protocols, call counts, success rate), recent activity feed, protocols-by-role chart
- **User Management**: CRUD for voice-auth users (username, spoken ID, role, active status)
- **Protocol Management**: CRUD for protocol codes (e.g. X37=reboot, A12=docker restart) with role requirements and confirmation flags
- **Call Logs**: Full audit trail with caller ID, transcript, confidence score, and result

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- After any schema change in `lib/db/src/schema/`, run `pnpm --filter @workspace/db run push` then `pnpm run typecheck:libs` before typechecking the api-server
- AGI scripts run as the `asterisk` OS user — commands execute with those permissions; use sudoers rules for root-level commands
- Whisper model loads lazily on first call; first transcription adds ~10s latency — preload at AGI script startup in production
