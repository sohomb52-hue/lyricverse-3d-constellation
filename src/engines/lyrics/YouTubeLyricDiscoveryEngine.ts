import type { DiscoveryState, YouTubeVideoMetadata } from '@/lib/lyricverse/types'
import { parseYouTubeUrl, type ParsedYouTubeUrl } from '@/lib/lyricverse/youtube-url'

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

export interface YouTubeDiscoveryResult {
  ok: boolean
  video: YouTubeVideoMetadata | null
  discoveryState: DiscoveryState
  source: 'youtube-data-api-captions' | 'licensed-provider' | 'none'
  wordCues: DiscoveredWordCue[]
  lineCues: DiscoveredLineCue[]
  message: string
  quotaExceeded?: boolean
  error?: string
}

export const NO_AUTHORISED_TRANSCRIPT_MESSAGE =
  "We couldn't find an authorised transcript for this video. You can still use LYRICVERSE with an audio file and lyrics you have permission to process."

/**
 * YouTubeLyricDiscoveryEngine resolves metadata and authorised transcript/lyric cues
 * strictly via official YouTube Data API v3 / licensed server providers — never
 * scraping captions or fabricating timestamps.
 */
export class YouTubeLyricDiscoveryEngine {
  validateUrl(rawUrl: string): ParsedYouTubeUrl {
    return parseYouTubeUrl(rawUrl)
  }

  async discover(
    rawUrl: string,
    options?: { oauthAccessToken?: string | null },
  ): Promise<YouTubeDiscoveryResult> {
    const parsed = this.validateUrl(rawUrl)
    if (!parsed.valid || !parsed.canonicalUrl) {
      return {
        ok: false,
        video: null,
        discoveryState: 'NO_TRANSCRIPT',
        source: 'none',
        wordCues: [],
        lineCues: [],
        message: parsed.error ?? 'Invalid YouTube URL.',
        error: parsed.error ?? 'Invalid YouTube URL.',
      }
    }

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (options?.oauthAccessToken) {
        headers['x-youtube-oauth-token'] = options.oauthAccessToken
      }

      const res = await fetch('/api/youtube/discover', {
        method: 'POST',
        headers,
        body: JSON.stringify({ url: parsed.canonicalUrl }),
      })

      const data = (await res.json()) as Partial<YouTubeDiscoveryResult> & { error?: string }

      if (!res.ok) {
        return {
          ok: false,
          video: null,
          discoveryState: 'NO_TRANSCRIPT',
          source: 'none',
          wordCues: [],
          lineCues: [],
          message: data.error ?? 'Unable to load this YouTube video.',
          error: data.error ?? 'Unable to load this YouTube video.',
        }
      }

      return {
        ok: true,
        video: data.video ?? null,
        discoveryState: data.discoveryState ?? 'NO_TRANSCRIPT',
        source: data.source ?? 'none',
        wordCues: Array.isArray(data.wordCues) ? data.wordCues : [],
        lineCues: Array.isArray(data.lineCues) ? data.lineCues : [],
        message: data.message ?? NO_AUTHORISED_TRANSCRIPT_MESSAGE,
        quotaExceeded: data.quotaExceeded,
      }
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Network error while checking YouTube metadata and transcripts.'
      return {
        ok: false,
        video: null,
        discoveryState: 'NO_TRANSCRIPT',
        source: 'none',
        wordCues: [],
        lineCues: [],
        message: msg,
        error: msg,
      }
    }
  }
}

export const youtubeLyricDiscoveryEngine = new YouTubeLyricDiscoveryEngine()
