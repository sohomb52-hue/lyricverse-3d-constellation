'use client'

import { useEffect, useMemo } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { createRng } from '@/lib/lyricverse/rng'
import { setFocusedWord } from '@/lib/lyricverse/state'
import { lyricSynchronizer } from '@/src/engines/lyrics/LyricSynchronizer'
import {
  latestStartedWordIndexAt,
  sampleWordWindowState,
  STATE_GLOW,
  STATE_HALO,
  WORD_STATE_STRIDE,
} from '@/src/engines/lyrics/WordStarEngine'
import type { ConstellationModel } from './constellation-buffers'
import { SupernovaSystem } from './fx/supernova'
import {
  LABEL_FRAGMENT,
  LABEL_VERTEX,
  STAR_FRAGMENT,
  STAR_VERTEX,
  TRAVELER_FRAGMENT,
  TRAVELER_VERTEX,
} from './shaders'
import type { CosmosSettings, GestureState } from './types'

const STAR_BASE_SIZE = 0.72
const STAR_HIT_SCALE = 0.72
const MORPH_RATE = 2.6
const FOCUS_HIGHLIGHT_SECONDS = 3
const FOCUS_ZOOM = -1.6
const RIPPLE_LIFE = 2.6

const WORD_BURST_SLOTS = 24
const PARTICLES_PER_WORD_BURST = 16
const WORD_BURST_COUNT = WORD_BURST_SLOTS * PARTICLES_PER_WORD_BURST
const WORD_BURST_LIFETIME = 0.85

interface StarRendererProps {
  model: ConstellationModel
  settings: CosmosSettings
  gesture: GestureState
}

/** Pooled per-word particle burst emitted whenever a new lyric word star ignites. */
class WordBurstSystem {
  readonly points: THREE.Points
  private readonly geometry = new THREE.BufferGeometry()
  private readonly material: THREE.ShaderMaterial
  private readonly origins = new Float32Array(WORD_BURST_COUNT * 3)
  private readonly velocities = new Float32Array(WORD_BURST_COUNT * 3)
  private readonly startTimes = new Float32Array(WORD_BURST_SLOTS).fill(-999)
  private readonly positions = new Float32Array(WORD_BURST_COUNT * 3)
  private readonly alphas = new Float32Array(WORD_BURST_COUNT)
  private readonly sizes = new Float32Array(WORD_BURST_COUNT)
  private readonly rng = createRng(0x3f91)
  private cursor = 0

  constructor(pixelRatio: number) {
    const posAttr = new THREE.BufferAttribute(this.positions, 3)
    posAttr.setUsage(THREE.DynamicDrawUsage)
    const alphaAttr = new THREE.BufferAttribute(this.alphas, 1)
    alphaAttr.setUsage(THREE.DynamicDrawUsage)
    const sizeAttr = new THREE.BufferAttribute(this.sizes, 1)
    sizeAttr.setUsage(THREE.DynamicDrawUsage)

    this.geometry.setAttribute('position', posAttr)
    this.geometry.setAttribute('aAlpha', alphaAttr)
    this.geometry.setAttribute('aSize', sizeAttr)

    this.material = new THREE.ShaderMaterial({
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

    this.points = new THREE.Points(this.geometry, this.material)
    this.points.frustumCulled = false
    this.points.renderOrder = 3
  }

  spawn(x: number, y: number, z: number, time: number, strength: number) {
    const slot = this.cursor
    this.cursor = (this.cursor + 1) % WORD_BURST_SLOTS
    this.startTimes[slot] = time

    const base = slot * PARTICLES_PER_WORD_BURST
    for (let k = 0; k < PARTICLES_PER_WORD_BURST; k++) {
      const idx = base + k
      const o = idx * 3
      const theta = this.rng() * Math.PI * 2
      const phi = this.rng() * 2 - 1
      const radial = Math.sqrt(Math.max(0, 1 - phi * phi))
      const speed = (0.7 + this.rng() * 1.45) * strength

      this.origins[o] = x
      this.origins[o + 1] = y
      this.origins[o + 2] = z
      this.velocities[o] = Math.cos(theta) * radial * speed
      this.velocities[o + 1] = Math.sin(theta) * radial * speed
      this.velocities[o + 2] = phi * speed
      this.sizes[idx] = 0.08 + this.rng() * 0.08
    }
  }

  reset() {
    this.startTimes.fill(-999)
    this.alphas.fill(0)
    this.geometry.attributes.aAlpha.needsUpdate = true
  }

  update(time: number, color: string, pixelRatio: number) {
    this.material.uniforms.uColor.value.set(color)
    this.material.uniforms.uPixelRatio.value = pixelRatio

    for (let slot = 0; slot < WORD_BURST_SLOTS; slot++) {
      const age = time - this.startTimes[slot]
      const active = age >= 0 && age < WORD_BURST_LIFETIME
      const base = slot * PARTICLES_PER_WORD_BURST

      if (!active) {
        for (let k = 0; k < PARTICLES_PER_WORD_BURST; k++) {
          this.alphas[base + k] = 0
        }
        continue
      }

      const progress = age / WORD_BURST_LIFETIME
      const easeOut = 1 - Math.pow(1 - progress, 2.2)
      const alpha = (1 - progress) * (1 - progress) * 0.9

      for (let k = 0; k < PARTICLES_PER_WORD_BURST; k++) {
        const idx = base + k
        const o = idx * 3
        this.positions[o] = this.origins[o] + this.velocities[o] * easeOut
        this.positions[o + 1] = this.origins[o + 1] + this.velocities[o + 1] * easeOut
        this.positions[o + 2] = this.origins[o + 2] + this.velocities[o + 2] * easeOut
        this.alphas[idx] = alpha
      }
    }

    this.geometry.attributes.position.needsUpdate = true
    this.geometry.attributes.aAlpha.needsUpdate = true
    this.geometry.attributes.aSize.needsUpdate = true
  }

  dispose() {
    this.geometry.dispose()
    this.material.dispose()
  }
}

interface StarObjects {
  stars: THREE.InstancedMesh
  labels: THREE.InstancedMesh
  labelMaterial: THREE.ShaderMaterial
  stateAttributes: THREE.InstancedBufferAttribute[]
  colorAttributes: THREE.InstancedBufferAttribute[]
  wordBursts: WordBurstSystem
  supernova: SupernovaSystem
  dispose: () => void
}

export function StarRenderer({ model, settings, gesture }: StarRendererProps) {
  const supernovaParticles = settings.quality.supernovaParticles
  const pixelRatio = settings.quality.pixelRatio
  const objects = useMemo(
    () => buildStarObjects(model, supernovaParticles, pixelRatio),
    [model, supernovaParticles, pixelRatio],
  )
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

    if (scratch.lastTime !== null && (time < scratch.lastTime || time - scratch.lastTime > 1.5)) {
      objects.wordBursts.reset()
      if (time < scratch.lastTime) {
        model.ripples.ripples.forEach((ripple) => {
          ripple.active = false
        })
      }
    }
    scratch.lastTime = time

    const morph = 1 - Math.exp(-dt * (reduceMotion ? 1.4 : MORPH_RATE))
    const targets = model.layout.targets[mode]
    const spin = mode === 'galaxy' ? time * 0.045 : 0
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
    if (isWave && !reduceMotion) {
      for (let i = 0; i < count; i++) {
        const o = i * 3
        displaced[o + 1] += Math.sin(displaced[o] * 0.45 + time * 1.35 + i * 0.18) * 0.28 * amplitude
      }
    }

    for (const event of model.tracker.poll(time)) {
      if (event.kind === 'word-start') {
        const o = event.index * 3
        if (!reduceMotion) {
          objects.wordBursts.spawn(displaced[o], displaced[o + 1], displaced[o + 2], time, amplitude)
        }
        if (rippleOn) {
          model.ripples.spawn(displaced[o], displaced[o + 1], displaced[o + 2], time, {
            speed: isWave ? 4.2 : 5.5,
            width: isWave ? 1.8 : 1.1,
            amplitude: 0.42 * amplitude * (isWave ? 1.8 : 1),
            life: isWave ? RIPPLE_LIFE * 1.4 : RIPPLE_LIFE,
          })
        }
      } else if (event.kind === 'supernova' && effects.supernova && !reduceMotion) {
        const range = model.lineRanges[event.lineIndex]
        if (range && range.to >= 0) {
          const o = range.from * 3
          scratch.origin.set(displaced[o], displaced[o + 1], displaced[o + 2])
          const strength = amplitude * (event.reason === 'chorus' ? 1.3 : 1)
          objects.supernova.trigger(scratch.origin, palette.supernova, palette.ring, strength)
        }
      }
    }

    if (rippleOn) model.ripples.displace(displaced, count, time)

    const focusIndex = focused?.index ?? -1
    const focusBoost = focused ? Math.max(0, 1 - (time - focused.pickedAt) / FOCUS_HIGHLIGHT_SECONDS) : 0
    const latestIdx = latestStartedWordIndexAt(song.words, time)

    for (let i = 0; i < count; i++) {
      const s = i * WORD_STATE_STRIDE
      sampleWordWindowState(song.words, i, latestIdx, time, states, s)

      if (i === focusIndex && focusBoost > 0) {
        states[s + STATE_GLOW] = Math.min(1, states[s + STATE_GLOW] + focusBoost * 0.85)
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

    objects.wordBursts.points.visible = count > 0 && !reduceMotion
    if (objects.wordBursts.points.visible) {
      objects.wordBursts.update(time, palette.halo, settings.quality.pixelRatio)
    }

    objects.supernova.group.visible = effects.supernova
    objects.supernova.update(dt)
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
      <primitive object={objects.wordBursts.points} />
      <primitive object={objects.supernova.group} />
    </>
  )
}

function buildStarObjects(
  model: ConstellationModel,
  supernovaParticles: number,
  pixelRatio: number,
): StarObjects {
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
  atlasTexture.generateMipmaps = false
  atlasTexture.minFilter = THREE.LinearFilter
  atlasTexture.magFilter = THREE.LinearFilter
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

  const wordBursts = new WordBurstSystem(pixelRatio)
  const supernova = new SupernovaSystem(supernovaParticles)

  return {
    stars,
    labels,
    labelMaterial,
    stateAttributes: [starState, labelState],
    colorAttributes: [starColor, labelColor],
    wordBursts,
    supernova,
    dispose: () => {
      starGeometry.dispose()
      starMaterial.dispose()
      labelGeometry.dispose()
      labelMaterial.dispose()
      atlasTexture.dispose()
      wordBursts.dispose()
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
    lastTime: null as number | null,
  }
}
