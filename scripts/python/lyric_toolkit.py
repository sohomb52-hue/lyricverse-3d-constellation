#!/usr/bin/env python3
"""
VESPERA Offline Multilingual Lyric Toolkit (Python 3.11+ standard library only).

Provides standalone CLI & programmatic utilities for:
- Unicode NFC-safe LRC parsing, metadata extraction, and timestamp validation
- Script/language identification for English, Hindi (Devanagari), Bengali (বাংলা),
  Spanish (Español), and Japanese (日本語)
- WebVTT-to-LRC conversion compatible with VESPERA JSON track payloads

This module runs completely independently from the browser and Next.js runtime.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

METADATA_RE = re.compile(r"^\[(ti|ar|al|by|length|offset|re|ve):([^\]]*)\]$", re.IGNORECASE)
LINE_TS_RE = re.compile(r"\[(\d{1,3}):(\d{1,2})(?:[.,:](\d{1,3}))?\]")
WORD_TS_RE = re.compile(r"<(\d{1,3}):(\d{1,2})(?:[.,:](\d{1,3}))?>")
VTT_TIMING_RE = re.compile(
    r"^\s*((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{3})\s+-->\s+((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{3})"
)

SPANISH_INDICATORS = set("áéíóúüñ¿¡ÁÉÍÓÚÜÑ")
SPANISH_WORDS = {
    "que", "qué", "cuando", "cuándo", "donde", "dónde", "como", "cómo",
    "del", "al", "el", "la", "los", "las", "corazón", "corazon",
    "noche", "universo", "canción", "cancion", "siempre", "contigo",
}


@dataclass
class LrcCue:
    index: int
    start_sec: float
    text: str
    raw_tags: int = 1


@dataclass
class LrcValidationReport:
    valid: bool
    title: str
    artist: str
    album: str
    offset_ms: int
    language: str
    script: str
    multilingual: bool
    line_count: int
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    cues: list[LrcCue] = field(default_factory=list)


def _timestamp_to_seconds(mins_s: str, secs_s: str, frac_s: str | None) -> float:
    mins = int(mins_s)
    secs = int(secs_s)
    if not frac_s:
        return round(mins * 60 + secs, 3)
    if len(frac_s) == 1:
        frac = int(frac_s) / 10.0
    elif len(frac_s) == 2:
        frac = int(frac_s) / 100.0
    else:
        frac = int(frac_s[:3]) / 1000.0
    return round(mins * 60 + secs + frac, 3)


def _vtt_time_to_seconds(raw: str) -> float:
    parts = raw.strip().replace(",", ".").split(":")
    if len(parts) == 3:
        hours, mins, secs = int(parts[0]), int(parts[1]), float(parts[2])
    else:
        hours, mins, secs = 0, int(parts[0]), float(parts[1])
    return round(hours * 3600 + mins * 60 + secs, 3)


def format_lrc_timestamp(seconds: float) -> str:
    clamped = max(0.0, float(seconds))
    mins = int(clamped // 60)
    rem = clamped - mins * 60
    return f"[{mins:02d}:{rem:05.2f}]"


def detect_script_and_language(text: str) -> tuple[str, str, bool]:
    """Identify primary language & script using Unicode ranges without external APIs."""
    normalized = unicodedata.normalize("NFC", text or "")
    stripped = LINE_TS_RE.sub("", WORD_TS_RE.sub("", normalized))

    counts = {
        "devanagari": 0,
        "bengali": 0,
        "japanese": 0,
        "latin": 0,
    }
    spanish_hits = 0

    for ch in stripped:
        cp = ord(ch)
        if 0x0900 <= cp <= 0x097F or 0xA8E0 <= cp <= 0xA8FF:
            counts["devanagari"] += 1
        elif 0x0980 <= cp <= 0x09FF:
            counts["bengali"] += 1
        elif (
            0x3040 <= cp <= 0x309F
            or 0x30A0 <= cp <= 0x30FF
            or 0x4E00 <= cp <= 0x9FFF
            or 0x3400 <= cp <= 0x4DBF
        ):
            counts["japanese"] += 1
        elif ch.isalpha():
            counts["latin"] += 1
            if ch in SPANISH_INDICATORS:
                spanish_hits += 3

    if not any(counts.values()):
        return "unknown", "unknown", False

    if counts["latin"] > 0:
        tokens = re.findall(r"[\wáéíóúüñ]+", stripped.lower())
        spanish_hits += sum(1 for tok in tokens if tok in SPANISH_WORDS)

    active_scripts = [name for name, cnt in counts.items() if cnt >= 2]
    multilingual = len(active_scripts) > 1

    dominant_script = max(counts, key=lambda k: counts[k])
    if dominant_script == "devanagari":
        lang = "hi"
    elif dominant_script == "bengali":
        lang = "bn"
    elif dominant_script == "japanese":
        lang = "ja"
    else:
        lang = "es" if spanish_hits >= 2 else "en"

    script = "mixed" if multilingual else dominant_script
    return lang, script, multilingual


def parse_and_validate_lrc(raw_lrc: str) -> LrcValidationReport:
    """Parse UTF-8 LRC lyrics with NFC normalization and validate timestamp ordering."""
    normalized = unicodedata.normalize("NFC", raw_lrc or "")
    title = ""
    artist = ""
    album = ""
    offset_ms = 0
    errors: list[str] = []
    warnings: list[str] = []
    cues: list[LrcCue] = []
    lyric_texts: list[str] = []

    for lineno, raw_line in enumerate(normalized.splitlines(), start=1):
        line = raw_line.strip()
        if not line:
            continue
        meta_match = METADATA_RE.match(line)
        if meta_match:
            key = meta_match.group(1).lower()
            val = meta_match.group(2).strip()
            if key == "ti":
                title = val
            elif key == "ar":
                artist = val
            elif key == "al":
                album = val
            elif key == "offset":
                try:
                    offset_ms = int(val)
                except ValueError:
                    warnings.append(f"Line {lineno}: invalid [offset:] value {val!r}")
            continue

        matches = list(LINE_TS_RE.finditer(line))
        if not matches:
            warnings.append(f"Line {lineno}: untimed lyric line ignored in strict LRC count")
            continue

        cleaned_text = WORD_TS_RE.sub("", LINE_TS_RE.sub("", line)).strip()
        if cleaned_text:
            lyric_texts.append(cleaned_text)

        for match in matches:
            mins_s, secs_s, frac_s = match.group(1), match.group(2), match.group(3)
            if int(secs_s) >= 60:
                errors.append(f"Line {lineno}: seconds >= 60 in timestamp [{mins_s}:{secs_s}]")
                continue
            start_sec = round(_timestamp_to_seconds(mins_s, secs_s, frac_s) + offset_ms / 1000.0, 3)
            if start_sec < 0:
                errors.append(f"Line {lineno}: timestamp becomes negative after offset ({start_sec}s)")
                start_sec = 0.0
            cues.append(LrcCue(index=len(cues), start_sec=start_sec, text=cleaned_text, raw_tags=len(matches)))

    cues.sort(key=lambda c: c.start_sec)
    for idx, cue in enumerate(cues):
        cue.index = idx

    if not cues:
        errors.append("No valid [mm:ss.xx] LRC timestamps found.")

    lang, script, multilingual = detect_script_and_language("\n".join(lyric_texts))
    return LrcValidationReport(
        valid=len(errors) == 0 and len(cues) > 0,
        title=title,
        artist=artist,
        album=album,
        offset_ms=offset_ms,
        language=lang,
        script=script,
        multilingual=multilingual,
        line_count=len(cues),
        errors=errors,
        warnings=warnings,
        cues=cues,
    )


def convert_vtt_to_lrc(vtt_text: str) -> str:
    """Convert official WebVTT captions into clean UTF-8 LRC lines."""
    normalized = unicodedata.normalize("NFC", vtt_text or "").replace("\r", "")
    blocks = re.split(r"\n{2,}", normalized)
    lrc_lines: list[str] = []

    for block in blocks:
        lines = [ln.strip() for ln in block.split("\n") if ln.strip()]
        if not lines or lines[0].startswith(("WEBVTT", "NOTE")):
            continue
        timing_idx = next((i for i, ln in enumerate(lines) if "-->" in ln), -1)
        if timing_idx < 0:
            continue
        match = VTT_TIMING_RE.match(lines[timing_idx])
        if not match:
            continue
        start_sec = _vtt_time_to_seconds(match.group(1))
        payload = re.sub(r"<[^>]+>", "", " ".join(lines[timing_idx + 1 :]))
        payload = re.sub(r"\s+", " ", payload).strip()
        if payload:
            lrc_lines.append(f"{format_lrc_timestamp(start_sec)}{payload}")

    return "\n".join(lrc_lines)


def validate_corpus_file(path: Path) -> dict[str, Any]:
    data = json.loads(path.read_text(encoding="utf-8"))
    results = []
    for item in data.get("samples", []):
        report = parse_and_validate_lrc(item["lrc"])
        results.append(
            {
                "id": item["id"],
                "expectedLanguage": item["language"],
                "detectedLanguage": report.language,
                "valid": report.valid,
                "lineCount": report.line_count,
                "matchesExpected": report.valid and report.language == item["language"],
            }
        )
    return {
        "schemaVersion": data.get("schemaVersion"),
        "project": data.get("project"),
        "allPassed": all(r["matchesExpected"] for r in results),
        "results": results,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="VESPERA offline multilingual LRC & VTT toolkit")
    parser.add_argument("--validate-lrc", type=Path, help="Validate an LRC file")
    parser.add_argument("--vtt-to-lrc", type=Path, help="Convert a WebVTT file to LRC")
    parser.add_argument("--validate-corpus", type=Path, help="Validate JSON multilingual corpus")
    parser.add_argument("--json", action="store_true", help="Emit JSON output")
    args = parser.parse_args(argv)

    if args.validate_corpus:
        summary = validate_corpus_file(args.validate_corpus)
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        return 0 if summary["allPassed"] else 1

    if args.validate_lrc:
        report = parse_and_validate_lrc(args.validate_lrc.read_text(encoding="utf-8"))
        if args.json:
            print(json.dumps(asdict(report), ensure_ascii=False, indent=2))
        else:
            print(
                f"valid={report.valid} lang={report.language} script={report.script} lines={report.line_count}"
            )
        return 0 if report.valid else 1

    if args.vtt_to_lrc:
        converted = convert_vtt_to_lrc(args.vtt_to_lrc.read_text(encoding="utf-8"))
        print(converted)
        return 0

    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
