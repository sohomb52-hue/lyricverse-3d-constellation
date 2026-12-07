'use client'

import { Component, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode, type WheelEvent } from 'react'
import { Canvas } from '@react-three/fiber'
import * as THREE from 'three'
import { PALETTES } from '@/lib/lyricverse/constellation/palettes'
import { detectQualityTier, QUALITY_PROFILES, resolveQuality } from '@/lib/lyricverse/quality'
import { initializeCosmosScene } from '@/lib/lyricverse/cosmos-init'
import { useFocusedWord, usePlaybackState, useSong, useUiState } from '@/lib/lyricverse/state'
import { activeLineIndex } from '@/lib/lyricverse/timeline'
import { useReducedMotion } from '../hooks/use-reduced-motion'
import { createConstellationModel, disposeConstellationModel, LABEL_FONT_FAMILY } from './constellation-buffers'
import { CosmosScene } from './cosmos-scene'
import { createGestureState, type CosmosSettings, type GestureState } from './types'

THREE.ColorManagement.enabled = false

const MAX_ZOOM = 6
const MIN_ZOOM = -4
const MAX_DRAG = 3

export function CosmosCanvas() {
  const song = useSong()
  const ui = useUiState()
  const focused = useFocusedWord()
  const reduceMotion = useReducedMotion(ui.reduceMotion)
  const palette = PALETTES[ui.theme]
  const quality = useQualityProfile(ui.quality)
  const [webgl, setWebgl] = useState<boolean | null>(null)
  const [contextLost, setContextLost] = useState(false)
  const [fontsReady, setFontsReady] = useState(false)
  const [gesture] = useState<GestureState>(createGestureState)
  const [pointers] = useState(() => new Map<number, { x: number; y: number }>())
  const cleanupContextRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    const init = initializeCosmosScene('cosmos-canvas-mount')
    console.log('[LYRICVERSE] CosmosCanvas mounted', { webglSupported: init.webglSupported, tier: init.qualityTier })
    setWebgl(init.webglSupported)
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (!cancelled) setFontsReady(true)
    }, 1200)
    document.fonts
      ?.load(`500 56px ${LABEL_FONT_FAMILY}`)
      .catch(() => undefined)
      .then(() => {
        if (!cancelled) setFontsReady(true)
      })
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      cleanupContextRef.current?.()
    }
  }, [])

  const model = useMemo(
    () =>
      fontsReady && song.words.length > 0 && song.timestampType !== 'line'
        ? createConstellationModel(song)
        : null,
    [fontsReady, song],
  )

  useEffect(
    () => () => {
      if (model) disposeConstellationModel(model)
    },
    [model],
  )

  const settings = useMemo<CosmosSettings>(
    () => ({
      song,
      model,
      mode: ui.mode,
      palette,
      quality,
      effects: ui.effects,
      reduceMotion,
      labelsVisible: ui.lyricsVisible,
      cameraIntensity: ui.cameraIntensity,
      animationIntensity: ui.animationIntensity,
      focused,
    }),
    [
      song,
      model,
      ui.mode,
      ui.effects,
      ui.lyricsVisible,
      ui.cameraIntensity,
      ui.animationIntensity,
      palette,
      quality,
      reduceMotion,
      focused,
    ],
  )

  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    gesture.zoomTarget = clamp(gesture.zoomTarget + event.deltaY * 0.004, MIN_ZOOM, MAX_ZOOM)
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const previous = pointers.get(event.pointerId)
    if (!previous) return
    const current = { x: event.clientX, y: event.clientY }

    if (pointers.size >= 2) {
      const [first, second] = [...pointers.values()]
      const before = distance(first, second)
      pointers.set(event.pointerId, current)
      const [nextFirst, nextSecond] = [...pointers.values()]
      gesture.zoomTarget = clamp(
        gesture.zoomTarget + (before - distance(nextFirst, nextSecond)) * 0.02,
        MIN_ZOOM,
        MAX_ZOOM,
      )
      return
    }

    pointers.set(event.pointerId, current)
    gesture.dragX = clamp(gesture.dragX - (current.x - previous.x) * 0.006, -MAX_DRAG, MAX_DRAG)
    gesture.dragY = clamp(gesture.dragY + (current.y - previous.y) * 0.006, -MAX_DRAG, MAX_DRAG)
  }

  function releasePointer(event: PointerEvent<HTMLDivElement>) {
    pointers.delete(event.pointerId)
  }

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0"
      style={{ touchAction: 'none' }}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={releasePointer}
      onPointerCancel={releasePointer}
      onPointerLeave={releasePointer}
    >
      {(webgl === false || contextLost) && <LyricFallback contextLost={contextLost} />}
      {webgl === true && !contextLost && (
        <CosmosBoundary fallback={<LyricFallback contextLost={false} />}>
          <Canvas
            dpr={[1, quality.pixelRatio]}
            camera={{ position: [0, 0, 15], fov: 48, near: 0.1, far: 240 }}
            gl={{ antialias: quality.pixelRatio >= 1.5, powerPreference: 'high-performance' }}
            onCreated={({ gl, scene, camera }) => {
              console.log('[LYRICVERSE] 3D WebGL Canvas & renderer initialized', {
                width: gl.domElement.width,
                height: gl.domElement.height,
                cameraZ: camera.position.z,
                sceneObjects: scene.children.length,
              })
              cleanupContextRef.current?.()
              const canvas = gl.domElement
              const onLost = (e: Event) => {
                console.warn('[LYRICVERSE] WebGL context lost')
                e.preventDefault()
                setContextLost(true)
              }
              const onRestored = () => {
                console.log('[LYRICVERSE] WebGL context restored')
                setContextLost(false)
              }
              canvas.addEventListener('webglcontextlost', onLost)
              canvas.addEventListener('webglcontextrestored', onRestored)
              cleanupContextRef.current = () => {
                canvas.removeEventListener('webglcontextlost', onLost)
                canvas.removeEventListener('webglcontextrestored', onRestored)
              }
            }}
          >
            <CosmosScene settings={settings} gesture={gesture} />
          </Canvas>
        </CosmosBoundary>
      )}
    </div>
  )
}

function useQualityProfile(setting: Parameters<typeof resolveQuality>[0]) {
  return useMemo(() => QUALITY_PROFILES[resolveQuality(setting, detectQualityTier())], [setting])
}

function LyricFallback({ contextLost }: { contextLost: boolean }) {
  const song = useSong()
  const playback = usePlaybackState()
  const active = activeLineIndex(song, playback.time)

  return (
    <div className="absolute inset-0 overflow-y-auto px-6 pt-28 pb-44">
      <p className="mx-auto mb-8 max-w-xl text-center text-sm text-muted-foreground">
        {contextLost
          ? 'The 3D WebGL context was interrupted and will resume automatically when available.'
          : 'The 3D constellation is unavailable on this device, so the lyrics appear as text.'}
      </p>
      {song.lines.length === 0 ? (
        <p className="text-center text-muted-foreground">{'No timed lyrics are loaded yet.'}</p>
      ) : (
        <ol className="mx-auto flex max-w-2xl flex-col gap-5 text-center font-serif text-2xl leading-relaxed">
          {song.lines.map((line, index) => (
            <li
              key={`${line.start}-${index}`}
              aria-current={index === active ? 'true' : undefined}
              className={index === active ? 'text-stellar-white' : 'text-stellar-white/45'}
            >
              {line.text}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

class CosmosBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error) {
    console.error('[LYRICVERSE] CosmosBoundary caught 3D scene error:', error)
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}
