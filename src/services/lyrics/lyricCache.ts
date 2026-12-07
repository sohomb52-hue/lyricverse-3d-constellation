import type { LyricMatchCandidate, LyricSearchQuery } from './lyricProvider'

interface CacheEntry {
  candidates: LyricMatchCandidate[]
  provider: string
  expiresAt: number
}

const DEFAULT_TTL_MS = 30 * 60 * 1000
const MAX_CACHE_ENTRIES = 100

class LyricMetadataCache {
  private readonly store = new Map<string, CacheEntry>()

  buildKey(query: LyricSearchQuery): string {
    const title = normalizeKeyPart(query.title)
    const artist = normalizeKeyPart(query.artist ?? '')
    const dur = query.duration && Number.isFinite(query.duration) ? Math.round(query.duration) : 0
    const tid = normalizeKeyPart(query.trackId ?? '')
    return `${tid}|${title}|${artist}|${dur}`
  }

  get(query: LyricSearchQuery): CacheEntry | null {
    const key = this.buildKey(query)
    const entry = this.store.get(key)
    if (!entry) return null
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key)
      return null
    }
    // Refresh recency
    this.store.delete(key)
    this.store.set(key, entry)
    return entry
  }

  set(query: LyricSearchQuery, candidates: LyricMatchCandidate[], provider: string, ttlMs = DEFAULT_TTL_MS) {
    const permitted = candidates.filter((candidate) => candidate.cacheable)
    if (permitted.length === 0) return

    const key = this.buildKey(query)
    if (this.store.size >= MAX_CACHE_ENTRIES && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value
      if (oldestKey) this.store.delete(oldestKey)
    }
    this.store.set(key, {
      candidates: permitted,
      provider,
      expiresAt: Date.now() + ttlMs,
    })
  }

  clear() {
    this.store.clear()
  }
}

function normalizeKeyPart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export const lyricCache = new LyricMetadataCache()
