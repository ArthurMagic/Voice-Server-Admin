#!/usr/bin/env bash
# =============================================================================
# VoiceAdmin Installer – AGI-Skripte und Python-Umgebung
# =============================================================================

PYTHON_VENV="/opt/voiceadmin-py"
AGI_BIN_DIR="/var/lib/asterisk/agi-bin"

install_agi_scripts() {
  local repo_root="$1"
  local ast_user="$2"
  local app_port="$3"
  local whisper_model="$4"
  local skip_download="$5"
  local agi_src="${repo_root}/asterisk/agi-scripts"

  # ── Python-Virtualenv anlegen ─────────────────────────────────────────────
  log_step "Python-Virtualenv anlegen: ${PYTHON_VENV}"
  if [[ ! -d "${PYTHON_VENV}" ]]; then
    python3 -m venv "${PYTHON_VENV}"
  else
    log_step "Virtualenv bereits vorhanden – aktualisiere Pakete"
  fi

  log_step "Pip aktualisieren"
  "${PYTHON_VENV}/bin/pip" install --upgrade pip --quiet

  log_step "Python-Abhängigkeiten installieren: pyst2, requests"
  "${PYTHON_VENV}/bin/pip" install pyst2 requests --quiet

  # Whisper installieren (ohne GPU, CPU-Modus)
  log_step "OpenAI Whisper installieren (CPU-Modus)"
  "${PYTHON_VENV}/bin/pip" install openai-whisper --quiet

  # ── Whisper-Modell vorherunterladen ───────────────────────────────────────
  if [[ "${skip_download}" != "true" ]]; then
    log_step "Whisper-Modell '${whisper_model}' vorherunterladen (einmalig, ca. 1.5 GB für medium)..."
    "${PYTHON_VENV}/bin/python3" -c "
import whisper, sys
model_name = '${whisper_model}'
print(f'Lade Whisper-Modell {model_name!r}...')
try:
    model = whisper.load_model(model_name)
    print(f'Modell erfolgreich geladen: {model_name}')
except Exception as e:
    print(f'Warnung: Modell konnte nicht vorgeladen werden: {e}', file=sys.stderr)
    sys.exit(0)  # kein fataler Fehler
" 2>&1 || log_warn "Whisper-Modell-Vordownload fehlgeschlagen – wird beim ersten Aufruf geladen"
    log_info "Whisper-Modell '${whisper_model}' vorgeladen ✓"
  else
    log_step "Whisper-Modell-Download übersprungen (--skip-whisper-download)"
  fi

  # ── AGI-Skripte kopieren ──────────────────────────────────────────────────
  log_step "AGI-Skripte nach ${AGI_BIN_DIR} kopieren"

  if [[ ! -d "${agi_src}" ]]; then
    log_warn "AGI-Quelldateien nicht gefunden: ${agi_src}"
    log_warn "Bitte AGI-Skripte manuell nach ${AGI_BIN_DIR} kopieren"
    return 0
  fi

  cp "${agi_src}/voice_auth.py"       "${AGI_BIN_DIR}/voice_auth.py"
  cp "${agi_src}/voice_command.py"    "${AGI_BIN_DIR}/voice_command.py"
  cp "${agi_src}/whisper_transcribe.py" "${AGI_BIN_DIR}/whisper_transcribe.py"

  # ── Shebang auf Virtualenv-Python setzen ────────────────────────────────
  log_step "Shebang-Zeilen auf Virtualenv-Python aktualisieren"
  for script in voice_auth.py voice_command.py whisper_transcribe.py; do
    local path="${AGI_BIN_DIR}/${script}"
    # Erste Zeile ersetzen
    sed -i "1s|.*|#!${PYTHON_VENV}/bin/python3|" "${path}"
    chmod +x "${path}"
  done

  # ── Umgebungsvariablen-Wrapper schreiben ─────────────────────────────────
  log_step "AGI-Wrapper mit Umgebungsvariablen schreiben"
  cat > "${AGI_BIN_DIR}/voiceadmin_env.sh" << EOF
#!/usr/bin/env bash
# Umgebungsvariablen für VoiceAdmin AGI-Skripte
# Automatisch inkludiert durch voice_auth.py / voice_command.py
export VOICEADMIN_API_URL="http://localhost:${app_port}/api"
export VOICEADMIN_RECORDING_DIR="/tmp/voiceadmin"
export VOICEADMIN_MAX_AUTH_RETRIES="3"
export VOICEADMIN_MAX_COMMAND_RETRIES="3"
export VOICEADMIN_CONFIDENCE_THRESHOLD="0.6"
export VOICEADMIN_WHISPER_MODEL="${whisper_model}"
export VOICEADMIN_WHISPER_LANGUAGE="de"
export VOICEADMIN_WHISPER_DEVICE="cpu"
export PYTHONPATH="${AGI_BIN_DIR}"
EOF
  chmod 644 "${AGI_BIN_DIR}/voiceadmin_env.sh"

  # Umgebungsvariablen-Block in Python-AGI-Skripte einbauen (idempotent)
  local ENV_MARKER="# VOICEADMIN_ENV_LOADER"
  for script in voice_auth.py voice_command.py; do
    local path="${AGI_BIN_DIR}/${script}"
    # Bereits eingefügt? Dann überspringen.
    if grep -q "${ENV_MARKER}" "${path}" 2>/dev/null; then
      log_step "Env-Block bereits in ${script} vorhanden – überspringe"
      continue
    fi
    local tmpfile
    tmpfile="$(mktemp)"
    {
      head -1 "${path}"          # Shebang
      cat << PYENV
${ENV_MARKER}
import os as _os
_env_file = "/etc/voiceadmin/.env"
if _os.path.exists(_env_file):
    with open(_env_file) as _f:
        for _line in _f:
            _line = _line.strip()
            if _line and not _line.startswith("#") and "=" in _line:
                _k, _, _v = _line.partition("=")
                _os.environ.setdefault(_k.strip(), _v.strip().strip('"').strip("'"))
PYENV
      tail -n +2 "${path}"       # Rest des Skripts
    } > "${tmpfile}"
    mv "${tmpfile}" "${path}"
    chmod +x "${path}"
  done

  # ── Berechtigungen setzen ─────────────────────────────────────────────────
  chown -R "${ast_user}:${ast_user}" "${AGI_BIN_DIR}"
  chmod 755 "${AGI_BIN_DIR}"
  chmod +x  "${AGI_BIN_DIR}"/*.py

  # Asterisk-Benutzer darf /tmp/voiceadmin beschreiben
  chown "${ast_user}:${ast_user}" /tmp/voiceadmin
  chmod 770 /tmp/voiceadmin

  # Logverzeichnis
  chown "${ast_user}:${ast_user}" /var/log/voiceadmin

  log_info "AGI-Skripte installiert: ${AGI_BIN_DIR} ✓"
}
