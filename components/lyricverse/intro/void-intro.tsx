'use client'

import { useEffect, useRef, useState } from 'react'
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
const SCATTER_MS = 1700

interface Particle {
  tx: number
  ty: number
  sx: number
  sy: number
  delay: number
  size: number
  twinkle: number
  glow: boolean
  scatterX: number
  scatterY: number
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
  const dissolveAt = useRef<number | null>(null)
  const [leaving, setLeaving] = useState(false)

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
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      particles = buildTitleParticles(width, height)
      stars = buildBackgroundStars(width, height)
    }

    const render = (now: number) => {
      const time = reduceMotion ? 0 : (now - startedAt) / 1000
      const dissolve = dissolveAt.current
      const scatter = dissolve === null ? 0 : clamp01((now - dissolve) / SCATTER_MS)
      const scatterEase = easeInCubic(scatter)

      context.fillStyle = VOID_BLACK
      context.fillRect(0, 0, width, height)
      drawNebula(context, width, height, time)
      drawBackgroundStars(context, stars, time)

      for (const particle of particles) {
        const assemble = reduceMotion ? 1 : easeOutCubic(clamp01((time - particle.delay) / 2.6))
        const x = particle.sx + (particle.tx - particle.sx) * assemble + particle.scatterX * scatterEase
        const y = particle.sy + (particle.ty - particle.sy) * assemble + particle.scatterY * scatterEase
        const twinkle = reduceMotion ? 1 : 0.55 + 0.45 * Math.sin(time * 1.7 + particle.twinkle)
        context.globalAlpha = clamp01(twinkle * assemble * (1 - scatter))
        context.fillStyle = particle.glow ? STAR_GLOW : STELLAR_WHITE
        context.beginPath()
        context.arc(x, y, particle.size, 0, Math.PI * 2)
        context.fill()
      }
      context.globalAlpha = 1

      return dissolve !== null && now - dissolve >= SCATTER_MS
    }

    const tick = (now: number) => {
      if (render(now)) {
        void enterUniverse()
        return
      }
      if (!reduceMotion) frame = requestAnimationFrame(tick)
    }

    const handleResize = () => {
      resize()
      if (reduceMotion) render(performance.now())
    }

    document.fonts
      .load(`${TITLE_WEIGHT} 96px "Space Grotesk", sans-serif`)
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return
        resize()
        frame = requestAnimationFrame(tick)
        window.addEventListener('resize', handleResize)
      })

    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', handleResize)
    }
  }, [reduceMotion])

  function handleEnter() {
    if (reduceMotion) {
      void enterUniverse()
      return
    }
    dissolveAt.current = performance.now()
    setLeaving(true)
  }

  return (
    <div
      className={cn(
        'absolute inset-0 transition-[transform,opacity] duration-[1700ms] ease-in',
        leaving && 'scale-[1.35] opacity-0',
      )}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 size-full" />
      <h1 className="sr-only">{TITLE}</h1>
      <div className="absolute inset-x-0 bottom-[14vh] flex flex-col items-center gap-7 px-6 text-center">
        <p
          className="lv-rise font-serif text-2xl text-stellar-white/85 italic md:text-3xl"
          style={{ animationDelay: '2.6s' }}
        >
          {'A universe written in music.'}
        </p>
        <button
          type="button"
          onClick={handleEnter}
          disabled={leaving}
          className="lv-rise rounded-full border border-star-glow/35 px-7 py-3 font-sans text-sm tracking-[0.28em] text-stellar-white uppercase transition hover:border-star-glow hover:shadow-[0_0_32px_rgba(143,200,255,0.35)] focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-60"
          style={{ animationDelay: '3.2s' }}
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
  const fontSize = Math.min(width * 0.15, height * 0.2, 180)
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
  const pixels = context.getImageData(regionX, regionY, regionWidth, regionHeight).data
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
        scatterX: (tx - cx) * 1.6 + (Math.random() - 0.5) * 120,
        scatterY: (ty - cy) * 1.6 + (Math.random() - 0.5) * 120,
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

function easeInCubic(t: number) {
  return t * t * t
}
