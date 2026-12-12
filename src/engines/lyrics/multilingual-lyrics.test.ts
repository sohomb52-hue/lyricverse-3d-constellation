import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePlainLyrics } from './InternalLyricAlignmentEngine'
import { detectLyricsLanguage } from './LyricsLanguageDetector'
import { parseLrc } from './LyricParser'
import { estimateMultilingualWordWeight, tokenizeLyricLine } from './MultilingualWordTokenizer'
import { computeStanzas } from './WordStarEngine'

const HINDI_LRC = `[ti:Hindi Test]
[00:00.00]तेरी आँखों में एक सपना है
[00:04.00]जो मुझे हर रात बुलाता है`

const BENGALI_LRC = `[ti:Bengali Test]
[00:00.00]তুমি আকাশের ওই চাঁদ
[00:04.00]আমি তোমার অপেক্ষায়`

const SPANISH_ACCENTED_LRC = `[ti:Spanish Test]
[00:00.00]Cuando miro hacia el cielo
[00:04.00]encuentro mi corazón`

const SPANISH_UNACCENTED_LRC = `[00:00.00]Cuando miro hacia el cielo
[00:04.00]siempre encuentro mi corazon en la noche`

const JAPANESE_LRC = `[ti:Japanese Test]
[00:00.00]君の声が聞こえる
[00:04.00]夜空の向こうまで`

const ENGLISH_LRC = `[ti:English Baseline]
[00:00.00]Across the silent universe
[00:04.00]we find our way home
[00:08.00]tonight`

test('detects Hindi, Bengali, Spanish, Japanese, and English independently of title', () => {
  const hi = detectLyricsLanguage(HINDI_LRC)
  assert.equal(hi.language, 'hi')
  assert.equal(hi.script, 'devanagari')
  assert.ok(hi.confidence >= 0.85)
  assert.equal(hi.isMultilingual, false)

  const bn = detectLyricsLanguage(BENGALI_LRC)
  assert.equal(bn.language, 'bn')
  assert.equal(bn.script, 'bengali')
  assert.ok(bn.confidence >= 0.85)

  const esAcc = detectLyricsLanguage(SPANISH_ACCENTED_LRC)
  assert.equal(esAcc.language, 'es')
  assert.equal(esAcc.script, 'latin')
  assert.ok(esAcc.confidence >= 0.7)

  const esPlain = detectLyricsLanguage(SPANISH_UNACCENTED_LRC)
  assert.equal(esPlain.language, 'es')
  assert.ok(esPlain.confidence >= 0.65)

  const ja = detectLyricsLanguage(JAPANESE_LRC)
  assert.equal(ja.language, 'ja')
  assert.equal(ja.script, 'japanese')
  assert.ok(ja.confidence >= 0.85)

  const en = detectLyricsLanguage(ENGLISH_LRC)
  assert.equal(en.language, 'en')
  assert.equal(en.script, 'latin')
  assert.ok(en.confidence >= 0.75)

  // English song titled "Hola" should NOT be misclassified as Spanish since title tags are excluded
  const enWithSpanishTitle = detectLyricsLanguage(`[ti:Corazon]\n[ar:Amigo]\n[00:00.00]We walk through the night and find our light`)
  assert.equal(enWithSpanishTitle.language, 'en')
})

test('handles Hindi combining marks, matras, conjuncts, numerals, and Hindi-English code-switching', () => {
  const song = parseLrc(`[offset:-250]\n${HINDI_LRC}\n[00:08.00]१२३ सपने और starlight।`)
  assert.equal(song.languageDetection?.language, 'hi')
  assert.equal(song.languageDetection?.isMultilingual, true)
  // Negative offset -250ms shifts timestamps +0.25s later
  assert.equal(song.lines[0].start, 0.25)
  assert.equal(song.lines[1].start, 4.25)

  const wordTexts = song.words.map((w) => w.text)
  assert.ok(wordTexts.includes('आँखों'))
  assert.ok(wordTexts.includes('तेरी'))
  assert.ok(wordTexts.includes('१२३'))
  assert.ok(wordTexts.includes('starlight।') || wordTexts.includes('starlight'))
  // Preserve NFC UTF-8 characters without ASCII folding or replacement
  assert.ok(song.words.every((w) => !w.text.includes('?')))
})

test('preserves Bengali conjuncts, vowel signs, numerals, and mixed Bengali-English lines', () => {
  const song = parseLrc(`${BENGALI_LRC}\n[00:08.00]১০০ তারা ও sky`)
  assert.equal(song.languageDetection?.language, 'bn')
  assert.equal(song.languageDetection?.isMultilingual, true)
  const wordTexts = song.words.map((w) => w.text)
  assert.deepEqual(wordTexts.slice(0, 7), ['তুমি', 'আকাশের', 'ওই', 'চাঁদ', 'আমি', 'তোমার', 'অপেক্ষায়'])
  assert.ok(wordTexts.includes('১০০'))
  assert.ok(wordTexts.includes('sky'))
})

test('preserves Spanish accents, ñ, contractions del/al, and inverted punctuation ¿ ¡', () => {
  const spanishPunctLrc = `[00:00.00]¡Qué noche del alma!\n[00:04.00]¿Dónde está mi corazón al fin?`
  const song = parseLrc(spanishPunctLrc)
  assert.equal(song.languageDetection?.language, 'es')
  const texts = song.words.map((w) => w.text)
  assert.deepEqual(texts, ['¡Qué', 'noche', 'del', 'alma!', '¿Dónde', 'está', 'mi', 'corazón', 'al', 'fin?'])
})

test('segments Japanese text morphologically without splitting words into single characters', () => {
  const song = parseLrc(JAPANESE_LRC)
  assert.equal(song.languageDetection?.language, 'ja')
  const line1Words = song.words.filter((w) => w.lineIndex === 0).map((w) => w.text)
  const line2Words = song.words.filter((w) => w.lineIndex === 1).map((w) => w.text)

  assert.deepEqual(line1Words, ['君', 'の', '声', 'が', '聞こえる'])
  assert.deepEqual(line2Words, ['夜空', 'の', '向こう', 'まで'])

  // Ensure phrase tokens are weighted longer than particles so timings aren't equal-duration rapid ticks
  const noParticle = song.words.find((w) => w.text === 'の')!
  const kikoeru = song.words.find((w) => w.text === '聞こえる')!
  assert.ok(kikoeru.end - kikoeru.start > noParticle.end - noParticle.start)

  // Honest approximate timing indicator retained for line-timed LRC
  assert.equal(song.timing, 'estimated')
  assert.equal(song.timingMethod, 'lrc-line')

  // Full-width Japanese quotation marks & mixed Japanese-English preservation
  const mixedJa = tokenizeLyricLine('「ありがとう、starlight！」', 'ja')
  assert.deepEqual(mixedJa.tokens, ['「ありがとう、', 'starlight！」'])
  assert.ok(estimateMultilingualWordWeight('聞こえる', 'ja') > estimateMultilingualWordWeight('の', 'ja'))
})

test('supports mixed-language lines, manual overrides, uncertain fallback, and instrumental gaps', () => {
  const mixedLrc = `[00:00.00]Cuando miro the sky\n[00:03.00]夜空のstarlightまで\n[00:06.00]\n[00:12.00]तेरी light में`
  const song = parseLrc(mixedLrc)
  assert.equal(song.languageDetection?.isMultilingual, true)
  // Instrumental break marker at [00:06.00] bounds line 2 well before [00:12.00]
  assert.ok(song.lines[1].end <= 6.05)
  assert.ok(song.lines[2].start >= 12.0)

  const lineTokens = song.words.filter((w) => w.lineIndex === 1).map((w) => w.text)
  assert.deepEqual(lineTokens, ['夜空', 'の', 'starlight', 'まで'])

  // Manual override forces language cleanly
  const forcedEs = parseLrc('[00:00.00]Hola mundo', { languageOverride: 'es' })
  assert.equal(forcedEs.languageDetection?.language, 'es')
  assert.equal(forcedEs.languageDetection?.overrideApplied, true)

  // Low-confidence / unknown script text is never discarded or turned into '?'
  const cyrillicOrNumbers = parseLrc('[00:00.00]Привет мир 123')
  assert.equal(cyrillicOrNumbers.languageDetection?.uncertain, true)
  assert.equal(cyrillicOrNumbers.languageDetection?.manualSelectionRecommended, true)
  assert.deepEqual(
    cyrillicOrNumbers.words.map((w) => w.text),
    ['Привет', 'мир', '123'],
  )

  // Plain-text fallback tokenizer & stanza grouping continue working cleanly
  const plainJa = parsePlainLyrics('君の声が聞こえる\n夜空の向こうまで')
  assert.equal(plainJa.length, 9)
  assert.ok(computeStanzas(song).length >= 2)
})
