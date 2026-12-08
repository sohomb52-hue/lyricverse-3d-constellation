import { NextResponse } from 'next/server'
import { isIP } from 'node:net'
import type { DiscoveryState, YouTubeVideoMetadata } from '@/lib/lyricverse/types'
import {
  parseWebVttCues,
  type DiscoveredLineCue,
  type DiscoveredWordCue,
} from '@/lib/lyricverse/vtt-parser'
import { cleanTrackMetadata, parseYouTubeUrl } from '@/lib/lyricverse/youtube-url'

const NO_TRANSCRIPT_MESSAGE =
  "We couldn't find an authorised transcript for this video. You can still use LYRICVERSE with an audio file and lyrics you have permission to process."

const REQUEST_TIMEOUT_MS = 9000

/**
 * Server-side YouTube metadata & authorised lyric discovery endpoint.
 * Never scrapes YouTube captions, never extracts audio/video streams,
 * and keeps all API keys strictly on the server.
 */
export async function POST(request: Request) {
  let body: { url?: string } = {}
  try {
    body = (await request.json()) as { url?: string }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 })
  }

  const parsed = parseYouTubeUrl(String(body.url ?? ''))
  if (!parsed.valid || !parsed.videoId || !parsed.canonicalUrl) {
    return NextResponse.json(
      { error: parsed.error ?? 'Unsupported YouTube URL.' },
      { status: 400 },
    )
  }

  const videoId = parsed.videoId
  const canonicalUrl = parsed.canonicalUrl
  const authHeader = request.headers.get('x-youtube-oauth-token') || request.headers.get('authorization') || ''
  const oauthToken = authHeader.replace(/^Bearer\s+/i, '').trim()

  // Step 1: Retrieve official video metadata (Data API v3 when key configured, plus oEmbed)
  const metadataResult = await fetchVideoMetadata(videoId, canonicalUrl)
  if (!metadataResult.metadata) {
    return NextResponse.json(
      {
        error: metadataResult.errorMessage ?? 'Unable to load YouTube video metadata.',
        errorCode: metadataResult.errorCode ?? 'UNAVAILABLE',
      },
      { status: metadataResult.statusCode ?? 422 },
    )
  }

  const metadata = metadataResult.metadata
  if (metadata.availabilityError && !metadata.embeddable) {
    return NextResponse.json({
      video: metadata,
      discoveryState: 'NO_TRANSCRIPT' satisfies DiscoveryState,
      source: 'none',
      wordCues: [],
      lineCues: [],
      message: metadata.availabilityError.message,
    })
  }

  // Step 2 (Priority 1 & 2): Official YouTube Data API v3 Captions Workflow for authenticated owner
  if (oauthToken) {
    const ownedCaptionResult = await tryOfficialOwnedCaptions(videoId, oauthToken)
    if (ownedCaptionResult.state === 'WORD_TIMING' && ownedCaptionResult.wordCues.length > 0) {
      return NextResponse.json({
        video: metadata,
        discoveryState: 'WORD_TIMING' satisfies DiscoveryState,
        source: 'youtube-data-api-captions',
        wordCues: ownedCaptionResult.wordCues,
        lineCues: ownedCaptionResult.lineCues,
        message: ownedCaptionResult.message,
      })
    }
    if (ownedCaptionResult.state === 'LINE_TIMING' && ownedCaptionResult.lineCues.length > 0) {
      return NextResponse.json({
        video: metadata,
        discoveryState: 'LINE_TIMING' satisfies DiscoveryState,
        source: 'youtube-data-api-captions',
        wordCues: [],
        lineCues: ownedCaptionResult.lineCues,
        message: ownedCaptionResult.message,
      })
    }
    if (ownedCaptionResult.quotaError) {
      return NextResponse.json({
        video: metadata,
        discoveryState: 'NO_TRANSCRIPT' satisfies DiscoveryState,
        source: 'none',
        wordCues: [],
        lineCues: [],
        message: ownedCaptionResult.message,
        quotaExceeded: true,
      })
    }
  }

  // Step 3 (Priority 3): Optional configured Licensed Lyric Provider (server-side credentials only)
  const licensedResult = await tryLicensedLyricProvider(metadata)
  if (licensedResult) {
    return NextResponse.json({
      video: metadata,
      discoveryState: licensedResult.state,
      source: 'licensed-provider',
      wordCues: licensedResult.wordCues,
      lineCues: licensedResult.lineCues,
      message: licensedResult.message,
    })
  }

  // Step 4 (Priority 4): Honest unavailable fallback — never scrape or fabricate lyrics
  return NextResponse.json({
    video: metadata,
    discoveryState: 'NO_TRANSCRIPT' satisfies DiscoveryState,
    source: 'none',
    wordCues: [],
    lineCues: [],
    message: NO_TRANSCRIPT_MESSAGE,
  })
}

async function fetchVideoMetadata(
  videoId: string,
  canonicalUrl: string,
): Promise<{
  metadata: YouTubeVideoMetadata | null
  errorCode?: string
  errorMessage?: string
  statusCode?: number
}> {
  const apiKey = process.env.YOUTUBE_DATA_API_KEY?.trim()
  let title = ''
  let artist = ''
  let channelTitle = ''
  let thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  let durationSec: number | null = null
  let embeddable = true
  let availabilityError: YouTubeVideoMetadata['availabilityError'] | undefined

  if (apiKey) {
    try {
      const apiUrl = new URL('https://www.googleapis.com/youtube/v3/videos')
      apiUrl.searchParams.set('part', 'snippet,contentDetails,status')
      apiUrl.searchParams.set('id', videoId)
      apiUrl.searchParams.set('key', apiKey)

      const res = await fetch(apiUrl.toString(), { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
      if (res.status === 403 || res.status === 429) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[]; message?: string } }
        const reason = errPayload.error?.errors?.[0]?.reason ?? ''
        if (reason.toLowerCase().includes('quota') || res.status === 429) {
          availabilityError = {
            code: 'QUOTA_EXCEEDED',
            message: 'YouTube Data API quota exceeded right now. Metadata fell back to public embed info.',
          }
        }
      } else if (res.ok) {
        const data = (await res.json()) as {
          items?: {
            snippet?: {
              title?: string
              channelTitle?: string
              thumbnails?: { high?: { url?: string }; medium?: { url?: string } }
            }
            contentDetails?: {
              duration?: string
              regionRestriction?: { blocked?: string[]; allowed?: string[] }
              contentRating?: { ytRating?: string }
            }
            status?: {
              privacyStatus?: string
              embeddable?: boolean
            }
          }[]
        }

        const item = data.items?.[0]
        if (!item) {
          return {
            metadata: null,
            errorCode: 'UNAVAILABLE',
            errorMessage: 'This YouTube video does not exist, was removed, or is private.',
            statusCode: 404,
          }
        }

        const rawTitle = item.snippet?.title ?? ''
        const rawChannel = item.snippet?.channelTitle ?? ''
        const cleaned = cleanTrackMetadata(rawTitle, rawChannel)
        title = cleaned.title
        artist = cleaned.artist
        channelTitle = rawChannel
        thumbnailUrl =
          item.snippet?.thumbnails?.high?.url ??
          item.snippet?.thumbnails?.medium?.url ??
          thumbnailUrl
        durationSec = parseIsoDuration(item.contentDetails?.duration)

        if (item.status?.privacyStatus === 'private') {
          return {
            metadata: null,
            errorCode: 'UNAVAILABLE',
            errorMessage: 'This YouTube video is private and cannot be loaded.',
            statusCode: 403,
          }
        }

        if (item.status?.embeddable === false) {
          embeddable = false
          availabilityError = {
            code: 'EMBED_DISABLED',
            message: 'The video owner disabled embedded playback for this YouTube video.',
          }
        } else if (item.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted') {
          availabilityError = {
            code: 'AGE_RESTRICTED',
            message: 'This video is age-restricted and may require watching on YouTube.',
          }
        } else if (item.contentDetails?.regionRestriction?.blocked?.length) {
          availabilityError = {
            code: 'REGION_BLOCKED',
            message: 'This video has regional playback restrictions that may limit embedding.',
          }
        }
      }
    } catch {
      // Fall back cleanly to oEmbed metadata below
    }
  }

  // Always fill missing fields via official public YouTube oEmbed endpoint
  if (!title) {
    try {
      const oembedUrl = new URL('https://www.youtube.com/oembed')
      oembedUrl.searchParams.set('url', `https://www.youtube.com/watch?v=${videoId}`)
      oembedUrl.searchParams.set('format', 'json')

      const oembedRes = await fetch(oembedUrl.toString(), {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })

      if (oembedRes.ok) {
        const oembed = (await oembedRes.json()) as {
          title?: string
          author_name?: string
          thumbnail_url?: string
        }
        const rawTitle = oembed.title ?? ''
        const rawChannel = oembed.author_name ?? ''
        const cleaned = cleanTrackMetadata(rawTitle, rawChannel)
        title = cleaned.title
        artist = cleaned.artist
        channelTitle = rawChannel
        if (oembed.thumbnail_url && oembed.thumbnail_url.startsWith('https://')) {
          thumbnailUrl = oembed.thumbnail_url
        }
      } else if (oembedRes.status === 401 || oembedRes.status === 403) {
        embeddable = false
        availabilityError = {
          code: 'EMBED_DISABLED',
          message: 'Embedding is disabled by the uploader for this YouTube video.',
        }
      } else if (oembedRes.status === 404 || oembedRes.status === 400) {
        return {
          metadata: null,
          errorCode: 'UNAVAILABLE',
          errorMessage: 'Video unavailable or private. Verify the YouTube link and try again.',
          statusCode: 404,
        }
      }
    } catch {
      // Preserve minimal metadata built from videoId
    }
  }

  return {
    metadata: {
      videoId,
      canonicalUrl,
      title: title || `YouTube Video (${videoId})`,
      artist: artist || channelTitle,
      channelTitle,
      thumbnailUrl,
      durationSec,
      embeddable,
      availabilityError,
    },
  }
}

async function tryOfficialOwnedCaptions(
  videoId: string,
  oauthToken: string,
): Promise<{
  state: DiscoveryState
  wordCues: DiscoveredWordCue[]
  lineCues: DiscoveredLineCue[]
  message: string
  quotaError?: boolean
}> {
  try {
    const listUrl = new URL('https://www.googleapis.com/youtube/v3/captions')
    listUrl.searchParams.set('part', 'snippet')
    listUrl.searchParams.set('videoId', videoId)

    const listRes = await fetch(listUrl.toString(), {
      headers: { Authorization: `Bearer ${oauthToken}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })

    if (listRes.status === 403 || listRes.status === 429) {
      const errBody = (await listRes.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[] } }
      const reason = errBody.error?.errors?.[0]?.reason ?? ''
      if (reason.toLowerCase().includes('quota') || listRes.status === 429) {
        return {
          state: 'NO_TRANSCRIPT',
          wordCues: [],
          lineCues: [],
          quotaError: true,
          message: 'YouTube Data API quota limit reached while checking captions.',
        }
      }
      return {
        state: 'NO_TRANSCRIPT',
        wordCues: [],
        lineCues: [],
        message: NO_TRANSCRIPT_MESSAGE,
      }
    }

    if (!listRes.ok) {
      return {
        state: 'NO_TRANSCRIPT',
        wordCues: [],
        lineCues: [],
        message: NO_TRANSCRIPT_MESSAGE,
      }
    }

    const listData = (await listRes.json()) as {
      items?: {
        id?: string
        snippet?: { language?: string; trackKind?: string; name?: string }
      }[]
    }
    const tracks = listData.items ?? []
    if (tracks.length === 0) {
      return {
        state: 'NO_TRANSCRIPT',
        wordCues: [],
        lineCues: [],
        message: NO_TRANSCRIPT_MESSAGE,
      }
    }

    // Prefer manual/standard English captions before ASR tracks
    const sorted = [...tracks].sort((a, b) => {
      const score = (t: typeof a) => {
        const lang = t.snippet?.language ?? ''
        const kind = t.snippet?.trackKind ?? ''
        return (lang.startsWith('en') ? 2 : 0) + (kind === 'ASR' ? 0 : 3)
      }
      return score(b) - score(a)
    })

    for (const track of sorted) {
      if (!track.id) continue
      const dlUrl = new URL(`https://www.googleapis.com/youtube/v3/captions/${encodeURIComponent(track.id)}`)
      dlUrl.searchParams.set('tfmt', 'vtt')

      const dlRes = await fetch(dlUrl.toString(), {
        headers: { Authorization: `Bearer ${oauthToken}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })

      // YouTube Data API v3 returns 403 unless the authenticated user owns/manages the video captions
      if (!dlRes.ok) continue

      const vttText = await dlRes.text()
      const parsed = parseWebVttCues(vttText)
      if (parsed.wordCues.length > 0) {
        return {
          state: 'WORD_TIMING',
          wordCues: parsed.wordCues,
          lineCues: parsed.lineCues,
          message: `Word-level captions loaded from your authenticated YouTube channel (${parsed.wordCues.length} words).`,
        }
      }
      if (parsed.lineCues.length > 0) {
        return {
          state: 'LINE_TIMING',
          wordCues: [],
          lineCues: parsed.lineCues,
          message: `Line-level captions loaded from your authenticated YouTube channel (${parsed.lineCues.length} lines · lower-precision).`,
        }
      }
    }
  } catch {
    // Fall through cleanly
  }

  return {
    state: 'NO_TRANSCRIPT',
    wordCues: [],
    lineCues: [],
    message: NO_TRANSCRIPT_MESSAGE,
  }
}

async function tryLicensedLyricProvider(
  metadata: YouTubeVideoMetadata,
): Promise<{
  state: DiscoveryState
  wordCues: DiscoveredWordCue[]
  lineCues: DiscoveredLineCue[]
  message: string
} | null> {
  const endpointRaw = process.env.LICENSED_LYRICS_API_URL?.trim()
  const apiKey = process.env.LICENSED_LYRICS_API_KEY?.trim()
  if (!endpointRaw) return null

  let endpoint: URL
  try {
    endpoint = new URL(endpointRaw)
  } catch {
    return null
  }
  if (endpoint.protocol !== 'https:') return null
  if (isBlockedHost(endpoint.hostname)) return null

  endpoint.searchParams.set('title', metadata.title)
  if (metadata.artist) endpoint.searchParams.set('artist', metadata.artist)
  endpoint.searchParams.set('videoId', metadata.videoId)

  try {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`

    const res = await fetch(endpoint.toString(), {
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!res.ok) return null

    const data = (await res.json()) as {
      words?: { text?: string; startTime?: number; endTime?: number; lineId?: number; confidence?: number }[]
      lines?: { text?: string; startTime?: number; endTime?: number }[]
    }

    if (Array.isArray(data.words) && data.words.length > 0) {
      const wordCues: DiscoveredWordCue[] = []
      for (const w of data.words) {
        const text = (w.text ?? '').trim()
        if (!text || typeof w.startTime !== 'number' || !Number.isFinite(w.startTime)) continue
        const startTime = Math.max(0, w.startTime)
        const endTime =
          typeof w.endTime === 'number' && Number.isFinite(w.endTime) && w.endTime > startTime
            ? w.endTime
            : startTime + 0.35
        wordCues.push({
          id: wordCues.length + 1,
          text,
          startTime,
          endTime,
          lineId: typeof w.lineId === 'number' ? Math.max(1, w.lineId) : 1,
          confidence: typeof w.confidence === 'number' ? w.confidence : 0.95,
        })
      }
      if (wordCues.length > 0) {
        return {
          state: 'WORD_TIMING',
          wordCues,
          lineCues: [],
          message: `Authorised word-level lyrics loaded (${wordCues.length} words).`,
        }
      }
    }

    if (Array.isArray(data.lines) && data.lines.length > 0) {
      const lineCues: DiscoveredLineCue[] = []
      for (const l of data.lines) {
        const text = (l.text ?? '').trim()
        if (!text || typeof l.startTime !== 'number' || !Number.isFinite(l.startTime)) continue
        const startTime = Math.max(0, l.startTime)
        const endTime =
          typeof l.endTime === 'number' && Number.isFinite(l.endTime) && l.endTime > startTime
            ? l.endTime
            : startTime + 2.5
        lineCues.push({
          lineId: lineCues.length + 1,
          text,
          startTime,
          endTime,
          confidence: 0.75,
        })
      }
      if (lineCues.length > 0) {
        return {
          state: 'LINE_TIMING',
          wordCues: [],
          lineCues,
          message: `Authorised line-level lyrics loaded (${lineCues.length} lines · lower-precision).`,
        }
      }
    }
  } catch {
    return null
  }

  return null
}

function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  if (host === 'localhost' || host.endsWith('.local') || host === 'metadata.google.internal') {
    return true
  }
  const ipKind = isIP(host)
  if (ipKind === 4) {
    const parts = host.split('.').map(Number)
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true
    if (parts[0] === 169 && parts[1] === 254) return true
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true
    if (parts[0] === 192 && parts[1] === 168) return true
  }
  if (ipKind === 6 && (host === '::1' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd'))) {
    return true
  }
  return false
}

function parseIsoDuration(iso?: string): number | null {
  if (!iso) return null
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i)
  if (!match) return null
  const hours = Number(match[1] ?? 0)
  const mins = Number(match[2] ?? 0)
  const secs = Number(match[3] ?? 0)
  const total = hours * 3600 + mins * 60 + secs
  return total > 0 ? total : null
}
