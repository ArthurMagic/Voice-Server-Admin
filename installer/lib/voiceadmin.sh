#!/usr/bin/env bash
# =============================================================================
# VoiceAdmin Installer – Webanwendung installieren
# =============================================================================

install_voiceadmin() {
  local repo_root="$1"
  local install_dir="$2"
  local app_user="$3"
  local db_name="$4"
  local db_user="$5"
  local db_pass="$6"
  local session_secret="$7"
  local admin_api_key="$8"
  local app_port="$9"
  local domain="${10}"

  # Systembenutzer anlegen
  ensure_user "${app_user}" "${install_dir}"

  # Installationsverzeichnis vorbereiten
  log_step "Installationsverzeichnis vorbereiten: ${install_dir}"
  if [[ "${repo_root}" != "${install_dir}" ]]; then
    rsync -a --exclude='.git' --exclude='node_modules' --exclude='*/dist' \
          "${repo_root}/" "${install_dir}/" 2>/dev/null || \
    cp -r "${repo_root}/." "${install_dir}/"
  fi

  chown -R "${app_user}:${app_user}" "${install_dir}"

  # .env schreiben
  log_step "Umgebungsdatei schreiben"
  mkdir -p /etc/voiceadmin
  cat > /etc/voiceadmin/.env << EOF
# VoiceAdmin Konfiguration
# Generiert durch VoiceAdmin Installer am $(date '+%Y-%m-%d %H:%M:%S')
# Datei: /etc/voiceadmin/.env

NODE_ENV=production
PORT=${app_port}

# Datenbank
DATABASE_URL=postgresql://${db_user}:${db_pass}@localhost:5432/${db_name}

# Sicherheit
SESSION_SECRET=${session_secret}

# Admin API-Key (Authorization: Bearer <key>)
# Leer lassen wenn YunoHost-SSO als Schutz verwendet wird
ADMIN_API_KEY=${admin_api_key}

# Asterisk AGI
VOICEADMIN_API_URL=http://localhost:${app_port}/api
VOICEADMIN_RECORDING_DIR=/tmp/voiceadmin
VOICEADMIN_MAX_AUTH_RETRIES=3
VOICEADMIN_MAX_COMMAND_RETRIES=3
VOICEADMIN_CONFIDENCE_THRESHOLD=0.6

# Whisper STT
VOICEADMIN_WHISPER_MODEL=${WHISPER_MODEL:-medium}
VOICEADMIN_WHISPER_LANGUAGE=de
VOICEADMIN_WHISPER_DEVICE=cpu
EOF
  chmod 640 /etc/voiceadmin/.env
  chown "root:${app_user}" /etc/voiceadmin/.env

  # Symlink ins Installationsverzeichnis
  ln -sf /etc/voiceadmin/.env "${install_dir}/.env"

  # pnpm install
  log_step "Node.js-Abhängigkeiten installieren (pnpm install)"
  cd "${install_dir}"
  sudo -u "${app_user}" bash -c "cd '${install_dir}' && pnpm install --frozen-lockfile 2>&1" | tail -5

  # Code generieren
  log_step "API-Client-Code generieren (codegen)"
  sudo -u "${app_user}" bash -c "cd '${install_dir}' && pnpm --filter @workspace/api-spec run codegen 2>&1" | tail -3 || \
    log_warn "Codegen fehlgeschlagen – API-Client möglicherweise nicht aktuell"

  # API-Server bauen
  log_step "API-Server kompilieren"
  sudo -u "${app_user}" bash -c "cd '${install_dir}' && pnpm --filter @workspace/api-server run build 2>&1" | tail -3

  # Frontend bauen
  log_step "Frontend (React + Vite) für Produktion bauen"
  sudo -u "${app_user}" bash -c \
    "cd '${install_dir}' && \
     BASE_PATH=/ PORT=${app_port} \
     pnpm --filter @workspace/admin-ui run build 2>&1" | tail -3

  log_info "VoiceAdmin Webanwendung installiert: ${install_dir} ✓"
}

setup_systemd_services() {
  local install_dir="$1"
  local app_user="$2"
  local app_port="$3"

  # ── voiceadmin.service ───────────────────────────────────────────────────
  log_step "Systemd-Service 'voiceadmin' anlegen"
  cat > /etc/systemd/system/voiceadmin.service << EOF
[Unit]
Description=VoiceAdmin – Sprachgesteuertes Server-Administrationssystem
Documentation=https://github.com/yourorg/voiceadmin
After=network.target postgresql.service
Wants=postgresql.service

[Service]
Type=simple
User=${app_user}
Group=${app_user}
WorkingDirectory=${install_dir}/artifacts/api-server
ExecStart=/usr/bin/node --enable-source-maps ${install_dir}/artifacts/api-server/dist/index.mjs
EnvironmentFile=/etc/voiceadmin/.env
Environment=NODE_ENV=production
Environment=PORT=${app_port}

Restart=on-failure
RestartSec=5
StartLimitIntervalSec=60
StartLimitBurst=3

# Logging
StandardOutput=journal
StandardError=journal
SyslogIdentifier=voiceadmin

# Sicherheitshärtung
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ReadWritePaths=/var/log/voiceadmin /tmp/voiceadmin
ProtectHome=yes

[Install]
WantedBy=multi-user.target
EOF

  # ── asterisk.service (über make config bereits vorhanden – überschreiben) ──
  log_step "Systemd-Service 'asterisk' aktualisieren"
  cat > /etc/systemd/system/asterisk.service << EOF
[Unit]
Description=Asterisk 22 LTS – VoiceAdmin PBX
Documentation=https://wiki.asterisk.org
After=network.target voiceadmin.service
Wants=voiceadmin.service

[Service]
Type=forking
User=root
Group=root
ExecStartPre=/bin/mkdir -p /run/asterisk
ExecStartPre=/bin/chown ${ASTERISK_USER:-asterisk}:${ASTERISK_USER:-asterisk} /run/asterisk
ExecStart=/usr/sbin/asterisk -f -U ${ASTERISK_USER:-asterisk} -G ${ASTERISK_USER:-asterisk}
ExecReload=/usr/sbin/asterisk -rx "core reload"
ExecStop=/usr/sbin/asterisk -rx "core stop gracefully"
PIDFile=/run/asterisk/asterisk.pid

Restart=on-failure
RestartSec=10
TimeoutStartSec=60
TimeoutStopSec=30

# Logging
StandardOutput=journal
StandardError=journal
SyslogIdentifier=asterisk

[Install]
WantedBy=multi-user.target
EOF

  systemctl daemon-reload
  log_info "Systemd-Services registriert ✓"
}

start_services() {
  log_step "VoiceAdmin-Service aktivieren und starten"
  systemctl enable voiceadmin
  systemctl restart voiceadmin
  sleep 3

  # Health-Check
  local retries=10
  while (( retries-- > 0 )); do
    if curl -sf "http://localhost:${APP_PORT:-3001}/api/healthz" &>/dev/null; then
      log_info "VoiceAdmin API antwortet ✓"
      break
    fi
    sleep 2
  done
  if ! curl -sf "http://localhost:${APP_PORT:-3001}/api/healthz" &>/dev/null; then
    log_warn "VoiceAdmin API antwortet nicht – Status prüfen: journalctl -u voiceadmin -n 20"
  fi

  log_step "Asterisk-Service aktivieren und starten"
  systemctl enable asterisk
  systemctl restart asterisk
  sleep 3

  if systemctl is-active --quiet asterisk; then
    log_info "Asterisk läuft ✓"
  else
    log_warn "Asterisk nicht aktiv – Status prüfen: journalctl -u asterisk -n 20"
  fi
}
