import { lyricCache } from './lyricCache'
import { normalizeLyrics } from './lyricNormalizer'
import {
  statusMessageFor,
  type LyricAcquisitionResult,
  type LyricMatchCandidate,
  type LyricSearchQuery,
} from './lyricProvider'

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokenOverlap(a: string, b: string): number {
  const na = normalizeText(a)
  const nb = normalizeText(b)
  if (!na || !nb) return 0
  if (na === nb) return 1
  const setA = new Set(na.split(' '))
  const setB = new Set(nb.split(' '))
  let shared = 0
  for (const token of setA) {
    if (setB.has(token)) shared++
  }
  return shared / Math.max(setA.size, setB.size)
}

export function scoreTrackMatch(
  query: LyricSearchQuery,
  candidate: { trackId?: string; title: string; artist: string; duration: number },
): { score: number; reasons: string[] } {
  const reasons: string[] = []
  let score = 0

  if (query.trackId && candidate.trackId && query.trackId === candidate.trackId) {
    score += 0.45
    reasons.push('Exact track ID match')
  }

  const titleSim = tokenOverlap(query.title, candidate.title)
  score += titleSim * 0.55
  if (titleSim >= 0.95) reasons.push('Exact title match')
  else if (titleSim >= 0.6) reasons.push('Strong title similarity')

  if (query.artist?.trim()) {
    const artistSim = tokenOverlap(query.artist, candidate.artist)
    score += artistSim * 0.3
    if (artistSim >= 0.9) reasons.push('Exact artist match')
    else if (artistSim >= 0.5) reasons.push('Partial artist match')
    else if (candidate.artist.trim() && artistSim < 0.2) score -= 0.2
  }

  if (query.duration && query.duration > 0 && candidate.duration > 0) {
    const diff = Math.abs(query.duration - candidate.duration)
    if (diff <= 3) {
      score += 0.15
      reasons.push(`Duration within ${diff.toFixed(1)}s`)
    } else if (diff <= 8) {
      score += 0.05
      reasons.push(`Duration within ${diff.toFixed(1)}s`)
    } else if (diff > 20) {
      score -= 0.25
      reasons.push(`Duration mismatch (${diff.toFixed(0)}s off)`)
    }
  }

  return {
    score: Math.round(Math.min(Math.max(score, 0), 1) * 100) / 100,
    reasons,
  }
}

export function selectMatchedCandidate(candidate: LyricMatchCandidate): LyricAcquisitionResult {
  const normalized = normalizeLyrics({
    trackId: candidate.trackId,
    title: candidate.title,
    artist: candidate.artist,
    duration: candidate.duration,
    rawSyncedLyrics: candidate.rawSyncedLyrics,
    rawWords: candidate.rawWords,
  })

  if (!normalized.track) {
    return {
      status: 'NO_LYRICS',
      message: statusMessageFor('NO_LYRICS'),
      provider: candidate.provider,
      track: null,
      candidates: [],
      failedWordCount: normalized.failedWordCount,
      cacheHit: false,
      error: normalized.errors[0],
    }
  }

  const status = normalized.track.timestampType === 'word' ? 'WORD_TIMING_AVAILABLE' : 'LINE_TIMING_ONLY'
  return {
    status,
    message: statusMessageFor(status),
    provider: candidate.provider,
    track: normalized.track,
    candidates: [candidate],
    failedWordCount: normalized.failedWordCount,
    cacheHit: false,
  }
}

/**
 * Method A: Searches legitimate timed lyrics providers via our server proxy
 * (/api/lyrics/search), verifies track matching, and handles word vs line timing.
 */
export async function searchTimedLyrics(query: LyricSearchQuery): Promise<LyricAcquisitionResult> {
  if (!query.title.trim()) {
    return {
      status: 'NO_LYRICS',
      message: statusMessageFor('NO_LYRICS'),
      provider: 'none',
      track: null,
      candidates: [],
      failedWordCount: 0,
      cacheHit: false,
      error: 'A track title is required to search for timed lyrics.',
    }
  }

  const cached = lyricCache.get(query)
  if (cached && cached.candidates.length > 0) {
    const best = cached.candidates[0]
    if (cached.candidates.length === 1 || (best.matchScore >= 0.85 && best.matchScore - (cached.candidates[1]?.matchScore ?? 0) >= 0.15)) {
      const selected = selectMatchedCandidate(best)
      return { ...selected, candidates: cached.candidates, cacheHit: true }
    }
    return {
      status: best.timestampType === 'word' ? 'WORD_TIMING_AVAILABLE' : 'LINE_TIMING_ONLY',
      message: 'Multiple matching tracks found. Choose the correct match below.',
      provider: cached.provider,
      track: null,
      candidates: cached.candidates,
      failedWordCount: 0,
      cacheHit: true,
    }
  }

  try {
    const params = new URLSearchParams({ title: query.title.trim() })
    if (query.artist?.trim()) params.set('artist', query.artist.trim())
    if (query.duration && query.duration > 0) params.set('duration', String(Math.round(query.duration)))
    if (query.trackId?.trim()) params.set('trackId', query.trackId.trim())

    const res = await fetch(`/api/lyrics/search?${params.toString()}`)
    const body = (await res.json().catch(() => ({}))) as {
      provider?: string
      candidates?: LyricMatchCandidate[]
      error?: string
    }

    if (!res.ok) {
      return {
        status: 'NO_LYRICS',
        message: statusMessageFor('NO_LYRICS'),
        provider: body.provider || 'timed-provider',
        track: null,
        candidates: [],
        failedWordCount: 0,
        cacheHit: false,
        error: body.error || `Lyrics provider error (${res.status}).`,
      }
    }

    const candidates = (body.candidates ?? [])
      .map((c) => {
        const scored = scoreTrackMatch(query, c)
        return {
          ...c,
          matchScore: scored.score,
          matchReasons: scored.reasons.length ? scored.reasons : c.matchReasons,
        }
      })
      .filter((c) => c.matchScore >= 0.35)
      .sort((a, b) => b.matchScore - a.matchScore)

    const providerName = body.provider || 'lrclib'
    if (candidates.length === 0) {
      return {
        status: 'NO_LYRICS',
        message: statusMessageFor('NO_LYRICS'),
        provider: providerName,
        track: null,
        candidates: [],
        failedWordCount: 0,
        cacheHit: false,
      }
    }

    lyricCache.set(query, candidates, providerName)

    const best = candidates[0]
    const second = candidates[1]
    const unambiguous =
      candidates.length === 1 || (best.matchScore >= 0.78 && (!second || best.matchScore - second.matchScore >= 0.12))

    if (!unambiguous) {
      return {
        status: best.timestampType === 'word' ? 'WORD_TIMING_AVAILABLE' : 'LINE_TIMING_ONLY',
        message: 'Multiple matching tracks found. Choose the correct match below.',
        provider: providerName,
        track: null,
        candidates,
        failedWordCount: 0,
        cacheHit: false,
      }
    }

    const selected = selectMatchedCandidate(best)
    return {
      ...selected,
      candidates,
      cacheHit: false,
    }
  } catch (error) {
    return {
      status: 'NO_LYRICS',
      message: statusMessageFor('NO_LYRICS'),
      provider: 'timed-provider',
      track: null,
      candidates: [],
      failedWordCount: 0,
      cacheHit: false,
      error: error instanceof Error ? error.message : 'Unable to reach timed lyrics provider.',
    }
  }
}
