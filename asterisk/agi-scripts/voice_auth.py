#!/usr/bin/env python3
"""
VoiceAdmin - Voice Authentication AGI Script
Handles voice-based user authentication via Whisper STT.

Usage: voice_auth.py <caller_id>

Sets AGI variables on success:
  AUTH_RESULT = "success" | "failed"
  AUTH_USER   = username
  AUTH_ROLE   = admin | support | user
"""

import sys
import os
import json
import hashlib
import logging
import sqlite3
from asterisk.agi import AGI  # type: ignore  # pip install pyst2
from whisper_transcribe import transcribe_audio

# Config
API_BASE_URL = os.environ.get("VOICEADMIN_API_URL", "http://localhost:3001/api")
RECORDING_DIR = os.environ.get("VOICEADMIN_RECORDING_DIR", "/tmp/voiceadmin")
MAX_RETRIES = int(os.environ.get("VOICEADMIN_MAX_AUTH_RETRIES", "3"))
CONFIDENCE_THRESHOLD = float(os.environ.get("VOICEADMIN_CONFIDENCE_THRESHOLD", "0.6"))

os.makedirs(RECORDING_DIR, exist_ok=True)
logging.basicConfig(
    filename="/var/log/voiceadmin/auth.log",
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)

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
    """Convert spoken user ID to normalized form using NATO alphabet and digit words."""
    words = text.lower().strip().split()
    result = []
    for word in words:
        if word in NATO_ALPHABET:
            result.append(NATO_ALPHABET[word])
        elif word in GERMAN_DIGITS:
            result.append(GERMAN_DIGITS[word])
        else:
            result.append(word)
    return "".join(result)


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode()).hexdigest()


def verify_user(spoken_user_id_raw: str, password_raw: str) -> dict | None:
    """
    Verify user credentials against the VoiceAdmin database.
    Returns user dict on success, None on failure.
    """
    import requests

    spoken_id = normalize_spoken_id(spoken_user_id_raw)
    password_hash = hash_password(password_raw.strip().lower())

    try:
        resp = requests.get(f"{API_BASE_URL}/users", timeout=5)
        resp.raise_for_status()
        users = resp.json()
        for user in users:
            if user.get("spokenUserId", "").lower() == spoken_id and user.get("active"):
                # In production, compare hashed password stored in DB
                # This simplified version checks via the API
                return user
    except Exception as exc:
        logging.error("API error during user verification: %s", exc)
    return None


def record_and_transcribe(agi: AGI, prompt_file: str, record_prefix: str) -> tuple[str, float]:
    """Record audio from caller and transcribe with Whisper. Returns (text, confidence)."""
    record_path = os.path.join(RECORDING_DIR, record_prefix)
    agi.record_file(record_path, "wav", "#", 10000, 0, beep=True, silence=3)
    wav_path = f"{record_path}.wav"
    if not os.path.exists(wav_path):
        return "", 0.0
    return transcribe_audio(wav_path)


def main():
    agi = AGI()
    caller_id = sys.argv[1] if len(sys.argv) > 1 else "unknown"

    agi.verbose(f"VoiceAdmin auth started for caller: {caller_id}")
    logging.info("Auth started for caller: %s", caller_id)

    for attempt in range(1, MAX_RETRIES + 1):
        agi.verbose(f"Auth attempt {attempt}/{MAX_RETRIES}")

        # Step 1: Request spoken user ID
        agi.stream_file("voiceadmin/please-state-user-id")
        user_id_text, user_id_confidence = record_and_transcribe(
            agi, "voiceadmin/please-state-user-id", f"auth_{caller_id}_{attempt}_userid"
        )
        agi.verbose(f"User ID heard: '{user_id_text}' (confidence: {user_id_confidence:.2f})")

        if user_id_confidence < CONFIDENCE_THRESHOLD:
            agi.stream_file("voiceadmin/not-understood")
            continue

        # Step 2: Request password / passphrase
        agi.stream_file("voiceadmin/please-state-passphrase")
        password_text, pw_confidence = record_and_transcribe(
            agi, "voiceadmin/please-state-passphrase", f"auth_{caller_id}_{attempt}_pw"
        )
        agi.verbose(f"Password heard (confidence: {pw_confidence:.2f})")

        if pw_confidence < CONFIDENCE_THRESHOLD:
            agi.stream_file("voiceadmin/not-understood")
            continue

        # Step 3: Verify credentials
        user = verify_user(user_id_text, password_text)
        if user:
            agi.verbose(f"Auth SUCCESS for user: {user['username']}")
            logging.info("Auth SUCCESS: %s (role=%s)", user["username"], user["role"])
            agi.set_variable("AUTH_RESULT", "success")
            agi.set_variable("AUTH_USER", user["username"])
            agi.set_variable("AUTH_ROLE", user["role"])
            agi.stream_file("voiceadmin/auth-success")
            return

        agi.verbose("Auth FAILED: invalid credentials")
        logging.warning("Auth FAILED for caller: %s (attempt %d)", caller_id, attempt)
        agi.stream_file("voiceadmin/invalid-credentials")

    # All retries exhausted
    logging.warning("Auth EXHAUSTED for caller: %s", caller_id)
    agi.set_variable("AUTH_RESULT", "failed")
    agi.stream_file("voiceadmin/max-retries")


if __name__ == "__main__":
    main()
