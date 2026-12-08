'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, MousePointerClick } from 'lucide-react'
import { PALETTES } from '@/lib/lyricverse/constellation/palettes'
import { initializeCosmosScene } from '@/lib/lyricverse/cosmos-init'
import { enterDemo } from '@/lib/lyricverse/session'
import { updateUi, useUiState } from '@/lib/lyricverse/state'
import { cn } from '@/lib/utils'
import { useReducedMotion } from '../hooks/use-reduced-motion'
import { OrbGalleryStage } from './OrbGalleryStage'

const TITLE = 'LYRICVERSE'
const BACKGROUND_STARS = 180

interface BackgroundStar {
  x: number
  y: number
  radius: number
  phase: number
  tint: string
}

export function VoidIntro() {
  const ui = useUiState()
  const palette = PALETTES[ui.theme]
  const reduceMotion = useReducedMotion(ui.reduceMotion)

  const starCanvasRef = useRef<HTMLCanvasElement>(null)
  const enterButtonRef = useRef<HTMLButtonElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const hintRef = useRef<HTMLDivElement>(null)
  const leadRef = useRef<HTMLHeadingElement>(null)
  const sideRef = useRef<HTMLDivElement>(null)
  const enteredRef = useRef(false)

  const [leaving, setLeaving] = useState(false)
  const [hasDragged, setHasDragged] = useState(false)

  const clearanceRefs = useMemo(() => [navRef, hintRef, leadRef, sideRef], [])

  useEffect(() => {
    console.log('[LYRICVERSE] VoidIntro mounted with OrbGallery landing stage', {
      hasButtonElement: Boolean(enterButtonRef.current),
      phase: ui.phase,
      theme: ui.theme,
      reduceMotion,
    })
  }, [ui.phase, ui.theme, reduceMotion])

  // Cosmic starfield + subtle theme nebula backdrop rendered cleanly behind the turning 3D Orb
  useEffect(() => {
    const canvas = starCanvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return

    let frame = 0
    let cancelled = false
    let width = 0
    let height = 0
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
      stars = Array.from({ length: BACKGROUND_STARS }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: 0.45 + Math.random() * 1.15,
        phase: Math.random() * Math.PI * 2,
        tint: idx % 4 === 0 ? palette.accent : palette.dust,
      }))
    }

    const render = (now: number) => {
      if (width <= 0 || height <= 0) return
      const time = reduceMotion ? 0 : (now - startedAt) / 1000

      context.fillStyle = palette.backdrop
      context.fillRect(0, 0, width, height)

      // Theme-driven soft nebula glow behind the sphere
      const blobs = [
        { x: 0.28 + Math.sin(time * 0.05) * 0.04, y: 0.38, r: 0.54, hex: palette.nebula[0], alpha: 0.24 },
        { x: 0.72 + Math.cos(time * 0.04) * 0.05, y: 0.58, r: 0.5, hex: palette.nebula[1], alpha: 0.18 },
      ]
      for (const blob of blobs) {
        const cx = blob.x * width
        const cy = blob.y * height
        const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, blob.r * Math.max(width, height))
        gradient.addColorStop(0, hexToRgba(blob.hex, blob.alpha))
        gradient.addColorStop(1, hexToRgba(blob.hex, 0))
        context.fillStyle = gradient
        context.fillRect(0, 0, width, height)
      }

      for (const star of stars) {
        context.globalAlpha = 0.22 + 0.48 * (0.5 + 0.5 * Math.sin(time * 0.9 + star.phase))
        context.fillStyle = star.tint
        context.beginPath()
        context.arc(star.x, star.y, star.radius, 0, Math.PI * 2)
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

    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', handleResize)
    }
  }, [palette, reduceMotion])

  function handleOpenLibrary() {
    if (enteredRef.current) return
    enteredRef.current = true
    setLeaving(true)
    initializeCosmosScene('open-library-click')
    void updateUi({ phase: 'experience', sheetOpen: true })
  }

  function handleStartDemo(trigger: string) {
    if (enteredRef.current) return
    enteredRef.current = true
    setLeaving(true)
    initializeCosmosScene(trigger)
    void enterDemo(0)
  }

  return (
    <div
      className={cn(
        'absolute inset-0 flex min-h-dvh flex-col overflow-x-hidden overflow-y-auto transition-[transform,opacity] duration-300 ease-out min-[901px]:h-dvh min-[901px]:overflow-hidden',
        leaving && 'pointer-events-none scale-105 opacity-0',
      )}
      style={{ backgroundColor: palette.backdrop, color: palette.chorus }}
    >
      {/* Background starfield & cosmic nebula aura */}
      <canvas ref={starCanvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 size-full" />

      {/* Centerpiece 3D OrbGallery Sphere */}
      <div className="relative order-3 min-h-[min(48dvh,420px)] w-full flex-1 min-[901px]:fixed min-[901px]:inset-0 min-[901px]:z-10 min-[901px]:order-none min-[901px]:min-h-0">
        <OrbGalleryStage
          palette={palette}
          reduceMotion={reduceMotion}
          clearanceRefs={clearanceRefs}
          onFirstDrag={() => setHasDragged(true)}
        />
      </div>

      {/* Top Navigation Bar — Logo Only */}
      <header
        ref={navRef}
        className="relative z-20 order-1 flex items-center justify-start px-[clamp(20px,3.4vw,52px)] py-[clamp(18px,2.3vw,28px)]"
      >
        <button
          type="button"
          onClick={() => handleStartDemo('logo-enter-click')}
          className="flex shrink-0 items-center gap-2.5 whitespace-nowrap font-sans text-sm font-semibold tracking-[0.18em] text-stellar-white transition hover:opacity-85 focus-visible:outline-2 focus-visible:outline-star-glow"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke={palette.accent}
            strokeWidth="1.5"
            aria-hidden="true"
            className="size-5 shrink-0"
          >
            <circle cx="12" cy="12" r="8.7" />
            <ellipse cx="12" cy="12" rx="3.6" ry="8.7" />
            <path d="M3.6 9.3h16.8M3.6 14.7h16.8" />
          </svg>
          <span>{TITLE}</span>
        </button>
      </header>

      {/* Subtle Interaction Hint */}
      <div
        ref={hintRef}
        aria-hidden="true"
        className={cn(
          'pointer-events-none relative z-20 order-4 mx-auto mt-1 flex w-fit items-center gap-2 text-xs tracking-wide text-stellar-white/50 transition-all duration-500 min-[901px]:order-none',
          hasDragged && 'translate-y-1 opacity-0',
        )}
      >
        <MousePointerClick className="size-3.5" style={{ color: palette.accent }} />
        <span>{'Drag to spin · hover a song'}</span>
      </div>

      {/* Bottom Corner Editorial Band */}
      <section className="contents min-[901px]:fixed min-[901px]:inset-x-0 min-[901px]:bottom-0 min-[901px]:z-20 min-[901px]:grid min-[901px]:grid-cols-2 min-[901px]:items-end min-[901px]:gap-[clamp(24px,4vw,80px)] min-[901px]:px-[clamp(20px,3.4vw,52px)] min-[901px]:pb-[clamp(24px,4.4vh,52px)] min-[901px]:pointer-events-none">
        {/* Bottom-Left Headline */}
        <h1
          ref={leadRef}
          className="order-2 m-0 px-[clamp(20px,3.4vw,52px)] pt-2 font-heading text-[clamp(44px,5.6vw,84px)] leading-[0.94] font-normal tracking-[-0.02em] text-balance text-stellar-white min-[901px]:pointer-events-auto min-[901px]:col-1 min-[901px]:justify-self-start min-[901px]:px-0 min-[901px]:pt-0"
        >
          {'Every lyric'}
          <br />
          {'becomes '}
          <em
            className="font-serif font-normal italic tracking-[-0.01em]"
            style={{ color: palette.accent }}
          >
            {'a star.'}
          </em>
        </h1>

        {/* Bottom-Right Copy & CTAs */}
        <div
          ref={sideRef}
          className="order-5 px-[clamp(20px,3.4vw,52px)] pt-4 pb-8 min-[901px]:pointer-events-auto min-[901px]:col-2 min-[901px]:max-w-[420px] min-[901px]:justify-self-end min-[901px]:px-0 min-[901px]:pt-0 min-[901px]:pb-0"
        >
          <figure className="m-0">
            <blockquote className="m-0 font-serif text-[clamp(17px,1.35vw,21px)] leading-[1.42] italic text-stellar-white/88">
              {'“Music gives a soul to the universe, wings to the mind, flight to the imagination, and life to everything.”'}
            </blockquote>
            <figcaption className="mt-2 font-sans text-[11px] font-medium tracking-[0.2em] uppercase text-stellar-white/55">
              {'— Plato'}
            </figcaption>
          </figure>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              ref={enterButtonRef}
              type="button"
              disabled={leaving}
              onClick={() => handleStartDemo('enter-button-click')}
              className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-medium whitespace-nowrap text-void-black transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-60"
              style={{
                backgroundColor: palette.chorus,
                boxShadow: `0 0 28px ${hexToRgba(palette.accent, 0.28)}`,
              }}
            >
              <span>{'Enter the universe'}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={leaving}
              onClick={handleOpenLibrary}
              className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-3 text-sm font-medium whitespace-nowrap text-stellar-white transition hover:border-white/45 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-60"
            >
              <span>{'Load your music'}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}

function hexToRgba(hex: string, alpha: number) {
  const clean = hex.replace('#', '')
  const normalized =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean
  const num = Number.parseInt(normalized, 16)
  if (Number.isNaN(num)) return `rgba(143, 200, 255, ${alpha})`
  const r = (num >> 16) & 255
  const g = (num >> 8) & 255
  const b = num & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
