export interface DiscoveredWordCue {
  id: number
  text: string
  startTime: number
  endTime: number
  lineId: number
  confidence: number
}

export interface DiscoveredLineCue {
  lineId: number
  text: string
  startTime: number
  endTime: number
  confidence: number
}

function parseVttTimestamp(raw: string): number | null {
  const parts = raw.trim().replace(',', '.').split(':')
  if (parts.length < 2 || parts.length > 3) return null
  const secs = Number(parts[parts.length - 1])
  const mins = Number(parts[parts.length - 2])
  const hours = parts.length === 3 ? Number(parts[0]) : 0
  if (!Number.isFinite(secs) || !Number.isFinite(mins) || !Number.isFinite(hours)) return null
  return Math.round((hours * 3600 + mins * 60 + secs) * 1000) / 1000
}

function stripVttTags(text: string): string {
  return text.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
}

/**
 * Parses official WebVTT caption payloads returned by authenticated YouTube Data API calls.
 * Distinguishes inline word-level `<00:00:01.200><c>word</c>` cues from plain line blocks
 * without fabricating word splits when only line timestamps exist.
 */
export function parseWebVttCues(vttText: string): {
  wordCues: DiscoveredWordCue[]
  lineCues: DiscoveredLineCue[]
} {
  const blocks = vttText.replace(/\r/g, '').split(/\n{2,}/)
  const wordCues: DiscoveredWordCue[] = []
  const lineCues: DiscoveredLineCue[] = []
  let lineId = 0

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean)
    if (lines.length === 0 || lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE')) continue
    const timingLineIdx = lines.findIndex((l) => l.includes('-->'))
    if (timingLineIdx < 0) continue

    const [startRaw, rest] = lines[timingLineIdx].split('-->')
    const endRaw = rest.trim().split(/\s+/)[0]
    const cueStart = parseVttTimestamp(startRaw)
    const cueEnd = parseVttTimestamp(endRaw)
    if (cueStart === null || cueEnd === null || cueEnd <= cueStart) continue

    const payload = lines.slice(timingLineIdx + 1).join(' ').trim()
    if (!payload) continue

    const plainLine = stripVttTags(payload)
    if (!plainLine) continue

    lineId++
    lineCues.push({
      lineId,
      text: plainLine,
      startTime: cueStart,
      endTime: cueEnd,
      confidence: 0.85,
    })

    const inlineMatches = [...payload.matchAll(/<(\d{2}:\d{2}(?::\d{2})?\.\d{3})>(?:<c[^>]*>)?([^<]+)/g)]
    if (inlineMatches.length > 0) {
      const cueWords: { text: string; startTime: number }[] = []
      const firstTagIdx = payload.indexOf('<')
      const leadChunk = firstTagIdx > 0 ? stripVttTags(payload.slice(0, firstTagIdx)) : ''
      if (leadChunk) {
        leadChunk.split(/\s+/).filter(Boolean).forEach((t) => cueWords.push({ text: t, startTime: cueStart }))
      }
      for (const m of inlineMatches) {
        const ts = parseVttTimestamp(m[1])
        const wordsInTag = m[2].trim().split(/\s+/).filter(Boolean)
        if (ts === null || wordsInTag.length === 0) continue
        wordsInTag.forEach((t) => cueWords.push({ text: t, startTime: ts }))
      }

      for (let i = 0; i < cueWords.length; i++) {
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
