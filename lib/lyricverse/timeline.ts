import type { Song } from './types'

export function activeLineIndex(song: Song, time: number) {
  return song.lines.findIndex((line) => time >= line.start && time < line.end)
}

/** Start of the nearest line that began more than a second ago, or the song start. */
export function previousLineStart(song: Song, time: number) {
  let target = 0
  for (const line of song.lines) {
    if (line.start < time - 1) target = line.start
  }
  return target
}

export function nextLineStart(song: Song, time: number) {
  return song.lines.find((line) => line.start > time + 0.1)?.start ?? null
}
