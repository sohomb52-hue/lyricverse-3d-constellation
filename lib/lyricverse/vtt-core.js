/**
 * Pure ES6+ WebVTT timestamp and caption cue parser.
 * Runs identically in browser ES modules, Next.js bundles, and Node.js without TypeScript.
 */

/**
 * @typedef {Object} ParsedVttWordCue
 * @property {number} id
 * @property {string} text
 * @property {number} startTime
 * @property {number} endTime
 * @property {number} lineId
 * @property {number} confidence
 */

/**
 * @typedef {Object} ParsedVttLineCue
 * @property {number} lineId
 * @property {string} text
 * @property {number} startTime
 * @property {number} endTime
 * @property {number} confidence
 */

/**
 * @param {string} raw
 * @returns {number | null}
 */
export function parseVttTimestamp(raw) {
  const parts = String(raw ?? '')
    .trim()
    .replace(',', '.')
    .split(':')
  if (parts.length < 2 || parts.length > 3) return null
  const secs = Number(parts[parts.length - 1])
  const mins = Number(parts[parts.length - 2])
  const hours = parts.length === 3 ? Number(parts[0]) : 0
  if (!Number.isFinite(secs) || !Number.isFinite(mins) || !Number.isFinite(hours)) {
    return null
  }
  return Math.round((hours * 3600 + mins * 60 + secs) * 1000) / 1000
}

/**
 * @param {string} text
 * @returns {string}
 */
export function stripVttTags(text) {
  return String(text ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Parses official WebVTT caption payloads while preserving UTF-8 / NFC characters.
 * Distinguishes inline word-level `<00:00:01.200><c>word</c>` cues from plain line blocks.
 *
 * @param {string} vttText
 * @returns {{ wordCues: ParsedVttWordCue[], lineCues: ParsedVttLineCue[] }}
 */
export function parseWebVttCuesCore(vttText) {
  const blocks = String(vttText ?? '')
    .normalize('NFC')
    .replace(/\r/g, '')
    .split(/\n{2,}/)

  /** @type {ParsedVttWordCue[]} */
  const wordCues = []
  /** @type {ParsedVttLineCue[]} */
  const lineCues = []
  let lineId = 0

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length === 0 || lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE')) {
      continue
    }

    const timingLineIdx = lines.findIndex((l) => l.includes('-->'))
    if (timingLineIdx < 0) continue

    const [startRaw, rest = ''] = lines[timingLineIdx].split('-->')
    const endRaw = rest.trim().split(/\s+/)[0] ?? ''
    const cueStart = parseVttTimestamp(startRaw)
    const cueEnd = parseVttTimestamp(endRaw)
    if (cueStart === null || cueEnd === null || cueEnd <= cueStart) continue

    const payload = lines.slice(timingLineIdx + 1).join(' ').trim()
    if (!payload) continue

    const plainLine = stripVttTags(payload)
    if (!plainLine) continue

    lineId += 1
    lineCues.push({
      lineId,
      text: plainLine,
      startTime: cueStart,
      endTime: cueEnd,
      confidence: 0.85,
    })

    const inlineMatches = [
      ...payload.matchAll(/<(\d{2}:\d{2}(?::\d{2})?\.\d{3})>(?:<c[^>]*>)?([^<]+)/g),
    ]
    if (inlineMatches.length > 0) {
      /** @type {{ text: string, startTime: number }[]} */
      const cueWords = []
      const firstTagIdx = payload.indexOf('<')
      const leadChunk = firstTagIdx > 0 ? stripVttTags(payload.slice(0, firstTagIdx)) : ''
      if (leadChunk) {
        for (const token of leadChunk.split(/\s+/).filter(Boolean)) {
          cueWords.push({ text: token, startTime: cueStart })
        }
      }

      for (const match of inlineMatches) {
        const ts = parseVttTimestamp(match[1])
        const wordsInTag = match[2].trim().split(/\s+/).filter(Boolean)
        if (ts === null || wordsInTag.length === 0) continue
        for (const token of wordsInTag) {
          cueWords.push({ text: token, startTime: ts })
        }
      }

      for (let i = 0; i < cueWords.length; i += 1) {
        const w = cueWords[i]
        const nextStart = cueWords[i + 1]?.startTime
        const end = nextStart && nextStart > w.startTime ? nextStart : cueEnd
        wordCues.push({
          id: wordCues.length + 1,
          text: w.text,
          startTime: w.startTime,
          endTime: Math.max(w.startTime + 0.08, end),
          lineId,
          confidence: 0.92,
        })
      }
    }
  }

  return { wordCues, lineCues }
}
