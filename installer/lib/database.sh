#!/usr/bin/env bash
# =============================================================================
# VoiceAdmin Installer – PostgreSQL einrichten
# =============================================================================

setup_postgresql() {
  local db_name="$1"
  local db_user="$2"
  local db_pass="$3"

  log_step "PostgreSQL starten und aktivieren"
  systemctl enable postgresql 2>/dev/null
  systemctl start postgresql

  # Warten bis PostgreSQL bereit ist
  local retries=15
  while ! pg_isready -q 2>/dev/null && (( retries-- > 0 )); do
    sleep 1
  done
  if ! pg_isready -q 2>/dev/null; then
    log_error "PostgreSQL startet nicht innerhalb 15 Sekunden"
    exit 1
  fi

  log_step "Datenbank-Benutzer '${db_user}' anlegen"
  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='${db_user}'" | grep -q 1 2>/dev/null; then
    sudo -u postgres psql -c "CREATE USER ${db_user} WITH PASSWORD '${db_pass}';" 2>/dev/null
  else
    sudo -u postgres psql -c "ALTER USER ${db_user} WITH PASSWORD '${db_pass}';" 2>/dev/null
    log_step "Datenbank-Benutzer '${db_user}' bereits vorhanden – Passwort aktualisiert"
  fi

  log_step "Datenbank '${db_name}' anlegen"
  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${db_name}'" | grep -q 1 2>/dev/null; then
    sudo -u postgres psql -c "CREATE DATABASE ${db_name} OWNER ${db_user};" 2>/dev/null
  else
    log_step "Datenbank '${db_name}' bereits vorhanden ✓"
  fi

  log_step "Datenbankschema anlegen"
  sudo -u postgres psql -d "${db_name}" << 'SQLEOF' 2>/dev/null

CREATE TABLE IF NOT EXISTS users (
  id              SERIAL PRIMARY KEY,
  username        TEXT NOT NULL UNIQUE,
  spoken_user_id  TEXT NOT NULL UNIQUE,
  password_hash   TEXT NOT NULL,
  role            TEXT NOT NULL DEFAULT 'user'
                  CHECK (role IN ('admin','support','user')),
  active          BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS protocols (
  id                    SERIAL PRIMARY KEY,
  code                  TEXT NOT NULL UNIQUE,
  name                  TEXT NOT NULL,
  description           TEXT NOT NULL DEFAULT '',
  command               TEXT NOT NULL,
  role_required         TEXT NOT NULL DEFAULT 'admin'
                        CHECK (role_required IN ('admin','support','user')),
  confirmation_required BOOLEAN NOT NULL DEFAULT true,
  enabled               BOOLEAN NOT NULL DEFAULT true,
  created_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS logs (
  id               SERIAL PRIMARY KEY,
  timestamp        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  caller_id        TEXT,
  username         TEXT,
  role             TEXT,
  recognized_text  TEXT,
  protocol_code    TEXT,
  confidence_score REAL,
  result           TEXT NOT NULL
                   CHECK (result IN ('success','failed','denied','timeout','cancelled')),
  executed_command TEXT
);

CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON logs(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_logs_username  ON logs(username);
CREATE INDEX IF NOT EXISTS idx_logs_result    ON logs(result);

SQLEOF

  # Berechtigungen setzen
  sudo -u postgres psql -d "${db_name}" -c "GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO ${db_user};" 2>/dev/null
  sudo -u postgres psql -d "${db_name}" -c "GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO ${db_user};" 2>/dev/null
  sudo -u postgres psql -d "${db_name}" -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO ${db_user};" 2>/dev/null

  log_info "PostgreSQL eingerichtet: ${db_name}@localhost ✓"
}

seed_database() {
  local install_dir="$1"
  local env_file="/etc/voiceadmin/.env"

  if [[ ! -f "${env_file}" ]]; then
    log_warn "Umgebungsdatei ${env_file} nicht gefunden – überspringe Seed"
    return 0
  fi

  log_step "Datenbank mit initialen Daten befüllen"
  cd "${install_dir}"

  # Prüfen ob bereits Daten vorhanden
  local count
  count="$(sudo -u postgres psql -d "${DB_NAME:-voiceadmin}" -tAc "SELECT COUNT(*) FROM protocols;" 2>/dev/null || echo 0)"
  if (( count > 0 )); then
    log_step "Datenbank bereits befüllt (${count} Protokolle) – überspringe Seed ✓"
    return 0
  fi

  # Schema pushen und Seed ausführen
  if [[ -f "${install_dir}/package.json" ]]; then
    set -a; source "${env_file}"; set +a

    log_step "Datenbankschema synchronisieren (drizzle push)"
    ( cd "${install_dir}" && pnpm --filter @workspace/db run push 2>&1 ) | tail -5 \
      || log_warn "Schema-Push mit Warnungen – Tabellen möglicherweise bereits vorhanden"

    log_step "Initialdaten einspielen (seed)"
    ( cd "${install_dir}" && pnpm --filter @workspace/scripts run seed 2>&1 ) \
      || log_warn "Seed fehlgeschlagen – Zugangsdaten bitte manuell im Web-UI anlegen"
  fi

  log_info "Datenbank befüllt ✓"
}
