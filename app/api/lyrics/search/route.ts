import { NextResponse } from 'next/server'
import { scoreTrackMatch } from '@/src/services/lyrics/timedLyricsProvider'
import type { LyricMatchCandidate } from '@/src/services/lyrics/lyricProvider'

const LRCLIB_SEARCH = 'https://lrclib.net/api/search'
const ENHANCED_WORD_TAG = /<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/

interface LrclibRecord {
  id: number
  trackName?: string
  artistName?: string
  albumName?: string
  duration?: number
  instrumental?: boolean
  syncedLyrics?: string | null
}

// Simple per-IP in-memory rate limiter for upstream API protection
const recentRequests = new Map<string, { count: number; resetAt: number }>()
const RATE_WINDOW_MS = 60_000
const MAX_REQUESTS_PER_WINDOW = 30

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now()
  const entry = recentRequests.get(clientKey)
  if (!entry || now > entry.resetAt) {
    recentRequests.set(clientKey, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return true
  }
  if (entry.count >= MAX_REQUESTS_PER_WINDOW) return false
  entry.count++
  return true
}

export async function GET(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anonymous'
  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Please wait a minute before searching again.' },
      { status: 429 },
    )
  }

  const { searchParams } = new URL(request.url)
  const title = (searchParams.get('title') ?? '').trim()
  const artist = (searchParams.get('artist') ?? '').trim()
  const trackId = (searchParams.get('trackId') ?? '').trim()
  const rawDuration = searchParams.get('duration')
  const duration = rawDuration ? Number(rawDuration) : null

  if (!title || title.length > 200) {
    return NextResponse.json({ error: 'A valid track title is required.' }, { status: 400 })
  }

  const query = {
    title,
    artist: artist || undefined,
    duration: duration && Number.isFinite(duration) && duration > 0 ? duration : null,
    trackId: trackId || undefined,
  }

  try {
    const lrclibParams = new URLSearchParams({ track_name: title })
    if (artist) lrclibParams.set('artist_name', artist)

    const upstream = await fetch(`${LRCLIB_SEARCH}?${lrclibParams.toString()}`, {
      headers: {
        'User-Agent': 'LYRICVERSE/1.0 (https://lyricverse.app)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    })

    if (upstream.status === 429) {
      return NextResponse.json(
        { provider: 'lrclib', error: 'Lyrics provider rate limit reached. Try again shortly.' },
        { status: 429 },
      )
    }

    if (!upstream.ok) {
      return NextResponse.json(
        { provider: 'lrclib', error: `Timed lyrics provider returned ${upstream.status}.` },
        { status: 502 },
      )
    }

    const records = (await upstream.json()) as unknown
    if (!Array.isArray(records)) {
      return NextResponse.json({ provider: 'lrclib', candidates: [] })
    }

    const candidates: LyricMatchCandidate[] = []
    for (const item of records as LrclibRecord[]) {
      if (!item || typeof item !== 'object') continue
      if (item.instrumental) continue
      const synced = typeof item.syncedLyrics === 'string' ? item.syncedLyrics.trim() : ''
      if (!synced) continue

      const itemTitle = (item.trackName ?? '').trim()
      const itemArtist = (item.artistName ?? '').trim()
      const itemDuration = typeof item.duration === 'number' && Number.isFinite(item.duration) ? item.duration : 0
      if (!itemTitle) continue

      const scored = scoreTrackMatch(query, {
        trackId: String(item.id),
        title: itemTitle,
        artist: itemArtist,
        duration: itemDuration,
      })

      const timestampType = ENHANCED_WORD_TAG.test(synced) ? 'word' : 'line'

      candidates.push({
        candidateId: `lrclib-${item.id}`,
        provider: 'lrclib',
        trackId: String(item.id),
        title: itemTitle,
        artist: itemArtist,
        album: item.albumName?.trim() || undefined,
        duration: itemDuration,
        timestampType,
        matchScore: scored.score,
        matchReasons: scored.reasons,
        rawSyncedLyrics: synced,
        cacheable: true,
      })
    }

    candidates.sort((a, b) => b.matchScore - a.matchScore)

    return NextResponse.json(
      {
        provider: 'lrclib',
        candidates: candidates.slice(0, 10),
      },
      {
        headers: {
          'Cache-Control': 'private, max-age=300',
        },
      },
    )
  } catch (error) {
    const message =
      error instanceof Error && error.name === 'TimeoutError'
        ? 'Timed lyrics provider request timed out.'
        : 'Unable to query timed lyrics provider.'
    return NextResponse.json({ provider: 'lrclib', error: message }, { status: 502 })
  }
}
