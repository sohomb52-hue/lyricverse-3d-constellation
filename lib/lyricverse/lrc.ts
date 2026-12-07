import { createSong } from './song'
import type { LyricLine, Song } from './types'

const TIMESTAMP = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g
const METADATA = /^\[(ti|ar):([^\]]*)\]$/i
const TAIL_SECONDS = 4

export class LrcParseError extends Error {}

/**
 * Parses user-supplied, properly licensed LRC text. LRC only carries line-level
 * timestamps, so word timing inside each line is an even estimate and is flagged
 * as `estimated`. Section annotations are never inferred from LRC.
 */
export function parseLrc(source: string): Song {
  const metadata: { title?: string; artist?: string } = {}
  const timed: { start: number; text: string }[] = []

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue

    const meta = METADATA.exec(line)
    if (meta) {
      if (meta[1].toLowerCase() === 'ti') metadata.title = meta[2].trim()
      else metadata.artist = meta[2].trim()
      continue
    }

    const stamps = [...line.matchAll(TIMESTAMP)]
    if (stamps.length === 0) continue
    const text = line.replace(TIMESTAMP, '').trim()
    for (const stamp of stamps) {
      timed.push({ start: toSeconds(stamp), text })
    }
  }

  if (timed.length === 0) {
    throw new LrcParseError('No timestamped lines were found. Use the format [mm:ss.xx] lyric text.')
  }

  timed.sort((a, b) => a.start - b.start)

  const lines: LyricLine[] = timed
    .filter((entry) => entry.text.length > 0)
    .map((entry, index, list) => {
      const next = list[index + 1]
      const end = next ? Math.max(next.start, entry.start + 0.4) : entry.start + TAIL_SECONDS
      return { text: entry.text, start: entry.start, end }
    })

  if (lines.length === 0) {
    throw new LrcParseError('The timestamps have no lyric text attached.')
  }

  return createSong({
    id: `lrc-${lines.length}-${Math.round(lines[0].start * 100)}`,
    title: metadata.title ?? 'Custom timed lyrics',
    artist: metadata.artist ?? '',
    origin: 'lrc',
    timing: 'estimated',
    durationSec: null,
    lines,
  })
}

function toSeconds(stamp: RegExpMatchArray) {
  const minutes = Number(stamp[1])
  const seconds = Number(stamp[2])
  const fraction = stamp[3] ? Number(`0.${stamp[3]}`) : 0
  return minutes * 60 + seconds + fraction
}
