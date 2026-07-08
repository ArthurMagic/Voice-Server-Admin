#!/usr/bin/env bash
# =============================================================================
# VoiceAdmin Installer – Hilfsfunktionen
# =============================================================================

# ANSI-Farben
RED='\033[0;31m';  GREEN='\033[0;32m'; YELLOW='\033[1;33m'
BLUE='\033[0;34m'; CYAN='\033[0;36m';  BOLD='\033[1m'; RESET='\033[0m'

LOG_FILE="${LOG_FILE:-/var/log/voiceadmin-install.log}"

init_log() {
  local logfile="$1"
  mkdir -p "$(dirname "$logfile")"
  exec > >(tee -a "$logfile") 2>&1
  log_info "Installer gestartet: $(date '+%Y-%m-%d %H:%M:%S')"
}

log_info()  { echo -e "${GREEN}[INFO]${RESET}  $*"; }
log_warn()  { echo -e "${YELLOW}[WARN]${RESET}  $*"; }
log_error() { echo -e "${RED}[ERROR]${RESET} $*" >&2; }
log_step()  { echo -e "${CYAN}  ›${RESET} $*"; }

log_phase() {
  local num="$1"; local title="$2"
  echo ""
  echo -e "${BOLD}${BLUE}━━━ Phase ${num}: ${title} ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
}

log_banner() {
  echo -e "${BOLD}${GREEN}"
  echo "  ╔══════════════════════════════════════════════════╗"
  echo "  ║           ${1}           ║"
  echo "  ║  Sprachgesteuertes Server-Administrationssystem  ║"
  echo "  ╚══════════════════════════════════════════════════╝"
  echo -e "${RESET}"
}

check_root() {
  if [[ $EUID -ne 0 ]]; then
    log_error "Dieses Skript muss als root ausgeführt werden."
    log_error "Aufruf: sudo bash install.sh"
    exit 1
  fi
}

check_debian_12() {
  if [[ ! -f /etc/os-release ]]; then
    log_error "/etc/os-release nicht gefunden – kein Debian-System?"
    exit 1
  fi
  # shellcheck source=/dev/null
  source /etc/os-release
  if [[ "${ID}" != "debian" ]]; then
    log_warn "Kein Debian erkannt (ID=${ID}). Fahre trotzdem fort..."
  elif [[ "${VERSION_ID}" != "12" ]]; then
    log_warn "Debian ${VERSION_ID} erkannt. Empfohlen: Debian 12 (Bookworm)."
  else
    log_info "Debian 12 (Bookworm) erkannt. ✓"
  fi
}

# Hilfsfunktion: Benutzer anlegen falls nicht vorhanden
ensure_user() {
  local username="$1"
  local home_dir="${2:-/var/lib/${username}}"
  if ! id "${username}" &>/dev/null; then
    log_step "Systembenutzer '${username}' anlegen"
    useradd --system --no-create-home --home-dir "${home_dir}" \
            --shell /usr/sbin/nologin "${username}"
    mkdir -p "${home_dir}"
    chown "${username}:${username}" "${home_dir}"
  else
    log_step "Benutzer '${username}' bereits vorhanden ✓"
  fi
}

# Befehl ausführen und bei Fehler abbrechen (mit Kontext)
run_step() {
  local description="$1"; shift
  log_step "${description}..."
  if ! "$@"; then
    log_error "Fehler bei: ${description}"
    log_error "Befehl: $*"
    exit 1
  fi
}

# Datei aus Template erzeugen (VAR=wert Ersetzungen)
render_template() {
  local template="$1"
  local dest="$2"
  shift 2
  local content
  content="$(cat "${template}")"
  while [[ $# -gt 0 ]]; do
    local key="$1"; local value="$2"; shift 2
    content="${content//__${key}__/${value}}"
  done
  echo "${content}" > "${dest}"
}

print_summary() {
  local domain="$1"     port="$2"     db_name="$3"
  local db_user="$4"    db_pass="$5"  admin_key="$6"
  local session_sec="$7" fritzbox="$8" whisper="$9"

  echo ""
  echo -e "${BOLD}${GREEN}"
  echo "  ╔══════════════════════════════════════════════════════════════════╗"
  echo "  ║              ✓ Installation erfolgreich abgeschlossen            ║"
  echo "  ╚══════════════════════════════════════════════════════════════════╝"
  echo -e "${RESET}"
  echo -e "${BOLD}Zugangsdaten:${RESET}"
  echo "  Web-UI:          http://${domain}/"
  echo "  API-Endpunkt:    http://localhost:${port}/api"
  echo "  Admin-API-Key:   ${admin_key}"
  echo ""
  echo -e "${BOLD}Datenbank:${RESET}"
  echo "  Name:     ${db_name}"
  echo "  Benutzer: ${db_user}"
  echo "  Passwort: ${db_pass}"
  echo ""
  echo -e "${BOLD}Wichtige Pfade:${RESET}"
  echo "  Konfiguration:   /etc/voiceadmin/.env"
  echo "  Asterisk-Konfig: /etc/asterisk/"
  echo "  AGI-Skripte:     /var/lib/asterisk/agi-bin/"
  echo "  Audio-Prompts:   /var/lib/asterisk/sounds/voiceadmin/"
  echo "  Logdateien:      /var/log/voiceadmin/"
  echo "  Installer-Log:   ${LOG_FILE}"
  echo ""
  echo -e "${BOLD}Systemd-Services:${RESET}"
  echo "  systemctl status voiceadmin    # API-Server + Web-UI"
  echo "  systemctl status asterisk      # Asterisk PBX"
  echo ""
  echo -e "${BOLD}Nächste Schritte:${RESET}"
  echo "  1. FritzBox SIP-Trunk auf ${fritzbox} konfigurieren"
  echo "     (Registrierungsdaten in /etc/asterisk/pjsip_wizard.conf)"
  echo "  2. Benutzer und Protokolle im Web-UI anlegen: http://${domain}/"
  echo "  3. Asterisk Dialplan testen:"
  echo "     asterisk -rx 'dialplan show voiceadmin-entry'"
  echo "  4. Bei Bedarf Whisper-Modell prüfen:"
  echo "     /opt/voiceadmin-py/bin/python3 /var/lib/asterisk/agi-bin/whisper_transcribe.py test.wav"
  echo ""
  echo -e "  Whisper-Modell: ${BOLD}${whisper}${RESET} (vorgeladen in /opt/voiceadmin-py)"
  echo ""
}
