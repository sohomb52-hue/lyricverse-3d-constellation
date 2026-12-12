#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "=== 1. Verifying pure ES6+ JavaScript modules natively in Node.js ==="
node --input-type=module <<'EOF'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseWebVttCuesCore } from './lib/lyricverse/vtt-core.js'
import { clampPlaybackRate, clampVolume, clampSeekSeconds, sanitizePlaybackTime } from './lib/lyricverse/playback/audio-clamp.js'
import { findActiveCueIndex, findNextCueIndex } from './src/engines/lyrics/lrc-timeline-math.js'

const corpus = JSON.parse(readFileSync('./src/assets/multilingual-sample-corpus.json', 'utf8'))
const vtt = parseWebVttCuesCore(corpus.sampleWebVtt)
assert.equal(vtt.lineCues.length, 2)
assert.equal(vtt.wordCues.length, 4)
assert.equal(vtt.lineCues[1].text, '夜空に光る星の声')

assert.equal(clampVolume(1.5), 1)
assert.equal(clampVolume(-0.2), 0)
assert.equal(clampPlaybackRate(3), 2)
assert.equal(clampPlaybackRate(0.1), 0.5)
assert.equal(clampSeekSeconds(999, 120), 120)
assert.equal(sanitizePlaybackTime(Number.NaN), 0)

const cues = [
  { start: 1, end: 3 },
  { start: 3, end: 6 },
  { start: 8, end: 10 },
]
assert.equal(findActiveCueIndex(cues, 0.5), -1)
assert.equal(findActiveCueIndex(cues, 3), 1)
assert.equal(findNextCueIndex(cues, 6.5), 2)
console.log('Pure ES6+ JS module checks passed.')
EOF

echo "=== 2. Verifying Python 3 offline LRC / Unicode / WebVTT toolkit ==="
python3 -m unittest discover -s scripts/python -p "test_*.py" -v
python3 scripts/python/lyric_toolkit.py --validate-corpus src/assets/multilingual-sample-corpus.json >/dev/null
echo "Python corpus validation passed."

echo "=== 3. Checking SQL schema files ==="
grep -q "CREATE TABLE IF NOT EXISTS users" src/db/sql/vespera_schema.sql
grep -q "CREATE TABLE IF NOT EXISTS saved_tracks" src/db/sql/vespera_schema.sql
grep -q "CREATE TABLE IF NOT EXISTS user_preferences" src/db/sql/vespera_schema.sql
grep -q "ON CONFLICT (user_id) DO UPDATE" src/db/sql/library_queries.sql
echo "SQL schema & query checks passed."

echo "=== 4. Running TypeScript check & full JS/TS engine test suite ==="
npx tsc --noEmit
npx tsx --test \
  src/engines/lyrics/lrc-and-sync.test.ts \
  src/engines/lyrics/multilingual-lyrics.test.ts \
  lib/lyricverse/playback/youtube-player-manager.test.ts

echo "All multi-language stack verifications passed."
