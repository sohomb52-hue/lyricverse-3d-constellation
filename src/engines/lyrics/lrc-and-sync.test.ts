import test from 'node:test'
import assert from 'node:assert/strict'
import { CosmicEventTracker } from '../../../lib/lyricverse/constellation/events'
import { parseYouTubeUrl } from '../../../lib/lyricverse/youtube-url'
import { ConstellationConnectionEngine } from './ConstellationConnectionEngine'
import { LrcParseError, parseLrc } from './LyricParser'
import { latestStartedWordIndexAt } from './WordStarEngine'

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
