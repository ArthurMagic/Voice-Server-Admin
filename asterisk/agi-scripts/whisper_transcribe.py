#!/usr/bin/env python3
"""
VoiceAdmin - Whisper Speech-to-Text Module
Local transcription using OpenAI Whisper (no cloud dependency).

Install:
    pip install openai-whisper
    # For GPU acceleration (optional):
    pip install openai-whisper torch torchvision torchaudio

Usage:
    from whisper_transcribe import transcribe_audio
    text, confidence = transcribe_audio("/path/to/audio.wav")
"""

import os
import logging
from typing import Tuple

# Model to use: tiny, base, small, medium, large
# Recommended for German: medium or large for best accuracy
WHISPER_MODEL = os.environ.get("VOICEADMIN_WHISPER_MODEL", "medium")
WHISPER_LANGUAGE = os.environ.get("VOICEADMIN_WHISPER_LANGUAGE", "de")
WHISPER_DEVICE = os.environ.get("VOICEADMIN_WHISPER_DEVICE", "cpu")

_model = None


def _load_model():
    """Lazy-load Whisper model (cached after first load)."""
    global _model
    if _model is None:
        import whisper  # type: ignore
        logging.info("Loading Whisper model '%s' on %s...", WHISPER_MODEL, WHISPER_DEVICE)
        _model = whisper.load_model(WHISPER_MODEL, device=WHISPER_DEVICE)
        logging.info("Whisper model loaded.")
    return _model


def transcribe_audio(wav_path: str) -> Tuple[str, float]:
    """
    Transcribe a WAV file using Whisper.

    Args:
        wav_path: Path to the WAV audio file

    Returns:
        Tuple of (transcribed_text, confidence_score)
        confidence_score is 0.0–1.0 (derived from avg log-prob)
    """
    if not os.path.exists(wav_path):
        logging.error("Audio file not found: %s", wav_path)
        return "", 0.0

    try:
        model = _load_model()
        result = model.transcribe(
            wav_path,
            language=WHISPER_LANGUAGE,
            task="transcribe",
            fp16=False,  # Use fp32 for CPU compatibility
            verbose=False,
        )

        text = result.get("text", "").strip()
        segments = result.get("segments", [])

        # Calculate average log-probability as confidence proxy
        if segments:
            avg_logprob = sum(s.get("avg_logprob", -1.0) for s in segments) / len(segments)
            # Convert log-prob (-inf to 0) to 0–1 confidence
            # Typical values: -0.2 (good) to -1.0 (poor)
            confidence = max(0.0, min(1.0, 1.0 + avg_logprob))
        else:
            confidence = 0.5 if text else 0.0

        logging.debug("Transcribed: '%s' (confidence=%.2f)", text, confidence)
        return text, confidence

    except Exception as exc:
        logging.error("Whisper transcription error: %s", exc)
        return "", 0.0


def preload_model() -> None:
    """Preload Whisper model at startup to avoid first-call latency."""
    _load_model()


if __name__ == "__main__":
    import sys
    if len(sys.argv) < 2:
        print("Usage: whisper_transcribe.py <path/to/audio.wav>")
        sys.exit(1)
    logging.basicConfig(level=logging.INFO)
    text, conf = transcribe_audio(sys.argv[1])
    print(f"Text:       {text}")
    print(f"Confidence: {conf:.2%}")
