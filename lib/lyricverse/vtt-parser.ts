import { parseWebVttCuesCore } from './vtt-core.js'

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

/**
 * Parses official WebVTT caption payloads returned by authenticated YouTube Data API calls.
 * Distinguishes inline word-level `<00:00:01.200><c>word</c>` cues from plain line blocks
 * without fabricating word splits when only line timestamps exist.
 */
export function parseWebVttCues(vttText: string): {
  wordCues: DiscoveredWordCue[]
  lineCues: DiscoveredLineCue[]
} {
  return parseWebVttCuesCore(vttText)
}
