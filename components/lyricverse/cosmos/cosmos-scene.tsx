'use client'

import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import gsap from 'gsap'
import * as THREE from 'three'
import { MODE_CAMERA_DISTANCE } from '@/lib/lyricverse/constellation/palettes'
import { playbackClock } from '@/lib/lyricverse/playback/clock'
import { Aurora, Dust, FloatingObjects, Nebula, ShootingStars } from './atmosphere'
import { ConstellationDirector } from './constellation-director'
import { cameraMomentAt } from './camera-path'
import type { ConstellationModel } from './constellation-buffers'
import type { CosmosSettings, GestureState } from './types'

const ENTRANCE_DISTANCE = 12
const ORBIT_RADIUS_X = 2.6
const ORBIT_RADIUS_Y = 0.8
const FOCUS_FALLBACK = new THREE.Vector3(0, 0, -2)

export function CosmosScene({ settings, gesture }: { settings: CosmosSettings; gesture: GestureState }) {
  const { palette, quality, effects, reduceMotion, animationIntensity, model } = settings

  return (
    <>
      <color attach="background" args={[palette.backdrop]} />
      <ambientLight intensity={0.45} />
      <directionalLight position={[6, 8, 5]} intensity={1.1} color={palette.accent} />

      <CameraRig settings={settings} gesture={gesture} />

      <Dust count={quality.dustStars} palette={palette} />
      {effects.nebula && <Nebula palette={palette} layers={quality.nebulaLayers} intensity={animationIntensity} />}
      {effects.aurora && <Aurora palette={palette} intensity={animationIntensity} />}
      {effects.floatingObjects && <FloatingObjects palette={palette} glass={quality.glassSpheres} />}
      {effects.shootingStars && (
        <ShootingStars palette={palette} capacity={quality.shootingStars} enabled={!reduceMotion} />
      )}

      {model && <ConstellationDirector model={model} settings={settings} gesture={gesture} />}
    </>
  )
}

function CameraRig({ settings, gesture }: { settings: CosmosSettings; gesture: GestureState }) {
  const { camera, pointer } = useThree()
  const entrance = useRef({ value: 1 })
  const zoom = useRef(0)
  const focus = useRef(new THREE.Vector3(0, 0, -2))
  const lookAt = useRef(new THREE.Vector3(0, 0, -2))
  const eye = useRef(new THREE.Vector3(0, 0, 15))
  const focusTarget = useRef(new THREE.Vector3())

  useEffect(() => {
    const dolly = gsap.fromTo(entrance.current, { value: 1 }, { value: 0, duration: 5, ease: 'power3.out' })
    return () => {
      dolly.kill()
    }
  }, [])

  useFrame((_, delta) => {
    const { song, model, mode, reduceMotion, cameraIntensity } = settings
    const dt = Math.min(delta, 0.05)
    const time = playbackClock.getTime()
    const motion = reduceMotion ? 0.3 : 1
    const intensity = cameraIntensity * motion
    const moment = cameraMomentAt(song, time)

    zoom.current = THREE.MathUtils.damp(zoom.current, gesture.zoomTarget, 2.2, dt)

    if (moment.followLine && model && moment.lineIndex >= 0) {
      const range = model.lineRanges[moment.lineIndex]
      if (range && range.to >= 0) {
        averagePosition(model, range.from, range.to, focusTarget.current)
      } else {
        focusTarget.current.copy(FOCUS_FALLBACK)
      }
    } else {
      focusTarget.current.copy(FOCUS_FALLBACK)
    }

    const orbitAngle = time * (reduceMotion ? 0.035 : 0.11)
    const orbit = moment.orbit * motion
    const driftX =
      Math.sin(orbitAngle) * ORBIT_RADIUS_X * orbit +
      pointer.x * 0.9 * cameraIntensity * motion +
      gesture.dragX
    const driftY =
      Math.cos(orbitAngle * 0.7) * ORBIT_RADIUS_Y * orbit + pointer.y * 0.5 * cameraIntensity * motion + gesture.dragY
    const distance =
      MODE_CAMERA_DISTANCE[mode] +
      moment.distance * intensity +
      entrance.current.value * (reduceMotion ? 0 : ENTRANCE_DISTANCE) +
      zoom.current

    const lambda = reduceMotion ? 1.2 : 2.2
    const target = focusTarget.current
    focus.current.set(
      THREE.MathUtils.damp(focus.current.x, target.x, lambda, dt),
      THREE.MathUtils.damp(focus.current.y, target.y, lambda, dt),
      THREE.MathUtils.damp(focus.current.z, target.z, lambda, dt),
    )
    lookAt.current.copy(focus.current)
    eye.current.set(
      THREE.MathUtils.damp(eye.current.x, focus.current.x + driftX, lambda, dt),
      THREE.MathUtils.damp(eye.current.y, focus.current.y + driftY, lambda, dt),
      THREE.MathUtils.damp(eye.current.z, focus.current.z + distance, lambda, dt),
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
  let z = 0
  for (let i = from; i <= to; i++) {
    const o = i * 3
    x += points[o]
    y += points[o + 1]
    z += points[o + 2]
  }
  const count = to - from + 1
  out.set(x / count, y / count, z / count)
}
