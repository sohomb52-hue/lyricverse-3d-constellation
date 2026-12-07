'use client'

import { useEffect, useRef, useState } from 'react'
import { initializeCosmosScene } from '@/lib/lyricverse/cosmos-init'
import { updateUi, useUiState } from '@/lib/lyricverse/state'
import { cn } from '@/lib/utils'
import { useReducedMotion } from '../hooks/use-reduced-motion'

const VOID_BLACK = '#030611'
const STELLAR_WHITE = '#eaf4ff'
const STAR_GLOW = '#8fc8ff'
const TITLE = 'LYRICVERSE'
const TITLE_WEIGHT = 700
const PARTICLE_TARGET = 1100
const BACKGROUND_STARS = 260

interface Particle {
  tx: number
  ty: number
  sx: number
  sy: number
  delay: number
  size: number
  twinkle: number
  glow: boolean
}

interface BackgroundStar {
  x: number
  y: number
  radius: number
  phase: number
}

export function VoidIntro() {
  const ui = useUiState()
  const reduceMotion = useReducedMotion(ui.reduceMotion)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const enterButtonRef = useRef<HTMLButtonElement>(null)
  const enteredRef = useRef(false)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    console.log('[LYRICVERSE] VoidIntro mounted; Enter the universe listener attached', {
      hasButtonElement: Boolean(enterButtonRef.current),
      phase: ui.phase,
      reduceMotion,
    })
  }, [ui.phase, reduceMotion])

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return

    let frame = 0
    let cancelled = false
    let width = 0
    let height = 0
    let particles: Particle[] = []
    let stars: BackgroundStar[] = []
    const startedAt = performance.now()

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      if (width <= 0 || height <= 0) return
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      particles = buildTitleParticles(width, height)
      stars = buildBackgroundStars(width, height)
    }

    const render = (now: number) => {
      if (width <= 0 || height <= 0) return
      const time = reduceMotion ? 0 : (now - startedAt) / 1000

      context.fillStyle = VOID_BLACK
      context.fillRect(0, 0, width, height)
      drawNebula(context, width, height, time)
      drawBackgroundStars(context, stars, time)

      for (const particle of particles) {
        const assemble = reduceMotion ? 1 : easeOutCubic(clamp01((time - particle.delay) / 2.2))
        const x = particle.sx + (particle.tx - particle.sx) * assemble
        const y = particle.sy + (particle.ty - particle.sy) * assemble
        const twinkle = reduceMotion ? 1 : 0.55 + 0.45 * Math.sin(time * 1.7 + particle.twinkle)
        context.globalAlpha = clamp01(twinkle * assemble)
        context.fillStyle = particle.glow ? STAR_GLOW : STELLAR_WHITE
        context.beginPath()
        context.arc(x, y, particle.size, 0, Math.PI * 2)
        context.fill()
      }
      context.globalAlpha = 1
    }

    const tick = (now: number) => {
      if (cancelled) return
      render(now)
      if (!reduceMotion) frame = requestAnimationFrame(tick)
    }

    const handleResize = () => {
      resize()
      if (reduceMotion) render(performance.now())
    }

    resize()
    frame = requestAnimationFrame(tick)
    window.addEventListener('resize', handleResize)

    document.fonts
      ?.load(`${TITLE_WEIGHT} 96px "Space Grotesk", sans-serif`)
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return
        resize()
        if (reduceMotion) render(performance.now())
      })

    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', handleResize)
    }
  }, [reduceMotion])

  function handleEnter() {
    console.log('[LYRICVERSE] "Enter the universe" button clicked', {
      alreadyEntered: enteredRef.current,
      leaving,
      phase: ui.phase,
      reduceMotion,
    })

    if (enteredRef.current) return
    enteredRef.current = true
    setLeaving(true)

    console.log('[LYRICVERSE] Calling initializeCosmosScene("enter-button-click")')
    initializeCosmosScene('enter-button-click')

    console.log('[LYRICVERSE] Triggering phase transition -> experience')
    void enterUniverse()
  }

  return (
    <div
      className={cn(
        'absolute inset-0 transition-[transform,opacity] duration-300 ease-out',
        leaving && 'pointer-events-none scale-105 opacity-0',
      )}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
      <h1 className="sr-only">{TITLE}</h1>
      <div className="relative z-20 flex h-full flex-col items-center justify-end gap-7 px-6 pb-[14vh] text-center">
        <p
          className="lv-rise font-serif text-2xl text-stellar-white/85 italic md:text-3xl"
          style={{ animationDelay: '0.25s' }}
        >
          {'A universe written in music.'}
        </p>
        <button
          ref={enterButtonRef}
          type="button"
          onClick={handleEnter}
          disabled={leaving}
          className="lv-rise pointer-events-auto relative z-20 cursor-pointer rounded-full border border-star-glow/45 bg-void-black/40 px-7 py-3 font-sans text-sm tracking-[0.28em] text-stellar-white uppercase transition hover:border-star-glow hover:bg-star-glow/10 hover:shadow-[0_0_32px_rgba(143,200,255,0.35)] focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-60"
          style={{ animationDelay: '0.45s' }}
        >
          {'Enter the universe'}
        </button>
      </div>
    </div>
  )
}

function enterUniverse() {
  return updateUi({ phase: 'experience', sheetOpen: true })
}

function buildTitleParticles(width: number, height: number): Particle[] {
  if (width <= 0 || height <= 0) return []
  const fontSize = Math.min(width * 0.15, height * 0.2, 180)
  if (fontSize < 8) return []
  const offscreen = document.createElement('canvas')
  offscreen.width = Math.ceil(width)
  offscreen.height = Math.ceil(height)
  const context = offscreen.getContext('2d', { willReadFrequently: true })
  if (!context) return []

  const cx = width / 2
  const cy = height * 0.42
  context.font = `${TITLE_WEIGHT} ${fontSize}px "Space Grotesk", sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = '#fff'
  context.fillText(TITLE, cx, cy)

  const textWidth = context.measureText(TITLE).width
  const regionX = Math.max(0, Math.floor(cx - textWidth / 2 - 4))
  const regionY = Math.max(0, Math.floor(cy - fontSize * 0.6))
  const regionWidth = Math.min(width - regionX, Math.ceil(textWidth + 8))
  const regionHeight = Math.min(height - regionY, Math.ceil(fontSize * 1.2))
  if (regionWidth <= 0 || regionHeight <= 0) return []

  let pixels: Uint8ClampedArray
  try {
    pixels = context.getImageData(regionX, regionY, regionWidth, regionHeight).data
  } catch {
    return []
  }

  const step = Math.max(3, Math.round(Math.sqrt((textWidth * fontSize * 0.72) / PARTICLE_TARGET)))
  const far = Math.max(width, height)

  const particles: Particle[] = []
  for (let y = 0; y < regionHeight; y += step) {
    for (let x = 0; x < regionWidth; x += step) {
      if (pixels[(y * regionWidth + x) * 4 + 3] < 140) continue
      const tx = regionX + x
      const ty = regionY + y
      const angle = Math.random() * Math.PI * 2
      const radius = far * (0.55 + Math.random() * 0.5)
      particles.push({
        tx,
        ty,
        sx: cx + Math.cos(angle) * radius,
        sy: cy + Math.sin(angle) * radius,
        delay: Math.random() * 1.4,
        size: 0.9 + Math.random() * 1.4,
        twinkle: Math.random() * Math.PI * 2,
        glow: Math.random() < 0.3,
      })
    }
  }
  return particles
}

function buildBackgroundStars(width: number, height: number): BackgroundStar[] {
  return Array.from({ length: BACKGROUND_STARS }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    radius: 0.4 + Math.random() * 1.1,
    phase: Math.random() * Math.PI * 2,
  }))
}

function drawBackgroundStars(context: CanvasRenderingContext2D, stars: BackgroundStar[], time: number) {
  context.fillStyle = STELLAR_WHITE
  for (const star of stars) {
    context.globalAlpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(time * 0.8 + star.phase))
    context.beginPath()
    context.arc(star.x, star.y, star.radius, 0, Math.PI * 2)
    context.fill()
  }
  context.globalAlpha = 1
}

function drawNebula(context: CanvasRenderingContext2D, width: number, height: number, time: number) {
  const blobs = [
    { x: 0.3 + Math.sin(time * 0.05) * 0.05, y: 0.4, radius: 0.55, color: '49, 95, 168' },
    { x: 0.72 + Math.cos(time * 0.04) * 0.06, y: 0.6, radius: 0.5, color: '101, 82, 166' },
  ]
  for (const blob of blobs) {
    const cx = blob.x * width
    const cy = blob.y * height
    const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, blob.radius * Math.max(width, height))
    gradient.addColorStop(0, `rgba(${blob.color}, 0.18)`)
    gradient.addColorStop(1, `rgba(${blob.color}, 0)`)
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)
  }
}

function clamp01(value: number) {
  return Math.min(Math.max(value, 0), 1)
}

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3
}
