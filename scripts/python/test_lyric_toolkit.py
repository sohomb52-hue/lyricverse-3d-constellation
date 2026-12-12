#!/usr/bin/env python3
import json
import unittest
from pathlib import Path

from lyric_toolkit import (
    convert_vtt_to_lrc,
    detect_script_and_language,
    parse_and_validate_lrc,
    validate_corpus_file,
)


ROOT_DIR = Path(__file__).resolve().parents[2]
CORPUS_PATH = ROOT_DIR / "src" / "assets" / "multilingual-sample-corpus.json"


class TestVesperaLyricToolkit(unittest.TestCase):
    def test_validates_shared_multilingual_corpus(self):
        summary = validate_corpus_file(CORPUS_PATH)
        self.assertEqual(summary["project"], "VESPERA")
        self.assertTrue(summary["allPassed"], f"Unexpected corpus mismatch: {summary}")

    def test_preserves_unicode_nfc_and_detects_hindi_bengali_japanese_spanish(self):
        cases = [
            ("चाँदनी रात में तारे", "hi"),
            ("রাতের আকাশে আলোর গান", "bn"),
            ("¿Dónde brilla tu corazón?", "es"),
            ("夜空に光る星の声", "ja"),
            ("Across the silent universe tonight", "en"),
        ]
        for text, expected_lang in cases:
            lang, _script, _multi = detect_script_and_language(text)
            self.assertEqual(lang, expected_lang, f"Failed for {text!r}")

    def test_rejects_malformed_or_out_of_range_lrc_timestamps(self):
        bad_lrc = "[00:75.00]Invalid seconds\n"
        report = parse_and_validate_lrc(bad_lrc)
        self.assertFalse(report.valid)
        self.assertTrue(any("seconds >= 60" in err for err in report.errors))

    def test_converts_webvtt_from_shared_corpus_to_lrc(self):
        corpus = json.loads(CORPUS_PATH.read_text(encoding="utf-8"))
        lrc = convert_vtt_to_lrc(corpus["sampleWebVtt"])
        self.assertIn("[00:01.00]Across the silent sky", lrc)
        self.assertIn("[00:05.00]夜空に光る星の声", lrc)


if __name__ == "__main__":
    unittest.main()
