import type { LyricWord, Song, WordRecord } from './types'

export const WORD_STATE_STRIDE = 4

export const STATE_LABEL = 0
export const STATE_GLOW = 1
export const STATE_HALO = 2
export const STATE_SETTLED = 3

export const VISIBLE_WORD_WINDOW = 6
export const STANZA_EXIT_SECONDS = 0.35

const IGNITE_LEAD_SECONDS = 0.025
const APPEAR_SECONDS = 0.12
const HALO_ATTACK = 0.04
const HALO_RELEASE = 0.34
const MAX_STANZA_LINES = 2
const MAX_STANZA_WORDS = 14
const MAX_STANZA_CHARS = 68
const STANZA_PAUSE_GAP_SEC = 1.8

export interface WordStar {
  id: number
  index: number
  text: string
  startTime: number
  endTime: number
  lineId: number
  stanzaIndex: number
  confidence: number
  position: [number, number, number]
  glowIntensity: number
  starSize: number
  appearance: number
  prevWordId: number | null
}

export interface StanzaWindow {
  index: number
  lineStart: number
  lineEnd: number
  wordStart: number
  wordEnd: number
  startTime: number
  endTime: number
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

export function latestStartedWordIndexAt(words: readonly WordRecord[], time: number): number {
  let latest = -1
  for (let i = 0; i < words.length; i++) {
    if (time >= words[i].start - IGNITE_LEAD_SECONDS) latest = i
  }
  return latest
}

/**
 * Groups parsed lyric lines into compact 1-2 line stanzas (<= 14 words, <= 68 chars)
 * so only the active phrase appears inside the single-page 2D star-chart and
 * completed phrases vanish completely without drifting off-screen.
 */
export function computeStanzas(song: Song): StanzaWindow[] {
  if (song.words.length === 0) return []

  if (song.lines.length === 0) {
    return [
      {
        index: 0,
        lineStart: 0,
        lineEnd: 0,
        wordStart: 0,
        wordEnd: song.words.length - 1,
        startTime: song.words[0].start,
        endTime: song.words[song.words.length - 1].end,
      },
    ]
  }

  // Build word index spans per lineIndex
  const lineRanges = new Map<number, { startIdx: number; endIdx: number; chars: number }>()
  for (let i = 0; i < song.words.length; i++) {
    const w = song.words[i]
    const existing = lineRanges.get(w.lineIndex)
    if (!existing) {
      lineRanges.set(w.lineIndex, { startIdx: i, endIdx: i, chars: w.text.length })
    } else {
      existing.endIdx = i
      existing.chars += 1 + w.text.length
    }
  }

  const orderedLineIndices = [...lineRanges.keys()].sort((a, b) => a - b)
  const stanzas: StanzaWindow[] = []

  let curLineStart = orderedLineIndices[0]
  let curLineEnd = orderedLineIndices[0]
  let curWordStart = lineRanges.get(curLineStart)!.startIdx
  let curWordEnd = lineRanges.get(curLineStart)!.endIdx
  let curChars = lineRanges.get(curLineStart)!.chars
  let lineCountInStanza = 1

  for (let k = 1; k < orderedLineIndices.length; k++) {
    const lineIdx = orderedLineIndices[k]
    const span = lineRanges.get(lineIdx)!
    const curWordCount = curWordEnd - curWordStart + 1
    const nextWordCount = span.endIdx - span.startIdx + 1
    const prevEnd = song.lines[curLineEnd]?.end ?? song.words[curWordEnd].end
    const nextStart = song.lines[lineIdx]?.start ?? song.words[span.startIdx].start
    const gap = Math.max(0, nextStart - prevEnd)

    const exceedsLines = lineCountInStanza >= MAX_STANZA_LINES
    const exceedsWords = curWordCount + nextWordCount > MAX_STANZA_WORDS
    const exceedsChars = curChars + span.chars > MAX_STANZA_CHARS
    const longSingleLine = curWordCount >= 10 || curChars >= 48
    const hasMusicalGap = gap > STANZA_PAUSE_GAP_SEC

    if (exceedsLines || exceedsWords || exceedsChars || longSingleLine || hasMusicalGap) {
      stanzas.push({
        index: stanzas.length,
        lineStart: curLineStart,
        lineEnd: curLineEnd,
        wordStart: curWordStart,
        wordEnd: curWordEnd,
        startTime: song.words[curWordStart].start,
        endTime: Math.max(
          song.words[curWordEnd].end,
          song.lines[curLineEnd]?.end ?? song.words[curWordEnd].end,
        ),
      })
      curLineStart = lineIdx
      curLineEnd = lineIdx
      curWordStart = span.startIdx
      curWordEnd = span.endIdx
      curChars = span.chars
      lineCountInStanza = 1
    } else {
      curLineEnd = lineIdx
      curWordEnd = span.endIdx
      curChars += 1 + span.chars
      lineCountInStanza += 1
    }
  }

  stanzas.push({
    index: stanzas.length,
    lineStart: curLineStart,
    lineEnd: curLineEnd,
    wordStart: curWordStart,
    wordEnd: curWordEnd,
    startTime: song.words[curWordStart].start,
    endTime: Math.max(
      song.words[curWordEnd].end,
      song.lines[curLineEnd]?.end ?? song.words[curWordEnd].end,
    ),
  })

  return stanzas
}

/**
 * Returns the single stanza active at `time`, or the most recently ended stanza
 * only while it is still dissolving during `STANZA_EXIT_SECONDS` before the next starts.
 */
export function getStanzaWindowAt(stanzas: readonly StanzaWindow[], time: number): StanzaWindow | null {
  if (stanzas.length === 0) return null

  let active: StanzaWindow | null = null
  for (let i = 0; i < stanzas.length; i++) {
    const s = stanzas[i]
    if (time >= s.startTime - IGNITE_LEAD_SECONDS) {
      active = s
    } else {
      break
    }
  }

  if (!active) return null
  if (time >= active.endTime + STANZA_EXIT_SECONDS) {
    return null
  }
  return active
}

/**
 * Returns the active stanza index bounds `[minVisibleIndex..maxVisibleIndex]`
 * so completed phrases clear cleanly instead of accumulating on screen.
 */
export function computeWindowFade(
  words: readonly WordRecord[],
  latestIdx: number,
  time: number,
  stanzas?: readonly StanzaWindow[],
): {
  minVisibleIndex: number
  maxVisibleIndex: number
  stanzaIndex: number
  trailingFade: number
} {
  if (latestIdx < 0 || words.length === 0) {
    return { minVisibleIndex: 0, maxVisibleIndex: -1, stanzaIndex: -1, trailingFade: 0 }
  }

  if (stanzas && stanzas.length > 0) {
    const activeStanza = getStanzaWindowAt(stanzas, time)
    if (!activeStanza) {
      return { minVisibleIndex: 0, maxVisibleIndex: -1, stanzaIndex: -1, trailingFade: 0 }
    }
    const exitFade =
      time > activeStanza.endTime
        ? 1 - smoothstep(activeStanza.endTime, activeStanza.endTime + STANZA_EXIT_SECONDS, time)
        : 1
    return {
      minVisibleIndex: activeStanza.wordStart,
      maxVisibleIndex: Math.min(latestIdx, activeStanza.wordEnd),
      stanzaIndex: activeStanza.index,
      trailingFade: exitFade,
    }
  }

  const minVisibleIndex = Math.max(0, latestIdx - VISIBLE_WORD_WINDOW + 1)
  return {
    minVisibleIndex,
    maxVisibleIndex: latestIdx,
    stanzaIndex: 0,
    trailingFade: 1,
  }
}

/**
 * Samples word visibility strictly scoped to the active stanza (`minVisible..maxVisible`).
 * Completed stanzas drop cleanly to 0 opacity and disappear completely.
 */
export function sampleWordWindowState(
  words: readonly WordRecord[],
  index: number,
  latestIdx: number,
  time: number,
  out: Float32Array,
  offset: number,
  activeStanza?: StanzaWindow | null,
) {
  const word = words[index]
  if (!word || latestIdx < 0 || index > latestIdx) {
    out[offset + STATE_LABEL] = 0
    out[offset + STATE_GLOW] = 0
    out[offset + STATE_HALO] = 0
    out[offset + STATE_SETTLED] = 0
    return
  }

  if (activeStanza !== undefined) {
    if (!activeStanza || index < activeStanza.wordStart || index > activeStanza.wordEnd) {
      out[offset + STATE_LABEL] = 0
      out[offset + STATE_GLOW] = 0
      out[offset + STATE_HALO] = 0
      out[offset + STATE_SETTLED] = 0
      return
    }
  }

  const stanzaExitFade =
    activeStanza && time > activeStanza.endTime
      ? 1 - smoothstep(activeStanza.endTime, activeStanza.endTime + STANZA_EXIT_SECONDS, time)
      : 1

  if (stanzaExitFade <= 0.001) {
    out[offset + STATE_LABEL] = 0
    out[offset + STATE_GLOW] = 0
    out[offset + STATE_HALO] = 0
    out[offset + STATE_SETTLED] = 0
    return
  }

  const { start, end } = word
  const appear = smoothstep(start - IGNITE_LEAD_SECONDS, start - IGNITE_LEAD_SECONDS + APPEAR_SECONDS, time)
  const halo =
    appear *
    smoothstep(start - IGNITE_LEAD_SECONDS, start + HALO_ATTACK, time) *
    (1 - smoothstep(end, end + HALO_RELEASE, time))

  const distanceBehind = Math.max(0, latestIdx - index)
  const labelWeight = Math.max(0.68, 1 - distanceBehind * 0.03)
  const glowWeight = Math.max(0.62, 1 - distanceBehind * 0.04)

  out[offset + STATE_LABEL] = appear * labelWeight * stanzaExitFade
  out[offset + STATE_GLOW] = appear * (glowWeight * 0.78 + halo * 1.1) * stanzaExitFade
  out[offset + STATE_HALO] = halo * stanzaExitFade
  out[offset + STATE_SETTLED] = smoothstep(end, end + 0.6, time)
}

/** Single-word compatibility sampler. */
export function sampleWordState(word: WordRecord, time: number, out: Float32Array, offset: number) {
  const { start, end } = word
  const appear = smoothstep(start - IGNITE_LEAD_SECONDS, start - IGNITE_LEAD_SECONDS + APPEAR_SECONDS, time)
  const halo =
    appear *
    smoothstep(start - IGNITE_LEAD_SECONDS, start + HALO_ATTACK, time) *
    (1 - smoothstep(end, end + HALO_RELEASE, time))
  const settle = smoothstep(end, end + 4.0, time)
  out[offset + STATE_LABEL] = appear * (1 - settle * 0.55)
  out[offset + STATE_GLOW] = appear * (1 - settle * 0.52 + halo * 1.1)
  out[offset + STATE_HALO] = halo
  out[offset + STATE_SETTLED] = smoothstep(end, end + 0.8, time)
}

export class WordStarEngine {
  private stars: WordStar[] = []
  private lyricWords: LyricWord[] = []
  private stanzas: StanzaWindow[] = []
  private wordToStanza: Int32Array = new Int32Array(0)
  private scratch = new Float32Array(WORD_STATE_STRIDE)

  setSong(song: Song, positions: Float32Array) {
    if (song.words.length === 0) {
      this.stars = []
      this.lyricWords = []
      this.stanzas = []
      this.wordToStanza = new Int32Array(0)
      return
    }

    this.stanzas = computeStanzas(song)
    this.wordToStanza = new Int32Array(song.words.length)
    for (const st of this.stanzas) {
      for (let i = st.wordStart; i <= st.wordEnd; i++) {
        this.wordToStanza[i] = st.index
      }
    }

    this.stars = song.words.map((word, idx) => {
      const o = word.index * 3
      const stIndex = this.wordToStanza[idx] ?? 0
      const st = this.stanzas[stIndex]
      const prevInStanza = st && idx > st.wordStart ? idx : null
      return {
        id: word.index + 1,
        index: word.index,
        text: word.text,
        startTime: word.start,
        endTime: word.end,
        lineId: word.lineIndex + 1,
        stanzaIndex: stIndex,
        confidence: word.confidence ?? 1,
        position: [positions[o] ?? 0, positions[o + 1] ?? 0, 0],
        glowIntensity: 0,
        starSize: 0.085,
        appearance: 0,
        prevWordId: prevInStanza,
      }
    })

    this.lyricWords = this.stars.map((star) => ({
      id: star.id,
      text: star.text,
      startTime: star.startTime,
      endTime: star.endTime,
      lineId: star.lineId,
      confidence: star.confidence,
      position: [...star.position] as [number, number, number],
      opacity: 0,
      glow: 0,
      particleSize: 0.085,
    }))
  }

  updatePositions(positions: Float32Array) {
    for (let i = 0; i < this.stars.length; i++) {
      const o = i * 3
      const x = positions[o] ?? 0
      const y = positions[o + 1] ?? 0
      this.stars[i].position[0] = x
      this.stars[i].position[1] = y
      this.stars[i].position[2] = 0
      if (this.lyricWords[i]) {
        this.lyricWords[i].position[0] = x
        this.lyricWords[i].position[1] = y
        this.lyricWords[i].position[2] = 0
      }
    }
  }

  getStanzas(): readonly StanzaWindow[] {
    return this.stanzas
  }

  getStars(): readonly WordStar[] {
    return this.stars
  }

  getLyricWords(): readonly LyricWord[] {
    return this.lyricWords
  }

  getWord(index: number): LyricWord | null {
    return index >= 0 && index < this.lyricWords.length ? this.lyricWords[index] : null
  }

  evaluateAt(song: Song, time: number): {
    activeWords: LyricWord[]
    visibleStars: WordStar[]
    renderedStarCount: number
    minVisibleIndex: number
    maxVisibleIndex: number
    stanzaIndex: number
    latestWordIndex: number
  } {
    const activeWords: LyricWord[] = []
    const visibleStars: WordStar[] = []
    const latestWordIndex = latestStartedWordIndexAt(song.words, time)
    const activeStanza = getStanzaWindowAt(this.stanzas, time)
    const { minVisibleIndex, maxVisibleIndex, stanzaIndex } = computeWindowFade(
      song.words,
      latestWordIndex,
      time,
      this.stanzas,
    )
    let renderedStarCount = 0

    for (let i = 0; i < song.words.length; i++) {
      const record = song.words[i]
      sampleWordWindowState(song.words, i, latestWordIndex, time, this.scratch, 0, activeStanza)
      const label = this.scratch[STATE_LABEL]
      const glow = this.scratch[STATE_GLOW]
      const halo = this.scratch[STATE_HALO]
      const inStanza = activeStanza !== null && i >= activeStanza.wordStart && i <= activeStanza.wordEnd
      const appearance =
        inStanza && glow > 0.005
          ? smoothstep(record.start - IGNITE_LEAD_SECONDS, record.start - IGNITE_LEAD_SECONDS + APPEAR_SECONDS, time)
          : 0
      // Pinpoint compact star size (0.08 - 0.225 normalized scale)
      const starSize = 0.08 + glow * 0.055 + halo * 0.04

      const star = this.stars[i]
      if (star) {
        star.appearance = appearance
        star.glowIntensity = glow
        star.starSize = starSize
        if (inStanza && i <= latestWordIndex && glow > 0.005) {
          visibleStars.push(star)
        }
      }

      const word = this.lyricWords[i]
      if (word) {
        word.opacity = label
        word.glow = glow
        word.particleSize = starSize
        if (inStanza && time >= word.startTime - IGNITE_LEAD_SECONDS && time < word.endTime) {
          activeWords.push(word)
        }
      }

      if (inStanza && i <= latestWordIndex && glow > 0.005) {
        renderedStarCount++
      }
    }

    return {
      activeWords,
      visibleStars,
      renderedStarCount,
      minVisibleIndex,
      maxVisibleIndex,
      stanzaIndex,
      latestWordIndex,
    }
  }
}
