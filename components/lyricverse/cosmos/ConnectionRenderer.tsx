'use client'

import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MODES } from '@/lib/lyricverse/constellation/layout'
import { lyricSynchronizer } from '@/src/engines/lyrics/LyricSynchronizer'
import { computeWindowFade, latestStartedWordIndexAt } from '@/src/engines/lyrics/WordStarEngine'
import type { ConstellationMode } from '@/lib/lyricverse/types'
import type { ConstellationModel, EdgeBuffers } from './constellation-buffers'
import { LINE_FRAGMENT, LINE_VERTEX, TRAVELER_FRAGMENT, TRAVELER_VERTEX } from './shaders'
import type { CosmosSettings } from './types'

const LINE_FADE_RATE = 3.2
const TRAVELER_MAX_EDGES = 28
const TRAVELERS_PER_EDGE = 3
const TRAVELER_CAPACITY = TRAVELER_MAX_EDGES * TRAVELERS_PER_EDGE
const EDGE_TRAVEL_SECONDS = 1.25

interface ConnectionRendererProps {
  model: ConstellationModel
  settings: CosmosSettings
}

interface LineHandle {
  object: THREE.LineSegments
  material: THREE.ShaderMaterial
  edges: EdgeBuffers
  fade: number
}

interface TravelerPool {
  points: THREE.Points
  geometry: THREE.BufferGeometry
  material: THREE.ShaderMaterial
  positions: Float32Array
  alphas: Float32Array
  sizes: Float32Array
  dispose: () => void
}

interface ConnectionObjects {
  lines: Record<ConstellationMode, LineHandle>
  travelers: TravelerPool
  dispose: () => void
}

export function ConnectionRenderer({ model, settings }: ConnectionRendererProps) {
  const pixelRatio = settings.quality.pixelRatio
  const objects = useMemo(() => buildConnectionObjects(model, pixelRatio), [model, pixelRatio])

  useEffect(() => () => objects.dispose(), [objects])

  useFrame((_, delta) => {
    const { mode, palette, reduceMotion, song } = settings
    const time = lyricSynchronizer.getTime()
    const dt = Math.min(delta, 0.05)
    const { displaced } = model
    const latestIdx = latestStartedWordIndexAt(song.words, time)
    const { minVisibleIndex, trailingFade } = computeWindowFade(song.words, latestIdx, time)

    for (const current of MODES) {
      const handle = objects.lines[current]
      const target = current === mode ? 1 : 0
      handle.fade += (target - handle.fade) * (1 - Math.exp(-dt * LINE_FADE_RATE))
      handle.material.uniforms.uTime.value = time
      handle.material.uniforms.uOpacity.value = handle.fade
      handle.material.uniforms.uColor.value.set(palette.line)
      handle.material.uniforms.uMinIndex.value = minVisibleIndex
      handle.material.uniforms.uTrailingFade.value = trailingFade
      handle.object.visible = handle.fade > 0.003 && handle.edges.count > 0
      if (handle.object.visible) {
        writeEdgePositions(handle.edges, displaced)
        handle.edges.geometry.attributes.position.needsUpdate = true
      }
    }

    const activeEdges = objects.lines[mode].edges
    updateTravelerParticles(
      objects.travelers,
      activeEdges,
      displaced,
      song.words,
      minVisibleIndex,
      time,
      palette.halo,
      pixelRatio,
      reduceMotion,
    )
  })

  return (
    <>
      {MODES.map((mode) => (
        <primitive key={mode} object={objects.lines[mode].object} />
      ))}
      <primitive object={objects.travelers.points} />
    </>
  )
}

function buildConnectionObjects(model: ConstellationModel, pixelRatio: number): ConnectionObjects {
  const lines = {} as Record<ConstellationMode, LineHandle>
  for (const mode of MODES) {
    const edges = model.edges[mode]
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color() },
        uMinIndex: { value: 0 },
        uTrailingFade: { value: 1 },
      },
      vertexShader: LINE_VERTEX,
      fragmentShader: LINE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const object = new THREE.LineSegments(edges.geometry, material)
    object.frustumCulled = false
    lines[mode] = { object, material, edges, fade: 0 }
  }

  const travelers = createTravelerPool(pixelRatio)

  return {
    lines,
    travelers,
    dispose: () => {
      for (const mode of MODES) lines[mode].material.dispose()
      travelers.dispose()
    },
  }
}

function createTravelerPool(pixelRatio: number): TravelerPool {
  const positions = new Float32Array(TRAVELER_CAPACITY * 3)
  const alphas = new Float32Array(TRAVELER_CAPACITY)
  const sizes = new Float32Array(TRAVELER_CAPACITY)

  const geometry = new THREE.BufferGeometry()
  const posAttr = new THREE.BufferAttribute(positions, 3)
  posAttr.setUsage(THREE.DynamicDrawUsage)
  const alphaAttr = new THREE.BufferAttribute(alphas, 1)
  alphaAttr.setUsage(THREE.DynamicDrawUsage)
  const sizeAttr = new THREE.BufferAttribute(sizes, 1)
  sizeAttr.setUsage(THREE.DynamicDrawUsage)

  geometry.setAttribute('position', posAttr)
  geometry.setAttribute('aAlpha', alphaAttr)
  geometry.setAttribute('aSize', sizeAttr)

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#ffffff') },
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: TRAVELER_VERTEX,
    fragmentShader: TRAVELER_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })

  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 3

  return {
    points,
    geometry,
    material,
    positions,
    alphas,
    sizes,
    dispose: () => {
      geometry.dispose()
      material.dispose()
    },
  }
}

function writeEdgePositions(edges: EdgeBuffers, source: Float32Array) {
  const { pairs, positions, count } = edges
  for (let e = 0; e < count; e++) {
    const a = pairs[e * 2] * 3
    const b = pairs[e * 2 + 1] * 3
    const o = e * 6
    positions[o] = source[a]
    positions[o + 1] = source[a + 1]
    positions[o + 2] = source[a + 2]
    positions[o + 3] = source[b]
    positions[o + 4] = source[b + 1]
    positions[o + 5] = source[b + 2]
  }
}

/**
 * Deterministic moving light particles along chronological connections (`prev -> curr`).
 * Computes exact positions from `time` so pause/resume and seek work cleanly.
 */
function updateTravelerParticles(
  pool: TravelerPool,
  edges: EdgeBuffers,
  displaced: Float32Array,
  words: { start: number }[],
  minVisibleIndex: number,
  time: number,
  color: string,
  pixelRatio: number,
  reduceMotion: boolean,
) {
  pool.points.visible = edges.count > 0 && !reduceMotion
  if (!pool.points.visible) return

  pool.material.uniforms.uColor.value.set(color)
  pool.material.uniforms.uPixelRatio.value = pixelRatio
  pool.alphas.fill(0)

  let slot = 0
  for (let e = 0; e < edges.count && slot < TRAVELER_MAX_EDGES; e++) {
    const fromIdx = edges.pairs[e * 2]
    const toIdx = edges.pairs[e * 2 + 1]
    if (fromIdx < minVisibleIndex) continue
    const start = words[toIdx]?.start ?? Infinity
    const age = time - start
    if (age < 0 || age > EDGE_TRAVEL_SECONDS) continue

    const ax = displaced[fromIdx * 3]
    const ay = displaced[fromIdx * 3 + 1]
    const az = displaced[fromIdx * 3 + 2]
    const bx = displaced[toIdx * 3]
    const by = displaced[toIdx * 3 + 1]
    const bz = displaced[toIdx * 3 + 2]

    for (let k = 0; k < TRAVELERS_PER_EDGE; k++) {
      const idx = slot * TRAVELERS_PER_EDGE + k
      const delay = k * 0.14
      const localAge = age - delay
      if (localAge <= 0) continue

      const t = Math.min(1, localAge / (EDGE_TRAVEL_SECONDS - delay))
      const arc = Math.sin(t * Math.PI) * 0.08 * (k === 1 ? 1 : -1)
      const o = idx * 3
      pool.positions[o] = ax + (bx - ax) * t
      pool.positions[o + 1] = ay + (by - ay) * t + arc
      pool.positions[o + 2] = az + (bz - az) * t
      pool.alphas[idx] = Math.sin(t * Math.PI) * (k === 0 ? 1 : 0.72)
      pool.sizes[idx] = k === 0 ? 0.14 : 0.095
    }

    slot++
  }

  pool.geometry.attributes.position.needsUpdate = true
  pool.geometry.attributes.aAlpha.needsUpdate = true
  pool.geometry.attributes.aSize.needsUpdate = true
}
