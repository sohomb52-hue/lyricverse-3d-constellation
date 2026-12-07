import type { QualitySetting, QualityTier } from './types'

export interface QualityProfile {
  pixelRatio: number
  dustStars: number
  nebulaLayers: number
  glassSpheres: boolean
  shootingStars: number
  supernovaParticles: number
  supernovaRings: number
}

export const QUALITY_PROFILES: Record<QualityTier, QualityProfile> = {
  low: {
    pixelRatio: 1,
    dustStars: 700,
    nebulaLayers: 1,
    glassSpheres: false,
    shootingStars: 4,
    supernovaParticles: 500,
    supernovaRings: 2,
  },
  balanced: {
    pixelRatio: 1.5,
    dustStars: 1600,
    nebulaLayers: 2,
    glassSpheres: false,
    shootingStars: 6,
    supernovaParticles: 1200,
    supernovaRings: 3,
  },
  high: {
    pixelRatio: 2,
    dustStars: 2800,
    nebulaLayers: 3,
    glassSpheres: true,
    shootingStars: 8,
    supernovaParticles: 2200,
    supernovaRings: 3,
  },
}

export function detectQualityTier(): QualityTier {
  if (typeof window === 'undefined') return 'balanced'
  const constrained = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768
  if (constrained) return 'low'
  const cores = navigator.hardwareConcurrency ?? 4
  return cores <= 4 ? 'balanced' : 'high'
}

export function resolveQuality(setting: QualitySetting, detected: QualityTier): QualityTier {
  return setting === 'auto' ? detected : setting
}

export function supportsWebGL() {
  if (typeof document === 'undefined') return true
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}
