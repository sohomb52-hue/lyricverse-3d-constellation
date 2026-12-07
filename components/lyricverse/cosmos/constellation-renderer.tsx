'use client'

import { useEffect, useMemo } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { MODES } from '@/lib/lyricverse/constellation/layout'
import { sampleWord, STATE_GLOW, STATE_HALO, WORD_STATE_STRIDE } from '@/lib/lyricverse/constellation/word-state'
import { lyricSynchronizer } from '@/src/engines/lyrics/LyricSynchronizer'
import { setFocusedWord } from '@/lib/lyricverse/state'
import type { ConstellationMode } from '@/lib/lyricverse/types'
import type { ConstellationModel, EdgeBuffers } from './constellation-buffers'
import { SupernovaSystem } from './fx/supernova'
import { LABEL_FRAGMENT, LABEL_VERTEX, LINE_FRAGMENT, LINE_VERTEX, STAR_FRAGMENT, STAR_VERTEX } from './shaders'
import type { CosmosSettings, GestureState } from './types'

const STAR_BASE_SIZE = 0.52
const STAR_HIT_SCALE = 0.72
const MORPH_RATE = 2.6
const LINE_FADE_RATE = 3
const FOCUS_HIGHLIGHT_SECONDS = 3
const FOCUS_ZOOM = -1.6
const RIPPLE_LIFE = 2.6

interface RendererProps {
  model: ConstellationModel
  settings: CosmosSettings
  gesture: GestureState
}

interface LineHandle {
  object: THREE.LineSegments
  material: THREE.ShaderMaterial
  edges: EdgeBuffers
  fade: number
}

interface ConstellationObjects {
  stars: THREE.InstancedMesh
  labels: THREE.InstancedMesh
  labelMaterial: THREE.ShaderMaterial
  stateAttributes: THREE.InstancedBufferAttribute[]
  colorAttributes: THREE.InstancedBufferAttribute[]
  lines: Record<ConstellationMode, LineHandle>
  supernova: SupernovaSystem
  dispose: () => void
}

export function ConstellationRenderer({ model, settings, gesture }: RendererProps) {
  const supernovaParticles = settings.quality.supernovaParticles
  const objects = useMemo(() => buildObjects(model, supernovaParticles), [model, supernovaParticles])
  const scratch = useMemo(createScratch, [])

  useEffect(() => () => objects.dispose(), [objects])

  useFrame((_, delta) => {
    const { song, mode, palette, reduceMotion, effects, animationIntensity, labelsVisible, focused } = settings
    const time = lyricSynchronizer.getTime()
    const dt = Math.min(delta, 0.05)
    const { positions, displaced, states, colors, inChorus, wordCount: count } = model
    const amplitude = animationIntensity * (reduceMotion ? 0.3 : 1)
    const rippleOn = !reduceMotion && (effects.gravity || mode === 'wave')
    const isWave = mode === 'wave'

    for (const event of model.tracker.poll(time)) {
      if (event.kind === 'word-start' && rippleOn) {
        const o = event.index * 3
        model.ripples.spawn(positions[o], positions[o + 1], positions[o + 2], time, {
          speed: isWave ? 4.2 : 5.5,
          width: isWave ? 1.8 : 1.1,
          amplitude: 0.42 * amplitude * (isWave ? 1.8 : 1),
          life: isWave ? RIPPLE_LIFE * 1.4 : RIPPLE_LIFE,
        })
      } else if (event.kind === 'supernova' && effects.supernova && !reduceMotion) {
        const range = model.lineRanges[event.lineIndex]
        if (range && range.to >= 0) {
          const o = range.from * 3
          scratch.origin.set(positions[o], positions[o + 1], positions[o + 2])
          const strength = amplitude * (event.reason === 'chorus' ? 1.3 : 1)
          objects.supernova.trigger(scratch.origin, palette.supernova, palette.ring, strength)
        }
      }
    }

    const morph = 1 - Math.exp(-dt * (reduceMotion ? 1.4 : MORPH_RATE))
    const targets = model.layout.targets[mode]
    const spin = mode === 'galaxy' ? time * 0.05 : 0
    const cos = Math.cos(spin)
    const sin = Math.sin(spin)

    for (let i = 0; i < count; i++) {
      const o = i * 3
      const tx = targets[o] * cos + targets[o + 2] * sin
      const tz = -targets[o] * sin + targets[o + 2] * cos
      positions[o] += (tx - positions[o]) * morph
      positions[o + 1] += (targets[o + 1] - positions[o + 1]) * morph
      positions[o + 2] += (tz - positions[o + 2]) * morph
    }

    displaced.set(positions)
    if (rippleOn) model.ripples.displace(displaced, count, time)

    const focusIndex = focused?.index ?? -1
    const focusBoost = focused ? Math.max(0, 1 - (time - focused.pickedAt) / FOCUS_HIGHLIGHT_SECONDS) : 0

    for (let i = 0; i < count; i++) {
      const s = i * WORD_STATE_STRIDE
      sampleWord(song.words[i], time, states, s)

      if (i === focusIndex && focusBoost > 0) {
        states[s + STATE_GLOW] = Math.min(1, states[s + STATE_GLOW] + focusBoost * 0.8)
        states[s + STATE_HALO] = Math.max(states[s + STATE_HALO], focusBoost)
      }

      scratch.base.set(inChorus[i] ? palette.chorus : palette.word)
      scratch.halo.set(palette.halo)
      scratch.base.lerp(scratch.halo, states[s + STATE_HALO])
      colors[i * 3] = scratch.base.r
      colors[i * 3 + 1] = scratch.base.g
      colors[i * 3 + 2] = scratch.base.b

      const o = i * 3
      scratch.matrix.setPosition(displaced[o], displaced[o + 1], displaced[o + 2])
      objects.stars.setMatrixAt(i, scratch.matrix)
    }

    objects.stateAttributes.forEach((attribute) => (attribute.needsUpdate = true))
    objects.colorAttributes.forEach((attribute) => (attribute.needsUpdate = true))
    objects.stars.instanceMatrix.needsUpdate = true
    objects.labelMaterial.uniforms.uLabels.value = labelsVisible ? 1 : 0
    objects.stars.visible = count > 0
    objects.labels.visible = count > 0
    objects.supernova.group.visible = effects.supernova
    objects.supernova.update(dt)

    for (const current of MODES) {
      const handle = objects.lines[current]
      const target = current === mode ? 1 : 0
      handle.fade += (target - handle.fade) * (1 - Math.exp(-dt * LINE_FADE_RATE))
      handle.material.uniforms.uTime.value = time
      handle.material.uniforms.uOpacity.value = handle.fade
      handle.material.uniforms.uColor.value.set(palette.line)
      handle.object.visible = handle.fade > 0.003 && handle.edges.count > 0
      if (handle.object.visible) {
        writeEdgePositions(handle.edges, displaced)
        handle.edges.geometry.attributes.position.needsUpdate = true
      }
    }
  })

  const handlePick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    const index = event.instanceId
    if (index === undefined) return
    const word = settings.song.words[index]
    if (!word) return
    gesture.zoomTarget = FOCUS_ZOOM
    void setFocusedWord({ index, text: word.text, pickedAt: lyricSynchronizer.getTime() })
  }

  return (
    <>
      <primitive object={objects.stars} onClick={handlePick} />
      <primitive object={objects.labels} />
      {MODES.map((mode) => (
        <primitive key={mode} object={objects.lines[mode].object} />
      ))}
      <primitive object={objects.supernova.group} />
    </>
  )
}

function buildObjects(model: ConstellationModel, supernovaParticles: number): ConstellationObjects {
  const count = model.wordCount

  const starGeometry = new THREE.PlaneGeometry(1, 1)
  const starState = new THREE.InstancedBufferAttribute(model.states, WORD_STATE_STRIDE)
  const starColor = new THREE.InstancedBufferAttribute(model.colors, 3)
  starGeometry.setAttribute('aState', starState)
  starGeometry.setAttribute('aColor', starColor)
  const starMaterial = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: STAR_BASE_SIZE } },
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const stars = new THREE.InstancedMesh(starGeometry, starMaterial, count)
  stars.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  stars.frustumCulled = false
  stars.renderOrder = 1

  const labelGeometry = new THREE.PlaneGeometry(1, 1)
  const labelState = new THREE.InstancedBufferAttribute(model.states, WORD_STATE_STRIDE)
  const labelColor = new THREE.InstancedBufferAttribute(model.colors, 3)
  labelGeometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(model.labelCells, 4))
  labelGeometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(model.labelSizes, 2))
  labelGeometry.setAttribute('aState', labelState)
  labelGeometry.setAttribute('aColor', labelColor)
  const atlasTexture = new THREE.CanvasTexture(model.atlas.canvas)
  const labelMaterial = new THREE.ShaderMaterial({
    uniforms: { uAtlas: { value: atlasTexture }, uLabels: { value: 1 } },
    vertexShader: LABEL_VERTEX,
    fragmentShader: LABEL_FRAGMENT,
    transparent: true,
    depthWrite: false,
  })
  const labels = new THREE.InstancedMesh(labelGeometry, labelMaterial, count)
  labels.instanceMatrix = stars.instanceMatrix
  labels.frustumCulled = false
  labels.renderOrder = 2

  const lines = {} as Record<ConstellationMode, LineHandle>
  for (const mode of MODES) {
    const edges = model.edges[mode]
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color() },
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

  const supernova = new SupernovaSystem(supernovaParticles)

  return {
    stars,
    labels,
    labelMaterial,
    stateAttributes: [starState, labelState],
    colorAttributes: [starColor, labelColor],
    lines,
    supernova,
    dispose: () => {
      starGeometry.dispose()
      starMaterial.dispose()
      labelGeometry.dispose()
      labelMaterial.dispose()
      atlasTexture.dispose()
      for (const mode of MODES) lines[mode].material.dispose()
      supernova.dispose()
    },
  }
}

function createScratch() {
  return {
    matrix: new THREE.Matrix4().makeScale(STAR_HIT_SCALE, STAR_HIT_SCALE, STAR_HIT_SCALE),
    base: new THREE.Color(),
    halo: new THREE.Color(),
    origin: new THREE.Vector3(),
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
