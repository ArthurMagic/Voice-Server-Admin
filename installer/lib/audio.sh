#!/usr/bin/env bash
# =============================================================================
# VoiceAdmin Installer – Deutsche Audio-Prompts generieren
# =============================================================================

SOUNDS_DIR="/var/lib/asterisk/sounds/voiceadmin"

# Alle zu generierenden Prompts: "Dateiname|Gesprochener Text"
declare -A PROMPTS=(
  [greeting]="Willkommen beim VoiceAdmin Server-Administrationssystem. Bitte nennen Sie Ihre Benutzerkennung."
  [please-state-user-id]="Bitte nennen Sie Ihre Benutzerkennung."
  [please-state-passphrase]="Bitte nennen Sie Ihre Passphrase."
  [please-state-protocol]="Bitte nennen Sie einen Protokollcode."
  [auth-success]="Authentifizierung erfolgreich. Guten Tag."
  [auth-failed]="Authentifizierung fehlgeschlagen. Auf Wiederhören."
  [invalid-credentials]="Ungültige Anmeldedaten. Bitte versuchen Sie es erneut."
  [max-retries]="Maximale Versuche erreicht. Auf Wiederhören."
  [not-understood]="Ich habe Sie nicht verstanden. Bitte wiederholen."
  [protocol-recognized]="Protokoll erkannt. Bitte warten."
  [protocol-not-found]="Protokoll nicht gefunden. Bitte versuchen Sie es erneut."
  [protocol-not-recognized]="Protokollcode nicht erkannt. Bitte wiederholen."
  [access-denied]="Zugriff verweigert. Unzureichende Berechtigungen."
  [please-confirm]="Bitte bestätigen Sie mit Ja oder verneinen Sie mit Nein."
  [executing]="Protokoll wird ausgeführt. Bitte warten."
  [execution-success]="Protokoll erfolgreich ausgeführt. Auf Wiederhören."
  [execution-failed]="Ausführung fehlgeschlagen. Auf Wiederhören."
  [cancelled]="Vorgang abgebrochen. Auf Wiederhören."
  [goodbye]="Auf Wiederhören."
)

generate_audio_prompts() {
  local ast_user="$1"

  mkdir -p "${SOUNDS_DIR}"

  # Prüfen ob espeak-ng verfügbar
  if ! command -v espeak-ng &>/dev/null; then
    log_warn "espeak-ng nicht gefunden – installiere espeak-ng"
    DEBIAN_FRONTEND=noninteractive apt-get install -y espeak-ng sox 2>/dev/null
  fi

  if ! command -v sox &>/dev/null; then
    DEBIAN_FRONTEND=noninteractive apt-get install -y sox 2>/dev/null
  fi

  local generated=0
  local skipped=0

  for name in "${!PROMPTS[@]}"; do
    local wav_path="${SOUNDS_DIR}/${name}.wav"
    local text="${PROMPTS[$name]}"

    if [[ -f "${wav_path}" ]]; then
      (( skipped++ )) || true
      continue
    fi

    # espeak-ng → raw PCM → sox → Asterisk-kompatibles WAV (8kHz, Mono, 16-bit)
    if espeak-ng \
          --ipa -v de \
          -s 125 -a 160 -p 45 \
          "${text}" \
          --stdout 2>/dev/null | \
       sox -t wav - \
           -r 8000 -c 1 -e signed-integer -b 16 \
           "${wav_path}" \
           2>/dev/null; then
      (( generated++ )) || true
    else
      log_warn "Audio-Prompt fehlgeschlagen: ${name}"
    fi
  done

  chown -R "${ast_user}:${ast_user}" "${SOUNDS_DIR}"

  log_info "Audio-Prompts generiert: ${generated} neu, ${skipped} bereits vorhanden ✓"
  log_step "Prompts gespeichert: ${SOUNDS_DIR}"
}
