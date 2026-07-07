# VoiceAdmin — Architecture Overview

## System Architecture

```
┌─────────────────────────────────────────────────────────┐
│                      CALLER                              │
│               (phone / ISDN / VoIP)                     │
└─────────────────────────┬───────────────────────────────┘
                          │ PSTN / SIP
                          ▼
┌─────────────────────────────────────────────────────────┐
│                    FRITZBOX                              │
│              SIP Gateway / NAT Router                   │
│         Routes SIP trunk to local Asterisk              │
└─────────────────────────┬───────────────────────────────┘
                          │ SIP (local network)
                          ▼
┌─────────────────────────────────────────────────────────┐
│                   ASTERISK PBX                           │
│                                                         │
│  [from-fritzbox]  →  [voiceadmin-entry]                 │
│         │                    │                          │
│         │              Answer() + AGI                   │
│         │                    │                          │
│         └──────────┬─────────┘                          │
│                    │                                     │
│        ┌───────────▼─────────────┐                      │
│        │    voice_auth.py (AGI)  │                      │
│        │  - Record user ID       │                      │
│        │  - Record passphrase    │                      │
│        │  - Whisper STT          │                      │
│        │  - Verify via API       │                      │
│        └───────────┬─────────────┘                      │
│                    │ AUTH_RESULT=success                 │
│        ┌───────────▼─────────────┐                      │
│        │  voice_command.py (AGI) │                      │
│        │  - Record command       │                      │
│        │  - Whisper STT          │                      │
│        │  - Parse NATO code      │                      │
│        │  - Lookup protocol      │                      │
│        │  - Confirm (if needed)  │                      │
│        │  - Execute command      │                      │
│        │  - Log to API           │                      │
│        └───────────┬─────────────┘                      │
│                    │                                     │
└────────────────────┼────────────────────────────────────┘
                     │ HTTP REST (localhost)
                     ▼
┌─────────────────────────────────────────────────────────┐
│               VOICEADMIN API SERVER                      │
│                  (Node.js / Express)                    │
│                                                         │
│  GET/POST /api/users       — User management            │
│  GET/POST /api/protocols   — Protocol management        │
│  GET/POST /api/logs        — Call audit log             │
│  GET      /api/stats       — Dashboard statistics       │
│                                                         │
└─────────────────────────┬───────────────────────────────┘
                          │ Drizzle ORM
                          ▼
┌─────────────────────────────────────────────────────────┐
│                   POSTGRESQL                             │
│                                                         │
│  users     — Voice auth users + roles                   │
│  protocols — Protocol codes + commands                  │
│  logs      — Full call audit trail                      │
└─────────────────────────────────────────────────────────┘
                          ▲
                          │ React Query (HTTP)
┌─────────────────────────┴───────────────────────────────┐
│               VOICEADMIN WEB PANEL                       │
│                  (React + Vite)                         │
│                                                         │
│  /          — OPS Console Dashboard                     │
│  /users     — User Management                           │
│  /protocols — Protocol Management                       │
│  /logs      — Call Log Viewer                           │
└─────────────────────────────────────────────────────────┘
```

## Component Descriptions

### Asterisk Dialplan (`asterisk/extensions.conf`)

Three contexts:
- `from-fritzbox` — Catches all inbound calls from FritzBox and forwards to VoiceAdmin entry
- `voiceadmin-entry` — Answers call, runs voice authentication AGI
- `voiceadmin-command` — After auth: runs voice command AGI
- `voiceadmin-goodbye` — Plays farewell and hangs up

### Voice Authentication (`asterisk/agi-scripts/voice_auth.py`)

1. Plays greeting prompt
2. Records and transcribes user ID (spoken, using NATO alphabet)
3. Records and transcribes passphrase
4. Verifies credentials via VoiceAdmin API
5. Up to 3 attempts before hanging up

### Voice Command Engine (`asterisk/agi-scripts/voice_command.py`)

1. Prompts for protocol code (e.g. "X-Ray three seven")
2. Transcribes with Whisper
3. Parses NATO letter + digit(s) → protocol code (e.g. `X37`)
4. Looks up protocol in database via API
5. Checks role-based access
6. If `confirmationRequired`: prompts "Ja/Nein"
7. Executes shell command via `subprocess.run()`
8. Logs full audit entry to API

### Whisper STT (`asterisk/agi-scripts/whisper_transcribe.py`)

- Uses OpenAI Whisper running **locally** (no cloud)
- Lazy-loads model on first call (cached per process)
- Returns `(text, confidence)` — confidence derived from Whisper's avg log-probability
- Configurable model size: `tiny` → `large`

### API Server (`artifacts/api-server/`)

Express 5 + TypeScript + Drizzle ORM.  
All endpoints validated with Zod schemas auto-generated from `lib/api-spec/openapi.yaml`.

### Web Panel (`artifacts/admin-ui/`)

React 18 + Vite + TanStack Query + Wouter.  
All API calls use Orval-generated React Query hooks from `@workspace/api-client-react`.

## Database Schema

```sql
CREATE TABLE users (
    id              SERIAL PRIMARY KEY,
    username        TEXT NOT NULL UNIQUE,
    spoken_user_id  TEXT NOT NULL UNIQUE,  -- e.g. "alpha-one"
    password_hash   TEXT NOT NULL,
    role            TEXT NOT NULL DEFAULT 'user',  -- admin|support|user
    active          BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE protocols (
    id                    SERIAL PRIMARY KEY,
    code                  TEXT NOT NULL UNIQUE,  -- e.g. "X37"
    name                  TEXT NOT NULL,
    description           TEXT NOT NULL DEFAULT '',
    command               TEXT NOT NULL,          -- shell command to execute
    role_required         TEXT NOT NULL DEFAULT 'admin',
    confirmation_required BOOLEAN NOT NULL DEFAULT true,
    enabled               BOOLEAN NOT NULL DEFAULT true,
    created_at            TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE logs (
    id               SERIAL PRIMARY KEY,
    timestamp        TIMESTAMP NOT NULL DEFAULT NOW(),
    caller_id        TEXT,                 -- phone number
    username         TEXT,                 -- authenticated user
    role             TEXT,
    recognized_text  TEXT,                 -- raw Whisper output
    protocol_code    TEXT,                 -- parsed code (e.g. "X37")
    confidence_score REAL,                 -- 0.0–1.0
    result           TEXT NOT NULL,        -- success|failed|denied|timeout|cancelled
    executed_command TEXT
);
```

## Role Hierarchy

```
admin   ≥ support ≥ user

admin:   all protocols
support: support + user protocols
user:    user-only protocols (read-only status queries)
```

## Security Model

- **Authentication**: Voice-only, no DTMF/keypad
- **Passphrase**: Stored as SHA-256 hash (upgrade to bcrypt in production)
- **Confidence threshold**: Default 0.6 — requests below threshold are retried
- **Max retries**: 3 attempts for auth, 3 for commands
- **Confirmation**: Configurable per protocol — critical commands require "Ja" confirmation
- **Audit log**: Every call (successful or not) is logged with caller ID, user, transcript, and executed command
- **Role-based access**: Shell commands only execute if user's role ≥ protocol's required role
