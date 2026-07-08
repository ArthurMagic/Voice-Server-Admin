#!/usr/bin/env bash
# =============================================================================
# VoiceAdmin – Vollständiger Installer für Debian 12 + YunoHost
# =============================================================================
# Dieses Skript installiert und konfiguriert:
#   - Alle System-Abhängigkeiten
#   - Asterisk 22 LTS (kompiliert aus dem offiziellen Source-Tarball)
#   - PostgreSQL-Datenbank mit Schema und Seed-Daten
#   - Python 3-Virtualenv mit pyst2, openai-whisper, requests
#   - Whisper STT-Modell (Vordownload)
#   - VoiceAdmin API-Server und Web-UI (Node.js)
#   - Asterisk PJSIP-Konfiguration (FritzBox-Trunk)
#   - Systemd-Services für alle Komponenten
#   - Espeak-ng Audio-Prompts
#   - YunoHost Nginx-Reverse-Proxy
#
# Aufruf:
#   sudo bash install.sh [--domain example.tld] [--fritzbox 192.168.1.1]
#                        [--db-password geheim] [--admin-key apikey]
#                        [--whisper-model medium] [--skip-whisper-download]
#
# Anforderungen:
#   - Debian 12 (Bookworm), frische Installation empfohlen
#   - Root-Rechte (sudo oder direkter Root-Login)
#   - Internetverbindung für Source-Download und apt
#   - YunoHost bereits installiert (optional; ohne YunoHost läuft reines Nginx)
# =============================================================================
set -euo pipefail
IFS=$'\n\t'

# ── Verzeichnisreferenzen ─────────────────────────────────────────────────────
INSTALLER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${INSTALLER_DIR}/.." && pwd)"
LIB_DIR="${INSTALLER_DIR}/lib"
CFG_DIR="${INSTALLER_DIR}/config"

# ── Bibliotheken einlesen ─────────────────────────────────────────────────────
# shellcheck source=lib/utils.sh
source "${LIB_DIR}/utils.sh"
# shellcheck source=lib/system.sh
source "${LIB_DIR}/system.sh"
# shellcheck source=lib/asterisk.sh
source "${LIB_DIR}/asterisk.sh"
# shellcheck source=lib/database.sh
source "${LIB_DIR}/database.sh"
# shellcheck source=lib/agi.sh
source "${LIB_DIR}/agi.sh"
# shellcheck source=lib/audio.sh
source "${LIB_DIR}/audio.sh"
# shellcheck source=lib/voiceadmin.sh
source "${LIB_DIR}/voiceadmin.sh"
# shellcheck source=lib/yunohost.sh
source "${LIB_DIR}/yunohost.sh"

# ── Standard-Konfiguration ────────────────────────────────────────────────────
DOMAIN="${DOMAIN:-localhost}"
FRITZBOX_HOST="${FRITZBOX_HOST:-192.168.1.1}"
FRITZBOX_USER="${FRITZBOX_USER:-asterisk}"
FRITZBOX_PASSWORD="${FRITZBOX_PASSWORD:-}"
DB_NAME="${DB_NAME:-voiceadmin}"
DB_USER="${DB_USER:-voiceadmin}"
DB_PASSWORD="${DB_PASSWORD:-$(openssl rand -hex 16)}"
SESSION_SECRET="${SESSION_SECRET:-$(openssl rand -hex 32)}"
ADMIN_API_KEY="${ADMIN_API_KEY:-$(openssl rand -hex 24)}"
APP_PORT="${APP_PORT:-3001}"
WHISPER_MODEL="${WHISPER_MODEL:-medium}"
SKIP_WHISPER_DOWNLOAD="${SKIP_WHISPER_DOWNLOAD:-false}"
ASTERISK_VERSION="${ASTERISK_VERSION:-22-current}"
INSTALL_DIR="${INSTALL_DIR:-/opt/voiceadmin}"
ASTERISK_USER="${ASTERISK_USER:-asterisk}"
VOICEADMIN_USER="${VOICEADMIN_USER:-voiceadmin}"
LOG_FILE="${LOG_FILE:-/var/log/voiceadmin-install.log}"

# ── CLI-Argumente parsen ──────────────────────────────────────────────────────
while [[ $# -gt 0 ]]; do
  case "$1" in
    --domain)           DOMAIN="$2";                  shift 2 ;;
    --fritzbox)         FRITZBOX_HOST="$2";           shift 2 ;;
    --fritzbox-user)    FRITZBOX_USER="$2";           shift 2 ;;
    --fritzbox-pass)    FRITZBOX_PASSWORD="$2";       shift 2 ;;
    --db-password)      DB_PASSWORD="$2";             shift 2 ;;
    --admin-key)        ADMIN_API_KEY="$2";           shift 2 ;;
    --whisper-model)    WHISPER_MODEL="$2";           shift 2 ;;
    --skip-whisper-download) SKIP_WHISPER_DOWNLOAD=true; shift ;;
    --install-dir)      INSTALL_DIR="$2";             shift 2 ;;
    --app-port)         APP_PORT="$2";                shift 2 ;;
    -h|--help)
      grep '^#' "$0" | head -30 | sed 's/^# \?//'
      exit 0
      ;;
    *) log_warn "Unbekanntes Argument: $1"; shift ;;
  esac
done

# ── Prüfungen vor dem Start ───────────────────────────────────────────────────
check_root
check_debian_12
init_log "${LOG_FILE}"

# ── Installations-Banner ──────────────────────────────────────────────────────
log_banner "VoiceAdmin Installer v1.0"
log_info "Ziel-Domain:     ${DOMAIN}"
log_info "FritzBox:        ${FRITZBOX_HOST}"
log_info "Installationsverzeichnis: ${INSTALL_DIR}"
log_info "Asterisk-Version: ${ASTERISK_VERSION}"
log_info "Whisper-Modell:  ${WHISPER_MODEL}"
log_info "Logdatei:        ${LOG_FILE}"
echo ""

# ══════════════════════════════════════════════════════════════════════════════
# PHASE 1 – System-Abhängigkeiten
# ══════════════════════════════════════════════════════════════════════════════
log_phase "1" "System-Abhängigkeiten installieren"
install_base_packages
install_nodejs
install_python_deps
install_asterisk_build_deps

# ══════════════════════════════════════════════════════════════════════════════
# PHASE 2 – PostgreSQL einrichten
# ══════════════════════════════════════════════════════════════════════════════
log_phase "2" "PostgreSQL einrichten"
setup_postgresql "${DB_NAME}" "${DB_USER}" "${DB_PASSWORD}"

# ══════════════════════════════════════════════════════════════════════════════
# PHASE 3 – Asterisk 22 LTS kompilieren
# ══════════════════════════════════════════════════════════════════════════════
log_phase "3" "Asterisk ${ASTERISK_VERSION} aus Source kompilieren"
build_asterisk "${ASTERISK_VERSION}" "${ASTERISK_USER}"

# ══════════════════════════════════════════════════════════════════════════════
# PHASE 4 – Asterisk konfigurieren (PJSIP + Dialplan)
# ══════════════════════════════════════════════════════════════════════════════
log_phase "4" "Asterisk konfigurieren"
configure_asterisk \
  "${FRITZBOX_HOST}" "${FRITZBOX_USER}" "${FRITZBOX_PASSWORD}" \
  "${APP_PORT}" "${ASTERISK_USER}"

# ══════════════════════════════════════════════════════════════════════════════
# PHASE 5 – VoiceAdmin Webanwendung installieren
# ══════════════════════════════════════════════════════════════════════════════
log_phase "5" "VoiceAdmin Webanwendung installieren"
install_voiceadmin \
  "${REPO_ROOT}" "${INSTALL_DIR}" "${VOICEADMIN_USER}" \
  "${DB_NAME}" "${DB_USER}" "${DB_PASSWORD}" \
  "${SESSION_SECRET}" "${ADMIN_API_KEY}" "${APP_PORT}" "${DOMAIN}"

# ══════════════════════════════════════════════════════════════════════════════
# PHASE 6 – AGI-Skripte installieren
# ══════════════════════════════════════════════════════════════════════════════
log_phase "6" "AGI-Skripte und Python-Umgebung einrichten"
install_agi_scripts \
  "${REPO_ROOT}" "${ASTERISK_USER}" "${APP_PORT}" \
  "${WHISPER_MODEL}" "${SKIP_WHISPER_DOWNLOAD}"

# ══════════════════════════════════════════════════════════════════════════════
# PHASE 7 – Audio-Prompts generieren
# ══════════════════════════════════════════════════════════════════════════════
log_phase "7" "Deutsche Audio-Prompts generieren"
generate_audio_prompts "${ASTERISK_USER}"

# ══════════════════════════════════════════════════════════════════════════════
# PHASE 8 – Systemd-Services einrichten
# ══════════════════════════════════════════════════════════════════════════════
log_phase "8" "Systemd-Services anlegen und aktivieren"
setup_systemd_services \
  "${INSTALL_DIR}" "${VOICEADMIN_USER}" "${APP_PORT}"

# ══════════════════════════════════════════════════════════════════════════════
# PHASE 9 – Nginx / YunoHost konfigurieren
# ══════════════════════════════════════════════════════════════════════════════
log_phase "9" "Nginx / YunoHost konfigurieren"
setup_reverse_proxy "${DOMAIN}" "${APP_PORT}"

# ══════════════════════════════════════════════════════════════════════════════
# PHASE 10 – Datenbank befüllen und Services starten
# ══════════════════════════════════════════════════════════════════════════════
log_phase "10" "Datenbank befüllen und Services starten"
seed_database "${INSTALL_DIR}"
start_services

# ══════════════════════════════════════════════════════════════════════════════
# ABSCHLUSS
# ══════════════════════════════════════════════════════════════════════════════
print_summary \
  "${DOMAIN}" "${APP_PORT}" "${DB_NAME}" "${DB_USER}" "${DB_PASSWORD}" \
  "${ADMIN_API_KEY}" "${SESSION_SECRET}" "${FRITZBOX_HOST}" "${WHISPER_MODEL}"
