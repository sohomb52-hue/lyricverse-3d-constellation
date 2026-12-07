import * as THREE from 'three'
import { detectQualityTier, supportsWebGL } from './quality'
import { lyricSynchronizer } from '@/src/engines/lyrics/LyricSynchronizer'

export interface CosmosInitState {
  initialized: boolean
  initializedAt: number | null
  webglSupported: boolean
  qualityTier: ReturnType<typeof detectQualityTier>
  reason: string | null
}

let initState: CosmosInitState = {
  initialized: false,
  initializedAt: null,
  webglSupported: false,
  qualityTier: 'balanced',
  reason: null,
}

/**
 * Explicit 3D scene pre-initialization triggered on "Enter the universe" click
 * and verified on CosmosCanvas mount.
 */
export function initializeCosmosScene(reason = 'manual'): CosmosInitState {
  const webglSupported = typeof window !== 'undefined' ? supportsWebGL() : false
  const qualityTier = detectQualityTier()

  THREE.Cache.enabled = true
  lyricSynchronizer.syncNow(false)

  initState = {
    initialized: true,
    initializedAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    webglSupported,
    qualityTier,
    reason,
  }

  console.log('[LYRICVERSE] initializeCosmosScene() executed', initState)
  return initState
}

export function getCosmosInitState(): CosmosInitState {
  return initState
}
