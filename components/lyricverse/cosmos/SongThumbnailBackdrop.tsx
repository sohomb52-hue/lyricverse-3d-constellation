'use client'

import { useEffect, useMemo, useState } from 'react'
import type { Palette } from '@/lib/lyricverse/constellation/palettes'
import { useSong, useSynchronizerSnapshot } from '@/lib/lyricverse/state'
import type { Song } from '@/lib/lyricverse/types'
import type { SynchronizerSnapshot } from '@/src/engines/lyrics/types'

const FALLBACK_COVER_URL = '/assets/covers/cosmos-prism.jpg'

export function resolveSongBackdropCandidates(song: Song, snap: SynchronizerSnapshot): string[] {
  const candidates: string[] = []
  const pushUnique = (url?: string | null) => {
    const trimmed = url?.trim()
    if (!trimmed) return
    if (!candidates.includes(trimmed)) {
      candidates.push(trimmed)
    }
  }

  const videoId = song.youtubeVideo?.videoId || snap.youtubeVideo?.videoId
  if (song.origin === 'youtube' || snap.activeKind === 'youtube') {
    if (videoId) {
      // Try crisp 16:9 HD thumbnail first, then YouTube metadata URL and zero-letterbox mqdefault
      pushUnique(`https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`)
      pushUnique(`https://i.ytimg.com/vi/${videoId}/sddefault.jpg`)
      pushUnique(`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`)
    }
    pushUnique(song.thumbnailUrl)
    pushUnique(song.youtubeVideo?.thumbnailUrl)
    pushUnique(snap.youtubeVideo?.thumbnailUrl)
    pushUnique(FALLBACK_COVER_URL)
    return candidates
  }

  if (song.thumbnailUrl) {
    pushUnique(song.thumbnailUrl)
    pushUnique(FALLBACK_COVER_URL)
    return candidates
  }

  if (song.origin === 'audio' || song.origin === 'lrc' || snap.activeKind === 'audio') {
    pushUnique(FALLBACK_COVER_URL)
    return candidates
  }

  return candidates
}

/**
 * Renders the active playing song's thumbnail at full crisp 100% opacity
 * on top of a solid dark backing layer behind the 2D Star-Chart stage.
 */
export function SongThumbnailBackdrop({ palette }: { palette: Palette }) {
  const song = useSong()
  const snap = useSynchronizerSnapshot()

  const candidates = useMemo(() => resolveSongBackdropCandidates(song, snap), [song, snap])
  const signature = candidates.join('|')
  const [candidateIndex, setCandidateIndex] = useState(0)

  useEffect(() => {
    setCandidateIndex(0)
  }, [signature])

  const activeUrl = candidates[candidateIndex] ?? null

  function advanceCandidate() {
    setCandidateIndex((prev) => (prev + 1 < candidates.length ? prev + 1 : prev))
  }

  return (
    <div
      data-testid="song-thumbnail-backdrop"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden opacity-100 select-none"
      style={{ backgroundColor: palette.backdrop }}
    >
      {activeUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={activeUrl}
          src={activeUrl}
          alt=""
          data-testid="song-thumbnail-image"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={(event) => {
            const img = event.currentTarget
            // YouTube returns a 120x90 grey placeholder when maxresdefault/sddefault is absent
            if (
              (img.src.includes('maxresdefault.jpg') || img.src.includes('sddefault.jpg')) &&
              img.naturalWidth <= 120
            ) {
              advanceCandidate()
            }
          }}
          onError={() => {
            if (candidateIndex + 1 < candidates.length) {
              advanceCandidate()
            }
          }}
          className="block size-full object-cover object-center opacity-100"
        />
      )}
    </div>
  )
}
