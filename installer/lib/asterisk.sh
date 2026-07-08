#!/usr/bin/env bash
# =============================================================================
# VoiceAdmin Installer – Asterisk 22 LTS aus Source kompilieren
# =============================================================================

ASTERISK_SRC_BASE="${ASTERISK_SRC_BASE:-/usr/src}"
ASTERISK_SOUNDS_DE_URL="https://downloads.asterisk.org/pub/telephony/sounds/asterisk-core-sounds-de-wav-current.tar.gz"
ASTERISK_SOUNDS_EN_URL="https://downloads.asterisk.org/pub/telephony/sounds/asterisk-core-sounds-en-wav-current.tar.gz"

build_asterisk() {
  local version="$1"   # z.B. "22-current" oder "22.2.0"
  local ast_user="$2"

  # Systembenutzer anlegen
  ensure_user "${ast_user}" "/var/lib/asterisk"

  # Prüfen ob Asterisk bereits installiert
  if command -v asterisk &>/dev/null; then
    local installed
    installed="$(asterisk -V 2>/dev/null | grep -oP '[\d.]+' | head -1 || true)"
    log_step "Asterisk ${installed} bereits installiert"
    if [[ "${installed}" == 22* ]]; then
      log_info "Asterisk 22.x bereits vorhanden – überspringe Kompilierung ✓"
      _configure_asterisk_dirs "${ast_user}"
      return 0
    fi
    log_warn "Andere Asterisk-Version ${installed} gefunden – ersetze mit 22.x"
    systemctl stop asterisk 2>/dev/null || true
  fi

  # Source herunterladen
  local tarball_url="https://downloads.asterisk.org/pub/telephony/asterisk/asterisk-${version}.tar.gz"
  local tarball_path="${ASTERISK_SRC_BASE}/asterisk-${version}.tar.gz"
  local src_dir="${ASTERISK_SRC_BASE}/asterisk-${version}"

  log_step "Asterisk Source herunterladen: ${tarball_url}"
  if [[ ! -f "${tarball_path}" ]]; then
    wget -q --show-progress -O "${tarball_path}" "${tarball_url}" || {
      log_error "Download fehlgeschlagen: ${tarball_url}"
      exit 1
    }
  else
    log_step "Tarball bereits vorhanden – überspringe Download ✓"
  fi

  log_step "Tarball entpacken nach ${ASTERISK_SRC_BASE}"
  # Entpackten Ordner ermitteln
  local actual_src_dir
  actual_src_dir="${ASTERISK_SRC_BASE}/$(tar -tzf "${tarball_path}" | head -1 | cut -d/ -f1)"
  if [[ ! -d "${actual_src_dir}" ]]; then
    tar -C "${ASTERISK_SRC_BASE}" -xzf "${tarball_path}"
  fi
  src_dir="${actual_src_dir}"

  # Ins Source-Verzeichnis wechseln
  pushd "${src_dir}" > /dev/null

  # ── contrib/scripts/install_prereq nutzen (offizielle Methode) ──────────────
  log_step "Asterisk install_prereq ausführen"
  if [[ -f contrib/scripts/install_prereq ]]; then
    bash contrib/scripts/install_prereq install 2>/dev/null || \
      log_warn "install_prereq mit Warnungen abgeschlossen"
  fi

  # ── Konfiguration ──────────────────────────────────────────────────────────
  log_step "Asterisk konfigurieren (./configure)"
  ./configure \
    --with-jansson-bundled \
    --with-pjproject-bundled \
    --prefix=/usr \
    --sysconfdir=/etc \
    --localstatedir=/var \
    --runstatedir=/run \
    --enable-dev-mode=no \
    2>&1 | tail -5

  # ── Menconfig: gewünschte Module aktivieren ──────────────────────────────
  log_step "menuselect konfigurieren"
  make menuselect.makeopts 2>/dev/null

  # Kernmodule
  # Pflichtmodule aktivieren – kein || true, Fehler abbrechen
  local required_modules=(
    chan_pjsip res_pjsip res_pjsip_session res_pjsip_registrar
    res_pjsip_outbound_registration
    res_pjsip_endpoint_identifier_anonymous
    res_pjsip_endpoint_identifier_ip
    res_pjsip_endpoint_identifier_user
    res_agi app_agi pbx_config
    app_playback app_record app_dial app_hangup app_answer app_wait
    func_callerid func_channel func_logic
    res_crypto format_wav format_gsm
    codec_ulaw codec_alaw codec_gsm
  )
  local ms_args=()
  for mod in "${required_modules[@]}"; do
    ms_args+=(--enable "${mod}")
  done
  ms_args+=(--disable-category MENUSELECT_MOH)

  if ! menuselect/menuselect "${ms_args[@]}" menuselect.makeopts 2>&1; then
    log_error "menuselect fehlgeschlagen – Abhängigkeiten möglicherweise unvollständig"
    log_error "Prüfe: ${src_dir}/menuselect.makeopts"
    exit 1
  fi

  # Optionale Module (kein Fehler wenn nicht verfügbar)
  menuselect/menuselect \
    --enable res_srtp \
    --enable codec_opus \
    --enable CORE-SOUNDS-DE-WAV \
    --enable CORE-SOUNDS-EN-WAV \
    menuselect.makeopts 2>/dev/null || \
    log_warn "Einige optionale Module (srtp, opus, DE-Sounds) nicht verfügbar – wird übersprungen"

  # ── Kompilieren ────────────────────────────────────────────────────────────
  local cpu_cores
  cpu_cores="$(nproc)"
  log_step "Asterisk kompilieren (${cpu_cores} CPU-Kerne) – das dauert einige Minuten..."
  if ! make -j"${cpu_cores}" 2>&1 | tee /tmp/asterisk-build.log | grep -E '(^Making|error:|Linking)' ; then
    # make selbst prüfen – grep -E gibt 1 zurück wenn kein Match, daher separat
    true
  fi
  # Echter Fehler-Check: make Exit-Code aus dem Build-Log
  if grep -qiE '^make.*Error|^collect2.*error' /tmp/asterisk-build.log 2>/dev/null; then
    log_error "Asterisk-Kompilierung fehlgeschlagen. Log: /tmp/asterisk-build.log"
    exit 1
  fi

  # ── Installieren ───────────────────────────────────────────────────────────
  log_step "Asterisk installieren"
  make install 2>&1 | tail -3
  make samples 2>&1 | tail -3   # Beispielkonfigurationen
  make config 2>&1 | tail -3    # Systemd/init-Service
  ldconfig

  popd > /dev/null

  # ── Verzeichnisse einrichten ───────────────────────────────────────────────
  _configure_asterisk_dirs "${ast_user}"

  # ── Version prüfen ────────────────────────────────────────────────────────
  local installed_ver
  installed_ver="$(asterisk -V 2>/dev/null || echo 'unbekannt')"
  log_info "Asterisk installiert: ${installed_ver} ✓"
}

_configure_asterisk_dirs() {
  local ast_user="$1"

  log_step "Asterisk-Verzeichnisse und Berechtigungen einrichten"

  local dirs=(
    /etc/asterisk
    /var/lib/asterisk
    /var/lib/asterisk/agi-bin
    /var/lib/asterisk/sounds/voiceadmin
    /var/log/asterisk
    /var/run/asterisk
    /var/spool/asterisk
    /tmp/voiceadmin
    /var/log/voiceadmin
  )
  for d in "${dirs[@]}"; do
    mkdir -p "$d"
  done

  chown -R "${ast_user}:${ast_user}" \
    /var/lib/asterisk \
    /var/log/asterisk \
    /var/run/asterisk \
    /var/spool/asterisk \
    /tmp/voiceadmin \
    /var/log/voiceadmin

  chown -R "${ast_user}:${ast_user}" /etc/asterisk

  log_info "Asterisk-Verzeichnisse eingerichtet ✓"
}

configure_asterisk() {
  local fritzbox_host="$1"
  local fritzbox_user="$2"
  local fritzbox_pass="$3"
  local app_port="$4"
  local ast_user="$5"
  local cfg_dir="${INSTALLER_DIR}/config/asterisk"

  log_step "Asterisk-Konfigurationsdateien schreiben"

  # asterisk.conf
  cat > /etc/asterisk/asterisk.conf << 'EOF'
[directories]
astetcdir => /etc/asterisk
astmoddir => /usr/lib/asterisk/modules
astvarlibdir => /var/lib/asterisk
astagidir => /var/lib/asterisk/agi-bin
astspooldir => /var/spool/asterisk
astrundir => /run/asterisk
astlogdir => /var/log/asterisk
astsbindir => /usr/sbin

[options]
verbose = 3
debug = 0
nocolor = no
dontwait = no
languageprefix = yes
systemname = voiceadmin
maxcalls = 10
runuser = ASTERISK_USER_PLACEHOLDER
rungroup = ASTERISK_USER_PLACEHOLDER
EOF
  sed -i "s/ASTERISK_USER_PLACEHOLDER/${ast_user}/g" /etc/asterisk/asterisk.conf

  # logger.conf
  cat > /etc/asterisk/logger.conf << 'EOF'
[general]
dateformat=%F %T

[logfiles]
console => warning,error,notice
/var/log/asterisk/full => warning,notice,error,debug,verbose
/var/log/asterisk/voiceadmin => notice,warning,error,verbose
EOF

  # modules.conf – nur benötigte Module laden
  cat > /etc/asterisk/modules.conf << 'EOF'
[modules]
autoload = yes

; PJSIP-Stack
load = res_pjproject.so
load = res_pjsip.so
load = res_pjsip_session.so
load = res_pjsip_registrar.so
load = res_pjsip_outbound_registration.so
load = res_pjsip_endpoint_identifier_anonymous.so
load = res_pjsip_endpoint_identifier_ip.so
load = res_pjsip_endpoint_identifier_user.so
load = chan_pjsip.so

; AGI
load = res_agi.so
load = app_agi.so

; Grundlegende Apps
load = app_playback.so
load = app_record.so
load = app_dial.so
load = app_hangup.so
load = app_answer.so
load = app_wait.so
load = app_gotoif.so
load = app_goto.so
load = app_noop.so
load = app_setvar.so
load = app_verbose.so

; Codecs
load = codec_ulaw.so
load = codec_alaw.so
load = codec_gsm.so

; Formate
load = format_wav.so
load = format_gsm.so

; Dialplan
load = pbx_config.so

; Funktionen
load = func_callerid.so
load = func_channel.so
load = func_logic.so
load = func_strings.so
load = func_math.so
EOF

  # rtp.conf
  cat > /etc/asterisk/rtp.conf << 'EOF'
[general]
rtpstart=10000
rtpend=20000
strictrtp=yes
icesupport=no
EOF

  # PJSIP – globale Einstellungen und FritzBox-Trunk
  _write_pjsip_conf "${fritzbox_host}" "${fritzbox_user}" "${fritzbox_pass}"

  # Dialplan
  _write_extensions_conf "${app_port}"

  chown -R "${ast_user}:${ast_user}" /etc/asterisk
  log_info "Asterisk konfiguriert ✓"
}

_write_pjsip_conf() {
  local fritzbox_host="$1"
  local fritzbox_user="$2"
  local fritzbox_pass="$3"

  # pjsip.conf – Globale Einstellungen
  cat > /etc/asterisk/pjsip.conf << EOF
; =============================================================================
; VoiceAdmin – PJSIP Konfiguration
; Generiert durch VoiceAdmin Installer
; =============================================================================

[global]
type = global
max_initial_qualify_time = 4
keep_alive_interval = 30
user_agent = VoiceAdmin-Asterisk22

[transport-udp]
type = transport
protocol = udp
bind = 0.0.0.0:5060
allow_reload = yes

[transport-tcp]
type = transport
protocol = tcp
bind = 0.0.0.0:5060

; =============================================================================
; FritzBox als SIP-Trunk
; =============================================================================

; Outbound Proxy / Registrar
[fritzbox-registration]
type = registration
transport = transport-udp
outbound_auth = fritzbox-auth
server_uri = sip:${fritzbox_host}
client_uri = sip:${fritzbox_user}@${fritzbox_host}
retry_interval = 60
max_retries = 10
auth_rejection_permanent = no
expiration = 120

; Auth-Daten für FritzBox
[fritzbox-auth]
type = auth
auth_type = userpass
username = ${fritzbox_user}
password = ${fritzbox_pass}

; AOR (Address of Record)
[fritzbox]
type = aor
max_contacts = 1
remove_existing = yes
qualify_frequency = 60

; Endpunkt für eingehende/ausgehende Anrufe
[fritzbox]
type = endpoint
transport = transport-udp
context = from-fritzbox
disallow = all
allow = ulaw,alaw,gsm
outbound_auth = fritzbox-auth
aors = fritzbox
from_user = ${fritzbox_user}
from_domain = ${fritzbox_host}
ice_support = no
force_rport = yes
rewrite_contact = yes
rtp_symmetric = yes
send_pai = yes
trust_id_inbound = yes
EOF

  # pjsip_wizard.conf (leer – für zukünftige Erweiterungen)
  cat > /etc/asterisk/pjsip_wizard.conf << 'EOF'
; VoiceAdmin – PJSIP Wizard
; Hier können weitere SIP-Endpunkte im Wizard-Format angelegt werden.
; Dokumentation: https://wiki.asterisk.org/wiki/display/AST/PJSIP+Configuration+Wizard
EOF

  log_step "PJSIP konfiguriert (FritzBox: ${fritzbox_host}, User: ${fritzbox_user}) ✓"

  if [[ -z "${fritzbox_pass}" ]]; then
    log_warn "FritzBox-Passwort nicht gesetzt!"
    log_warn "→ Bitte /etc/asterisk/pjsip.conf anpassen:"
    log_warn "  [fritzbox-auth] → password = <ihr-passwort>"
  fi
}

_write_extensions_conf() {
  local app_port="$1"

  cat > /etc/asterisk/extensions.conf << 'EOF'
; =============================================================================
; VoiceAdmin – Asterisk Dialplan
; Generiert durch VoiceAdmin Installer
; =============================================================================

[globals]
VOICEADMIN_API_PORT=APP_PORT_PLACEHOLDER
AGI_DIR=/var/lib/asterisk/agi-bin

[from-fritzbox]
; Eingehende Anrufe von der FritzBox → VoiceAdmin
exten => _X.,1,NoOp(Eingehender Anruf: ${CALLERID(num)})
 same => n,Goto(voiceadmin-entry,s,1)

; Für Tests: direkt erreichbar über interne Nummer 9000
exten => 9000,1,NoOp(VoiceAdmin Testanruf)
 same => n,Goto(voiceadmin-entry,s,1)

; =============================================================================
[voiceadmin-entry]
; ── Begrüßung und Authentifizierung ──────────────────────────────────────────
exten => s,1,NoOp(VoiceAdmin Einstieg - Anrufer: ${CALLERID(num)})
 same => n,Answer()
 same => n,Wait(1)
 same => n,Set(CALLER_ID=${CALLERID(num)})
 same => n,Set(AUTH_RESULT=)
 same => n,Set(AUTH_USER=)
 same => n,Set(AUTH_ROLE=)
 same => n,Playback(voiceadmin/greeting)
 same => n,AGI(voice_auth.py,${CALLER_ID})
 same => n,GotoIf($["${AUTH_RESULT}" = "success"]?voiceadmin-command,s,1)
 same => n,Playback(voiceadmin/auth-failed)
 same => n,Hangup()

; =============================================================================
[voiceadmin-command]
; ── Protokollcode entgegennehmen und ausführen ────────────────────────────────
exten => s,1,NoOp(VoiceAdmin Befehl - Benutzer: ${AUTH_USER} Rolle: ${AUTH_ROLE})
 same => n,AGI(voice_command.py,${AUTH_USER},${AUTH_ROLE},${CALLER_ID})
 same => n,GotoIf($["${COMMAND_RESULT}" = "executed"]?voiceadmin-goodbye,s,1)
 same => n,GotoIf($["${COMMAND_RESULT}" = "cancelled"]?voiceadmin-goodbye,s,1)
 same => n,GotoIf($["${COMMAND_RESULT}" = "retry"]?voiceadmin-command,s,1)
 same => n,Goto(voiceadmin-goodbye,s,1)

; =============================================================================
[voiceadmin-goodbye]
exten => s,1,Playback(voiceadmin/goodbye)
 same => n,Hangup()
EOF

  sed -i "s/APP_PORT_PLACEHOLDER/${app_port}/g" /etc/asterisk/extensions.conf
  log_step "Dialplan (extensions.conf) geschrieben ✓"
}
