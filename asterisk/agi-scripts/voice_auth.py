#!/usr/bin/env python3
"""
VoiceAdmin – Voice Authentication AGI Script
Sprachauthentifizierung über Whisper STT.

Aufruf: voice_auth.py <caller_id>

AGI-Variablen nach Erfolg:
  AUTH_RESULT = "success" | "failed"
  AUTH_USER   = username
  AUTH_ROLE   = admin | support | user
"""

import sys
import os
import json
import logging
import requests
from asterisk.agi import AGI  # type: ignore  # pip install pyst2
from whisper_transcribe import transcribe_audio

# ── Konfiguration ──────────────────────────────────────────────────────────────
API_BASE_URL       = os.environ.get("VOICEADMIN_API_URL",          "http://localhost:3001/api")
RECORDING_DIR      = os.environ.get("VOICEADMIN_RECORDING_DIR",    "/tmp/voiceadmin")
MAX_RETRIES        = int(os.environ.get("VOICEADMIN_MAX_AUTH_RETRIES",   "3"))
CONF_THRESHOLD     = float(os.environ.get("VOICEADMIN_CONFIDENCE_THRESHOLD", "0.6"))

os.makedirs(RECORDING_DIR, exist_ok=True)
logging.basicConfig(
    filename="/var/log/voiceadmin/auth.log",
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)

# ── NATO-Alphabet (Benutzerkennung) ────────────────────────────────────────────
NATO_ALPHABET = {
    "alpha": "a", "bravo": "b", "charlie": "c", "delta": "d", "echo": "e",
    "foxtrot": "f", "golf": "g", "hotel": "h", "india": "i", "juliett": "j",
    "kilo": "k", "lima": "l", "mike": "m", "november": "n", "oscar": "o",
    "papa": "p", "quebec": "q", "romeo": "r", "sierra": "s", "tango": "t",
    "uniform": "u", "victor": "v", "whiskey": "w", "x-ray": "x", "xray": "x",
    "yankee": "y", "zulu": "z",
}

GERMAN_DIGITS = {
    "null": "0", "eins": "1", "zwei": "2", "drei": "3", "vier": "4",
    "fünf": "5", "fuenf": "5", "sechs": "6", "sieben": "7", "acht": "8", "neun": "9",
    "zero": "0", "one": "1", "two": "2", "three": "3", "four": "4",
    "five": "5", "six": "6", "seven": "7", "eight": "8", "nine": "9",
}


def normalize_spoken_id(text: str) -> str:
    """Gesprochene Benutzerkennung in Normalform umwandeln.
    'Alpha eins' → 'alpha-eins'  (Bindestrich getrennt, wie in der Datenbank gespeichert)
    """
    words = text.lower().strip().split()
    parts: list[str] = []
    for word in words:
        if word in NATO_ALPHABET:
            parts.append(NATO_ALPHABET[word])
        elif word in GERMAN_DIGITS:
            parts.append(GERMAN_DIGITS[word])
        elif word.strip("-"):
            parts.append(word)
    # Benutzer-IDs können sowohl "alpha-one" als auch "alphaone" sein
    # Zuerst mit Bindestrich versuchen, dann ohne
    return "-".join(parts)


def verify_credentials(spoken_user_id_raw: str, passphrase: str) -> dict | None:
    """
    Verifiziert Benutzerkennung UND Passphrase gegen die VoiceAdmin-API.
    Gibt Benutzer-Dict zurück bei Erfolg, None bei Fehler.

    POST /api/auth/verify → { spokenUserId, password }
    Antwort: { id, username, role, active } oder HTTP 401
    """
    spoken_id = normalize_spoken_id(spoken_user_id_raw)
    if not spoken_id:
        return None

    # Variante 1: Bindestrich-Format ("alpha-one")
    # Variante 2: Zusammengeschrieben ("alphaone") – Fallback
    for candidate_id in [spoken_id, spoken_id.replace("-", "")]:
        try:
            resp = requests.post(
                f"{API_BASE_URL}/auth/verify",
                json={"spokenUserId": candidate_id, "password": passphrase.strip().lower()},
                timeout=5,
            )
            if resp.status_code == 200:
                user = resp.json()
                logging.info(
                    "Auth OK: user=%s role=%s spoken_id=%s",
                    user.get("username"), user.get("role"), candidate_id
                )
                return user
        except requests.RequestException as exc:
            logging.error("API-Fehler bei Authentifizierung (id=%s): %s", candidate_id, exc)
            return None  # bei Netzwerkfehler abbrechen, nicht weiter versuchen

    return None


def record_and_transcribe(agi: AGI, record_prefix: str) -> tuple[str, float]:
    """Sprache aufnehmen und mit Whisper transkribieren."""
    record_path = os.path.join(RECORDING_DIR, record_prefix)
    agi.record_file(record_path, "wav", "#", 10000, 0, beep=True, silence=3)
    wav_path = f"{record_path}.wav"
    if not os.path.exists(wav_path):
        logging.warning("Aufnahme nicht gefunden: %s", wav_path)
        return "", 0.0
    return transcribe_audio(wav_path)


def main() -> None:
    agi = AGI()
    caller_id = sys.argv[1] if len(sys.argv) > 1 else "unknown"

    agi.verbose(f"VoiceAdmin Auth gestartet für Anrufer: {caller_id}")
    logging.info("Auth gestartet: caller=%s", caller_id)

    for attempt in range(1, MAX_RETRIES + 1):
        agi.verbose(f"Auth-Versuch {attempt}/{MAX_RETRIES}")

        # ── Schritt 1: Benutzerkennung ─────────────────────────────────────────
        agi.stream_file("voiceadmin/please-state-user-id")
        user_id_text, user_id_conf = record_and_transcribe(
            agi, f"auth_{caller_id}_{attempt}_userid"
        )
        agi.verbose(f"Benutzerkennung gehört: '{user_id_text}' (conf={user_id_conf:.2f})")
        logging.info("Benutzerkennung: '%s' (conf=%.2f)", user_id_text, user_id_conf)

        if user_id_conf < CONF_THRESHOLD:
            agi.stream_file("voiceadmin/not-understood")
            if attempt < MAX_RETRIES:
                continue
            break

        # ── Schritt 2: Passphrase ──────────────────────────────────────────────
        agi.stream_file("voiceadmin/please-state-passphrase")
        pw_text, pw_conf = record_and_transcribe(
            agi, f"auth_{caller_id}_{attempt}_pw"
        )
        agi.verbose(f"Passphrase gehört (conf={pw_conf:.2f})")
        logging.info("Passphrase aufgenommen (conf=%.2f)", pw_conf)

        if pw_conf < CONF_THRESHOLD:
            agi.stream_file("voiceadmin/not-understood")
            if attempt < MAX_RETRIES:
                continue
            break

        # ── Schritt 3: Credentials prüfen (Kennung + Passphrase) ──────────────
        user = verify_credentials(user_id_text, pw_text)
        if user:
            agi.verbose(f"Auth ERFOLGREICH: {user['username']} ({user['role']})")
            logging.info("Auth ERFOLGREICH: user=%s role=%s", user["username"], user["role"])
            agi.set_variable("AUTH_RESULT", "success")
            agi.set_variable("AUTH_USER",   user["username"])
            agi.set_variable("AUTH_ROLE",   user["role"])
            agi.stream_file("voiceadmin/auth-success")
            return

        agi.verbose(f"Auth FEHLGESCHLAGEN (Versuch {attempt}/{MAX_RETRIES})")
        logging.warning("Auth FEHLGESCHLAGEN: caller=%s Versuch=%d", caller_id, attempt)
        agi.stream_file("voiceadmin/invalid-credentials")

    # Alle Versuche ausgeschöpft
    logging.warning("Auth ABGEBROCHEN (max. Versuche): caller=%s", caller_id)
    agi.set_variable("AUTH_RESULT", "failed")
    agi.stream_file("voiceadmin/max-retries")


if __name__ == "__main__":
    main()
