import test from 'node:test'
import assert from 'node:assert/strict'
import { CosmicEventTracker } from '../../../lib/lyricverse/constellation/events'
import { parseYouTubeUrl } from '../../../lib/lyricverse/youtube-url'
import { ConstellationConnectionEngine } from './ConstellationConnectionEngine'
import { CONSTELLATION_MODES, computeConstellationLayout } from './ConstellationLayoutEngine'
import { LyricEngine } from './LyricEngine'
import { LrcParseError, parseLrc } from './LyricParser'
import { STATE_GLOW, STATE_LABEL, WORD_STATE_STRIDE, WordStarEngine, latestStartedWordIndexAt, sampleWordWindowState } from './WordStarEngine'

const SAMPLE_LRC = `[ti:LYRICVERSE TEST]
[ar:Demo Artist]
[00:00.00]Across the silent universe
[00:04.00]we find our way home
[00:08.00]tonight`

test('parses sample LRC metadata, timestamps, words, and honest estimated timing status', () => {
  const song = parseLrc(SAMPLE_LRC, { origin: 'youtube' })
  assert.equal(song.title, 'LYRICVERSE TEST')
  assert.equal(song.artist, 'Demo Artist')
  assert.equal(song.lines.length, 3)
  assert.equal(song.words.length, 10)
  assert.deepEqual(
    song.words.map((w) => w.text),
    ['Across', 'the', 'silent', 'universe', 'we', 'find', 'our', 'way', 'home', 'tonight'],
  )
  assert.equal(song.timing, 'estimated')
  assert.equal(song.timingMethod, 'lrc-line')
  assert.equal(song.discoveryState, 'LINE_TIMING')
  assert.equal(song.timestampType, 'line')
  assert.ok(song.words[0].start >= 0 && song.words[0].start < 0.1)
  assert.ok(song.words[4].start >= 4.0 && song.words[4].start < 4.2)
  assert.ok(song.words[9].start >= 8.0 && song.words[9].start < 8.2)
})

test('parses [al:], [by:], [offset:], multiple timestamps per line, empty lines, and duplicate timestamps', () => {
  const multi = `[ti:Multi Stamp]
[ar:Tester]
[al:Cosmos]
[by:Author]
[offset:-500]

[00:10.00][00:30.00]Chorus repeats!
[00:10.00]Duplicate timestamp line
[99:99.00]Ignored bad timestamp`

  const song = parseLrc(multi)
  assert.equal(song.title, 'Multi Stamp')
  assert.equal(song.artist, 'Tester')
  // Negative 500ms offset shifts timestamps +0.5s later
  assert.equal(song.lines[0].start, 10.5)
  assert.equal(song.lines[1].start, 10.5)
  assert.equal(song.lines[2].start, 30.5)
  assert.equal(song.lines[0].text, 'Chorus repeats!')
  assert.equal(song.failedWordCount, 1)
})

test('parses Enhanced LRC <mm:ss.xx> as exact word timing and preserves punctuation', () => {
  const enhanced = `[00:01.00]<00:01.00>Some<00:01.25>where, <00:01.60>over!`
  const song = parseLrc(enhanced)
  assert.equal(song.timing, 'authored')
  assert.equal(song.timingMethod, 'lrc-word')
  assert.equal(song.discoveryState, 'WORD_TIMING')
  assert.deepEqual(
    song.words.map((w) => w.text),
    ['Somewhere,', 'over!'],
  )
})

test('rejects invalid or un-timestamped LRC content cleanly', () => {
  assert.throws(() => parseLrc('   '), LrcParseError)
  assert.throws(() => parseLrc('Just plain text without timestamps'), LrcParseError)
  assert.throws(() => parseLrc('[99:99.00] Invalid seconds'), LrcParseError)
})

test('validates YouTube URL formats and rejects malformed/non-YouTube URLs', () => {
  const watch = parseYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  assert.equal(watch.valid, true)
  assert.equal(watch.videoId, 'dQw4w9WgXcQ')

  const short = parseYouTubeUrl('https://youtu.be/dQw4w9WgXcQ?t=12')
  assert.equal(short.valid, true)
  assert.equal(short.videoId, 'dQw4w9WgXcQ')

  const embed = parseYouTubeUrl('https://www.youtube.com/embed/dQw4w9WgXcQ')
  assert.equal(embed.valid, true)
  assert.equal(embed.videoId, 'dQw4w9WgXcQ')

  assert.equal(parseYouTubeUrl('not a url').valid, false)
  assert.equal(parseYouTubeUrl('https://example.com/watch?v=dQw4w9WgXcQ').valid, false)
  assert.equal(parseYouTubeUrl('https://www.youtube.com/watch?v=short').valid, false)
})

test('synchronizes word progression, sequential connections, and seek forward/backward', () => {
  const song = parseLrc(SAMPLE_LRC, { origin: 'youtube' })
  const pairs = new Uint32Array((song.words.length - 1) * 2)
  for (let i = 0; i < song.words.length - 1; i++) {
    pairs[i * 2] = i
    pairs[i * 2 + 1] = i + 1
  }
  const conn = new ConstellationConnectionEngine()
  conn.setData(song.words, pairs)

  const tracker = new CosmicEventTracker(song)
  const atStart = tracker.poll(0.05)
  assert.ok(atStart.some((e) => e.kind === 'word-start' && e.index === 0))

  // Seek forward to line 3 ("tonight" at t=8.0s)
  const idxAtEnd = latestStartedWordIndexAt(song.words, 8.2)
  assert.equal(idxAtEnd, 9)
  const evalEnd = conn.evaluateAt(8.2)
  assert.equal(evalEnd.completedConnectionCount, 9)

  // Seek backward to line 1 (t=0.5s)
  const idxBack = latestStartedWordIndexAt(song.words, 0.5)
  assert.ok(idxBack >= 0 && idxBack <= 3)
  const evalBack = conn.evaluateAt(0.5)
  assert.ok(evalBack.completedConnectionCount < 4)
})

test('computes normalized single-page 2D layout within viewport bounds across all modes', () => {
  const song = parseLrc(SAMPLE_LRC, { origin: 'youtube' })
  const layout = computeConstellationLayout(song)
  for (const mode of CONSTELLATION_MODES) {
    const coords = layout.targets[mode]
    for (let i = 0; i < song.words.length; i++) {
      const x = coords[i * 3]
      const y = coords[i * 3 + 1]
      const z = coords[i * 3 + 2]
      assert.equal(z, 0, `${mode} star ${i} must lie flat in 2D z=0`)
      assert.ok(Math.abs(x) <= 0.8401, `${mode} x=${x} out of bounds`)
      assert.ok(Math.abs(y) <= 0.6801, `${mode} y=${y} out of bounds`)
    }
  }
})

test('keeps starSize compact and clears completed stanzas completely to 0 opacity', () => {
  // Multi-stanza LRC separated by > 2s musical gaps so stanza boundaries split deterministically
  const multiStanza = `[00:00.00]Across the silent universe
[00:02.00]drifting home
[00:06.00]Next stanza rises bright`
  const song = parseLrc(multiStanza)
  const engine = new LyricEngine()
  engine.setSong(song)

  // At t=0.5s inside stanza 0: word 0 visible, compact starSize <= 0.25
  const early = engine.evaluateAt(0.5)
  assert.ok(early.visibleStars.length >= 1)
  for (const star of early.visibleStars) {
    assert.ok(star.starSize <= 0.25, `expected pinpoint starSize <= 0.25, got ${star.starSize}`)
  }

  // At t=6.4s inside stanza 1: previous stanza 0 stars must be strictly 0 opacity / omitted
  const later = engine.evaluateAt(6.4)
  assert.ok(later.visibleStars.every((s) => s.stanzaIndex === 1))
  const starEngine = new WordStarEngine()
  starEngine.setSong(song, computeConstellationLayout(song).targets.organic)
  const stanzas = starEngine.getStanzas()
  assert.equal(stanzas.length, 2)

  const scratch = new Float32Array(WORD_STATE_STRIDE)
  sampleWordWindowState(song.words, 0, latestStartedWordIndexAt(song.words, 6.4), 6.4, scratch, 0, stanzas[1])
  assert.equal(scratch[STATE_LABEL], 0)
  assert.equal(scratch[STATE_GLOW], 0)

  // Seeking back to stanza 0 restores stanza 0 stars immediately
  const rewound = engine.evaluateAt(0.5)
  assert.ok(rewound.visibleStars.some((s) => s.stanzaIndex === 0))
})

