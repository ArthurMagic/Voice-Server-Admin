#!/usr/bin/env python3
"""
VoiceAdmin - Voice Command AGI Script
Handles protocol code recognition and execution after authentication.

Usage: voice_command.py <username> <role> <caller_id>

Sets AGI variables:
  COMMAND_RESULT = "executed" | "cancelled" | "retry" | "failed"
"""

import sys
import os
import re
import json
import logging
import subprocess
import requests
from asterisk.agi import AGI  # type: ignore
from whisper_transcribe import transcribe_audio

API_BASE_URL = os.environ.get("VOICEADMIN_API_URL", "http://localhost:3001/api")
RECORDING_DIR = os.environ.get("VOICEADMIN_RECORDING_DIR", "/tmp/voiceadmin")
MAX_RETRIES = int(os.environ.get("VOICEADMIN_MAX_COMMAND_RETRIES", "3"))
CONFIDENCE_THRESHOLD = float(os.environ.get("VOICEADMIN_CONFIDENCE_THRESHOLD", "0.6"))

os.makedirs(RECORDING_DIR, exist_ok=True)
logging.basicConfig(
    filename="/var/log/voiceadmin/command.log",
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)

NATO_ALPHABET = {
    "alpha": "A", "bravo": "B", "charlie": "C", "delta": "D", "echo": "E",
    "foxtrot": "F", "golf": "G", "hotel": "H", "india": "I", "juliett": "J",
    "kilo": "K", "lima": "L", "mike": "M", "november": "N", "oscar": "O",
    "papa": "P", "quebec": "Q", "romeo": "R", "sierra": "S", "tango": "T",
    "uniform": "U", "victor": "V", "whiskey": "W", "x-ray": "X", "xray": "X",
    "yankee": "Y", "zulu": "Z",
}

GERMAN_DIGITS = {
    "null": "0", "eins": "1", "zwei": "2", "drei": "3", "vier": "4",
    "fünf": "5", "fuenf": "5", "sechs": "6", "sieben": "7", "acht": "8", "neun": "9",
    "zero": "0", "one": "1", "two": "2", "three": "3", "four": "4",
    "five": "5", "six": "6", "seven": "7", "eight": "8", "nine": "9",
    "niner": "9",
}

ROLE_LEVEL = {"user": 0, "support": 1, "admin": 2}


def parse_protocol_code(text: str) -> str | None:
    """
    Parse spoken protocol code like 'X-Ray three seven' → 'X37'
    or 'Alpha one two' → 'A12'.
    Returns uppercase code or None if unparseable.
    """
    words = text.lower().strip().split()
    if not words:
        return None

    parts = []
    for word in words:
        if word in NATO_ALPHABET:
            parts.append(NATO_ALPHABET[word])
        elif word in GERMAN_DIGITS:
            parts.append(GERMAN_DIGITS[word])
        elif word.isdigit():
            parts.append(word)

    code = "".join(parts)
    # Must start with a letter and contain at least one digit
    if re.match(r"^[A-Z][0-9]+$", code):
        return code
    return None


def get_protocol(code: str) -> dict | None:
    """Fetch protocol from VoiceAdmin API by code."""
    try:
        resp = requests.get(f"{API_BASE_URL}/protocols", timeout=5)
        resp.raise_for_status()
        protocols = resp.json()
        for p in protocols:
            if p.get("code", "").upper() == code.upper() and p.get("enabled"):
                return p
    except Exception as exc:
        logging.error("API error fetching protocols: %s", exc)
    return None


def user_has_permission(user_role: str, role_required: str) -> bool:
    return ROLE_LEVEL.get(user_role, -1) >= ROLE_LEVEL.get(role_required, 999)


def execute_command(command: str) -> tuple[bool, str]:
    """Execute a shell command safely. Returns (success, output)."""
    try:
        result = subprocess.run(
            command,
            shell=True,
            capture_output=True,
            text=True,
            timeout=30,
        )
        return result.returncode == 0, result.stdout + result.stderr
    except subprocess.TimeoutExpired:
        return False, "Command timed out"
    except Exception as exc:
        return False, str(exc)


def log_call(caller_id: str, username: str, role: str, recognized_text: str,
             protocol_code: str | None, confidence: float, result: str,
             executed_command: str | None) -> None:
    """Post call log to VoiceAdmin API."""
    try:
        requests.post(f"{API_BASE_URL}/logs", json={
            "callerId": caller_id,
            "username": username,
            "role": role,
            "recognizedText": recognized_text,
            "protocolCode": protocol_code,
            "confidenceScore": confidence,
            "result": result,
            "executedCommand": executed_command,
        }, timeout=5)
    except Exception as exc:
        logging.error("Failed to log call: %s", exc)


def record_and_transcribe(agi: AGI, record_prefix: str) -> tuple[str, float]:
    record_path = os.path.join(RECORDING_DIR, record_prefix)
    agi.record_file(record_path, "wav", "#", 10000, 0, beep=True, silence=3)
    wav_path = f"{record_path}.wav"
    if not os.path.exists(wav_path):
        return "", 0.0
    from whisper_transcribe import transcribe_audio
    return transcribe_audio(wav_path)


def main():
    agi = AGI()
    username = sys.argv[1] if len(sys.argv) > 1 else "unknown"
    role = sys.argv[2] if len(sys.argv) > 2 else "user"
    caller_id = sys.argv[3] if len(sys.argv) > 3 else "unknown"

    agi.verbose(f"VoiceAdmin command started: user={username} role={role}")
    logging.info("Command session: user=%s role=%s caller=%s", username, role, caller_id)

    for attempt in range(1, MAX_RETRIES + 1):
        # Prompt for protocol code
        agi.stream_file("voiceadmin/please-state-protocol")
        command_text, confidence = record_and_transcribe(
            agi, f"cmd_{caller_id}_{attempt}"
        )
        agi.verbose(f"Command heard: '{command_text}' (confidence={confidence:.2f})")

        if confidence < CONFIDENCE_THRESHOLD:
            agi.stream_file("voiceadmin/not-understood")
            log_call(caller_id, username, role, command_text, None, confidence, "failed", None)
            if attempt < MAX_RETRIES:
                continue
            agi.set_variable("COMMAND_RESULT", "failed")
            return

        # Parse the protocol code
        code = parse_protocol_code(command_text)
        if not code:
            agi.stream_file("voiceadmin/protocol-not-recognized")
            log_call(caller_id, username, role, command_text, None, confidence, "failed", None)
            if attempt < MAX_RETRIES:
                continue
            agi.set_variable("COMMAND_RESULT", "failed")
            return

        agi.verbose(f"Parsed protocol code: {code}")

        # Look up protocol
        protocol = get_protocol(code)
        if not protocol:
            agi.stream_file("voiceadmin/protocol-not-found")
            log_call(caller_id, username, role, command_text, code, confidence, "failed", None)
            if attempt < MAX_RETRIES:
                continue
            agi.set_variable("COMMAND_RESULT", "failed")
            return

        # Check permission
        if not user_has_permission(role, protocol["roleRequired"]):
            agi.verbose(f"Permission denied: user role={role}, required={protocol['roleRequired']}")
            agi.stream_file("voiceadmin/access-denied")
            log_call(caller_id, username, role, command_text, code, confidence, "denied", None)
            agi.set_variable("COMMAND_RESULT", "cancelled")
            return

        # Read back protocol details
        agi.verbose(f"Protocol found: {protocol['name']} - {protocol['description']}")
        agi.stream_file("voiceadmin/protocol-recognized")
        # In production: use TTS to read protocol name and description
        # agi.say_alpha(code)

        # Confirmation for critical protocols
        if protocol.get("confirmationRequired"):
            agi.stream_file("voiceadmin/please-confirm")
            confirm_text, confirm_conf = record_and_transcribe(
                agi, f"confirm_{caller_id}_{attempt}"
            )
            confirm_lower = confirm_text.lower().strip()
            confirmed = any(w in confirm_lower for w in ["ja", "yes", "bestätigen", "confirm", "affirmative"])
            denied_words = any(w in confirm_lower for w in ["nein", "no", "abbrechen", "cancel", "negative"])

            if not confirmed or denied_words:
                agi.stream_file("voiceadmin/cancelled")
                log_call(caller_id, username, role, command_text, code, confidence, "cancelled", None)
                agi.set_variable("COMMAND_RESULT", "cancelled")
                return

        # Execute the command
        agi.verbose(f"Executing: {protocol['command']}")
        logging.info("EXECUTING: user=%s code=%s command='%s'", username, code, protocol["command"])
        agi.stream_file("voiceadmin/executing")

        success, output = execute_command(protocol["command"])
        result = "success" if success else "failed"
        logging.info("Execution result: %s output=%s", result, output[:200])

        if success:
            agi.stream_file("voiceadmin/execution-success")
        else:
            agi.stream_file("voiceadmin/execution-failed")

        log_call(caller_id, username, role, command_text, code, confidence, result, protocol["command"])
        agi.set_variable("COMMAND_RESULT", "executed")
        return

    agi.set_variable("COMMAND_RESULT", "failed")


if __name__ == "__main__":
    main()
