'use client'

import { PALETTES } from '@/lib/lyricverse/constellation/palettes'
import { useUiState } from '@/lib/lyricverse/state'
import { StarChart2D } from './StarChart2D'

export function CosmosCanvas() {
  const ui = useUiState()
  const palette = PALETTES[ui.theme]

  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
      <StarChart2D palette={palette} />
    </div>
  )
}
