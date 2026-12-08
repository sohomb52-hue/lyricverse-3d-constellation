'use client'

import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import gsap from 'gsap'
import * as THREE from 'three'
import { MODE_CAMERA_DISTANCE } from '@/lib/lyricverse/constellation/palettes'
import { lyricSynchronizer } from '@/src/engines/lyrics/LyricSynchronizer'
import { computeWindowFade, latestStartedWordIndexAt } from '@/src/engines/lyrics/WordStarEngine'
import { Aurora, FloatingObjects, LightWaves, Nebula, ShootingStars, Starfield } from './CosmicEnvironment'
import { ConstellationRenderer } from './constellation-renderer'
import { cameraMomentAt } from './CameraChoreography'
import type { ConstellationModel } from './constellation-buffers'
import type { CosmosSettings, GestureState } from './types'

const ENTRANCE_DISTANCE = 9
const FOCUS_FALLBACK = new THREE.Vector3(0, 0, 0)

export function CosmosScene({ settings, gesture }: { settings: CosmosSettings; gesture: GestureState }) {
  const { palette, quality, effects, reduceMotion, animationIntensity, model } = settings

  return (
    <>
      <color attach="background" args={[palette.backdrop]} />
      <fogExp2 attach="fog" args={[palette.backdrop, 0.008]} />
      <ambientLight intensity={0.45} />
      <hemisphereLight args={[palette.accent, palette.backdrop, 0.55]} />
      <directionalLight position={[6, 8, 5]} intensity={1.1} color={palette.accent} />

      <CameraRig settings={settings} gesture={gesture} />

      <Starfield
        count={quality.dustStars}
        palette={palette}
        reduceMotion={reduceMotion}
        pixelRatio={quality.pixelRatio}
      />
      {effects.nebula && <Nebula palette={palette} layers={quality.nebulaLayers} intensity={animationIntensity} />}
      {effects.nebula && !reduceMotion && <LightWaves palette={palette} intensity={animationIntensity} />}
      {effects.aurora && <Aurora palette={palette} intensity={animationIntensity} />}
      {effects.floatingObjects && <FloatingObjects palette={palette} glass={quality.glassSpheres} />}
      {effects.shootingStars && (
        <ShootingStars palette={palette} capacity={quality.shootingStars} enabled={!reduceMotion} />
      )}

      {model && <ConstellationRenderer model={model} settings={settings} gesture={gesture} />}
    </>
  )
}

/**
 * Front-facing 2D camera rig: stays perpendicular to the z = 0 constellation plane
 * so words and lines render as a true distortion-free 2D constellation while
 * smoothly panning and zooming across active lyrics and pulling back at song end.
 */
function CameraRig({ settings, gesture }: { settings: CosmosSettings; gesture: GestureState }) {
  const { camera, pointer } = useThree()
  const entrance = useRef({ value: 1 })
  const zoom = useRef(0)
  const focus = useRef(new THREE.Vector3(0, 0, 0))
  const lookAt = useRef(new THREE.Vector3(0, 0, 0))
  const eye = useRef(new THREE.Vector3(0, 0, 15))
  const focusTarget = useRef(new THREE.Vector3())
  const wordPos = useRef(new THREE.Vector3())

  useEffect(() => {
    const dolly = gsap.fromTo(entrance.current, { value: 1 }, { value: 0, duration: 3.4, ease: 'power3.out' })
    return () => {
      dolly.kill()
    }
  }, [])

  useFrame((_, delta) => {
    const { song, model, mode, reduceMotion, cameraIntensity } = settings
    const dt = Math.min(delta, 0.05)
    const time = lyricSynchronizer.getTime()
    const motion = reduceMotion ? 0.3 : 1
    const intensity = cameraIntensity * motion
    const moment = cameraMomentAt(song, time)

    zoom.current = THREE.MathUtils.damp(zoom.current, gesture.zoomTarget, 2.4, dt)

    if (model && model.wordCount > 0) {
      const latestIdx = latestStartedWordIndexAt(song.words, time)
      if (moment.targetMode === 'full-constellation' && latestIdx >= 0) {
        averagePosition(model, 0, latestIdx, focusTarget.current)
      } else if (latestIdx < 0 || moment.targetMode === 'first-word') {
        const p = model.displaced
        focusTarget.current.set(p[0], p[1], 0)
      } else {
        const { minVisibleIndex } = computeWindowFade(song.words, latestIdx, time)
        averagePosition(model, minVisibleIndex, latestIdx, focusTarget.current)
        const targetWordIdx = moment.wordIndex >= 0 ? moment.wordIndex : latestIdx
        if (targetWordIdx >= 0 && targetWordIdx < model.wordCount) {
          const wo = targetWordIdx * 3
          wordPos.current.set(model.displaced[wo], model.displaced[wo + 1], 0)
          focusTarget.current.lerp(wordPos.current, 0.4)
        }
      }
    } else {
      focusTarget.current.copy(FOCUS_FALLBACK)
    }

    const panX = pointer.x * 0.35 * cameraIntensity * motion + gesture.dragX * 1.8
    const panY = pointer.y * 0.22 * cameraIntensity * motion + gesture.dragY * 1.8
    const distance =
      MODE_CAMERA_DISTANCE[mode] +
      moment.distance * intensity +
      entrance.current.value * (reduceMotion ? 0 : ENTRANCE_DISTANCE) +
      zoom.current * 1.6

    const lambda = reduceMotion ? 1.4 : 2.8
    const target = focusTarget.current
    focus.current.set(
      THREE.MathUtils.damp(focus.current.x, target.x + panX, lambda, dt),
      THREE.MathUtils.damp(focus.current.y, target.y + panY, lambda, dt),
      0,
    )
    lookAt.current.copy(focus.current)
    eye.current.set(
      focus.current.x,
      focus.current.y,
      THREE.MathUtils.damp(eye.current.z, Math.max(7, distance), lambda, dt),
    )

    camera.position.copy(eye.current)
    camera.lookAt(lookAt.current)
  })

  return null
}

function averagePosition(model: ConstellationModel, from: number, to: number, out: THREE.Vector3) {
  const points = model.displaced
  let x = 0
  let y = 0
  for (let i = from; i <= to; i++) {
    const o = i * 3
    x += points[o]
    y += points[o + 1]
  }
  const count = Math.max(1, to - from + 1)
  out.set(x / count, y / count, 0)
}
