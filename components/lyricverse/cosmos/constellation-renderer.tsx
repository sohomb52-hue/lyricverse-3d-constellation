'use client'

import { StarRenderer } from './StarRenderer'
import { ConnectionRenderer } from './ConnectionRenderer'
import type { ConstellationModel } from './constellation-buffers'
import type { CosmosSettings, GestureState } from './types'

interface RendererProps {
  model: ConstellationModel
  settings: CosmosSettings
  gesture: GestureState
}

export function ConstellationRenderer({ model, settings, gesture }: RendererProps) {
  return (
    <>
      <StarRenderer model={model} settings={settings} gesture={gesture} />
      <ConnectionRenderer model={model} settings={settings} />
    </>
  )
}
