'use client'

import { PALETTES } from '@/lib/lyricverse/constellation/palettes'
import { useSong, useSynchronizerSnapshot, useUiState } from '@/lib/lyricverse/state'
import { SongThumbnailBackdrop, resolveSongBackdropCandidates } from './SongThumbnailBackdrop'
import { StarChart2D } from './StarChart2D'

export function CosmosCanvas() {
  const ui = useUiState()
  const song = useSong()
  const snap = useSynchronizerSnapshot()
  const palette = PALETTES[ui.theme]
  const hasBackdropImage = resolveSongBackdropCandidates(song, snap).length > 0

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 overflow-hidden"
      style={{ backgroundColor: palette.backdrop }}
    >
      <SongThumbnailBackdrop palette={palette} />
      <StarChart2D palette={palette} hasBackdropImage={hasBackdropImage} />
    </div>
  )
}
