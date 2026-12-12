'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, HelpCircle, MousePointerClick } from 'lucide-react'
import { PALETTES } from '@/lib/lyricverse/constellation/palettes'
import { initializeCosmosScene } from '@/lib/lyricverse/cosmos-init'
import { enterDemo } from '@/lib/lyricverse/session'
import { updateUi, useUiState } from '@/lib/lyricverse/state'
import { cn } from '@/lib/utils'
import { useReducedMotion } from '../hooks/use-reduced-motion'
import { OrbGalleryStage, type OrbHoverInfo } from './OrbGalleryStage'

const TITLE = 'VESPERA'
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
  const [hoveredTrack, setHoveredTrack] = useState<OrbHoverInfo | null>(null)

  const clearanceRefs = useMemo(() => [navRef, hintRef, leadRef, sideRef], [])

  useEffect(() => {
    console.log('[VESPERA] VoidIntro mounted with OrbGallery landing stage', {
      hasButtonElement: Boolean(enterButtonRef.current),
      phase: ui.phase,
      theme: ui.theme,
      reduceMotion,
    })
  }, [ui.phase, ui.theme, reduceMotion])

  // Cosmic starfield + subtle nebula + precision astrometric calibration rings behind the 3D Orb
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
        { x: 0.28 + Math.sin(time * 0.05) * 0.04, y: 0.38, r: 0.54, hex: palette.nebula[0], alpha: 0.22 },
        { x: 0.72 + Math.cos(time * 0.04) * 0.05, y: 0.58, r: 0.5, hex: palette.nebula[1], alpha: 0.17 },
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

      // Precision observatory chart rings & corner calibration reticles
      const minDim = Math.min(width, height)
      const cx = width * 0.5
      const cy = width * 0.49
      context.save()
      context.strokeStyle = hexToRgba(palette.accent, 0.075)
      context.lineWidth = 1

      context.beginPath()
      context.arc(cx, cy, minDim * 0.36, 0, Math.PI * 2)
      context.stroke()

      context.setLineDash([4, 7])
      context.beginPath()
      context.arc(cx, cy, minDim * 0.47, 0, Math.PI * 2)
      context.stroke()
      context.setLineDash([])

      // Horizontal & vertical subtle framing axes
      context.strokeStyle = hexToRgba(palette.accent, 0.05)
      context.beginPath()
      context.moveTo(cx - minDim * 0.56, cy)
      context.lineTo(cx + minDim * 0.56, cy)
      context.moveTo(cx, cy - minDim * 0.49)
      context.lineTo(cx, cy + minDim * 0.49)
      context.stroke()

      // Fine outer corner bracket ticks on desktop viewports
      if (width >= 901) {
        const pad = 22
        const arm = 14
        context.strokeStyle = hexToRgba(palette.accent, 0.16)
        context.beginPath()
        context.moveTo(pad, pad + arm)
        context.lineTo(pad, pad)
        context.lineTo(pad + arm, pad)
        context.moveTo(width - pad - arm, pad)
        context.lineTo(width - pad, pad)
        context.lineTo(width - pad, pad + arm)
        context.moveTo(pad, height - pad - arm)
        context.lineTo(pad, height - pad)
        context.lineTo(pad + arm, height - pad)
        context.moveTo(width - pad - arm, height - pad)
        context.lineTo(width - pad, height - pad)
        context.lineTo(width - pad, height - pad - arm)
        context.stroke()
      }
      context.restore()

      for (const star of stars) {
        context.globalAlpha = 0.22 + 0.46 * (0.5 + 0.5 * Math.sin(time * 0.9 + star.phase))
        context.fillStyle = star.tint
        context.beginPath()
        context.arc(star.x, star.y, star.radius, 0, Math.PI * 2)
        context.fill()
      }
      context.globalAlpha = 1
    }

    const schedule = () => {
      if (cancelled || frame !== 0) return
      if (typeof document !== 'undefined' && document.hidden) return
      frame = requestAnimationFrame(tick)
    }

    const tick = (now: number) => {
      frame = 0
      if (cancelled) return
      render(now)
      if (!reduceMotion) schedule()
    }

    const handleResize = () => {
      resize()
      if (reduceMotion) render(performance.now())
    }

    const handleVisibility = () => {
      if (cancelled) return
      if (document.hidden) {
        if (frame !== 0) {
          cancelAnimationFrame(frame)
          frame = 0
        }
      } else {
        schedule()
      }
    }

    resize()
    schedule()
    window.addEventListener('resize', handleResize)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      cancelled = true
      if (frame !== 0) cancelAnimationFrame(frame)
      window.removeEventListener('resize', handleResize)
      document.removeEventListener('visibilitychange', handleVisibility)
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
      {/* Background starfield, cosmic nebula, and astrometric calibration framing */}
      <canvas ref={starCanvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 size-full" />

      {/* Centerpiece Detailed 3D OrbGallery Sphere */}
      <div className="relative order-3 min-h-[min(46dvh,400px)] w-full flex-1 min-[901px]:fixed min-[901px]:inset-0 min-[901px]:z-10 min-[901px]:order-none min-[901px]:min-h-0">
        <OrbGalleryStage
          palette={palette}
          reduceMotion={reduceMotion}
          clearanceRefs={clearanceRefs}
          onFirstDrag={() => setHasDragged(true)}
          onHoverChange={setHoveredTrack}
        />
      </div>

      {/* Top Navigation & Celestial Telemetry Strip */}
      <header
        ref={navRef}
        className="relative z-20 order-1 min-[901px]:order-1 flex items-center justify-between gap-4 border-b border-white/[0.06] px-[clamp(20px,3.4vw,52px)] py-[clamp(14px,1.9vw,24px)]"
      >
        <button
          type="button"
          onClick={() => handleStartDemo('logo-enter-click')}
          className="group flex shrink-0 items-center gap-3 whitespace-nowrap font-sans text-sm font-semibold tracking-[0.22em] text-stellar-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-star-glow"
        >
          <svg
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
            className="size-7 shrink-0 transition-transform duration-500 group-hover:rotate-12"
          >
            {/* Outer celestial orbit ring */}
            <circle cx="16" cy="16" r="13.2" stroke={palette.accent} strokeOpacity="0.45" strokeWidth="1" />
            {/* Tilted elliptical ecliptic arc */}
            <ellipse
              cx="16"
              cy="16"
              rx="13.5"
              ry="5.2"
              transform="rotate(-26 16 16)"
              stroke={palette.accent}
              strokeWidth="1.25"
            />
            {/* Inner astrolabe meridian arc */}
            <circle cx="16" cy="16" r="6.4" stroke={palette.chorus} strokeOpacity="0.32" strokeWidth="0.9" strokeDasharray="2 2.5" />
            {/* Four-point Vesper star flare */}
            <path
              d="M16 6.8L17.9 14.1L25.2 16L17.9 17.9L16 25.2L14.1 17.9L6.8 16L14.1 14.1L16 6.8Z"
              fill={palette.chorus}
            />
            {/* Orbital satellite star node */}
            <circle cx="26.2" cy="10.4" r="1.5" fill={palette.accent} />
          </svg>
          <span>{TITLE}</span>
        </button>

        <p className="hidden items-center gap-3 font-sans text-[11px] tracking-[0.16em] uppercase tabular-nums text-stellar-white/55 sm:flex">
          <span>{'96 TRACK NODES'}</span>
          <span aria-hidden="true" className="text-white/20">{'·'}</span>
          <span>{'3 ORBITAL RINGS'}</span>
          <span aria-hidden="true" className="text-white/20">{'·'}</span>
          <span>{'2D STAR CHART'}</span>
        </p>
      </header>

      {/* Quiet Hovered Track Coordinate Readout or Drag Hint (renders cleanly below header) */}
      <div
        ref={hintRef}
        className={cn(
          'pointer-events-none relative z-20 order-4 min-[901px]:order-2 mx-auto mt-2.5 flex w-fit items-center gap-2 px-3 py-1 font-sans text-xs tracking-wide tabular-nums transition-opacity duration-300',
          hoveredTrack
            ? 'text-stellar-white/90 opacity-100'
            : hasDragged
              ? 'opacity-0'
              : 'text-stellar-white/55 opacity-100',
        )}
      >
        <MousePointerClick className="size-3.5 shrink-0" style={{ color: palette.accent }} aria-hidden="true" />
        {hoveredTrack ? (
          <span>
            {`${hoveredTrack.label} · LAT ${hoveredTrack.latDeg >= 0 ? '+' : ''}${hoveredTrack.latDeg}° · LON ${hoveredTrack.lonDeg >= 0 ? '+' : ''}${hoveredTrack.lonDeg}°`}
          </span>
        ) : (
          <span>{'Drag to spin · hover a song'}</span>
        )}
      </div>

      {/* Bottom Corner Editorial Band */}
      <section className="contents min-[901px]:fixed min-[901px]:inset-x-0 min-[901px]:bottom-0 min-[901px]:z-20 min-[901px]:grid min-[901px]:grid-cols-2 min-[901px]:items-end min-[901px]:gap-[clamp(24px,4vw,80px)] min-[901px]:px-[clamp(20px,3.4vw,52px)] min-[901px]:pb-[clamp(24px,4.4vh,52px)] min-[901px]:pointer-events-none">
        {/* Bottom-Left Headline */}
        <h1
          ref={leadRef}
          className="relative z-20 order-2 m-0 px-[clamp(20px,3.4vw,52px)] pt-2 font-heading text-[clamp(44px,5.6vw,84px)] leading-[0.94] font-normal tracking-[-0.02em] text-balance text-stellar-white min-[901px]:pointer-events-auto min-[901px]:col-1 min-[901px]:justify-self-start min-[901px]:px-0 min-[901px]:pt-0"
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
          className="relative z-20 order-5 px-[clamp(20px,3.4vw,52px)] pt-4 pb-8 min-[901px]:pointer-events-auto min-[901px]:col-2 min-[901px]:max-w-[420px] min-[901px]:justify-self-end min-[901px]:px-0 min-[901px]:pt-0 min-[901px]:pb-0"
        >
          <figure className="m-0 border-l border-white/15 pl-4">
            <blockquote
              className="m-0 font-serif text-[clamp(17px,1.4vw,22px)] leading-[1.42] italic text-stellar-white/95"
              style={{
                textShadow: `0 0 22px ${hexToRgba(palette.accent, 0.34)}, 0 0 8px ${hexToRgba(palette.chorus, 0.2)}`,
              }}
            >
              {'“Music expresses that which cannot be said and on which it is impossible to be silent.”'}
            </blockquote>
            <figcaption
              className="mt-2.5 flex items-center gap-2 font-sans text-[11px] font-medium tracking-[0.2em] uppercase"
              style={{ color: palette.accent }}
            >
              <span aria-hidden="true" className="inline-block h-px w-4" style={{ backgroundColor: palette.accent }} />
              <span>{'Victor Hugo'}</span>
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

            <button
              type="button"
              disabled={leaving}
              onClick={() => void updateUi({ tutorialOpen: true })}
              className="inline-flex items-center gap-1.5 rounded-full border border-star-glow/30 px-4 py-3 text-sm font-medium whitespace-nowrap text-star-glow transition hover:border-star-glow hover:bg-star-glow/10 focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-60"
            >
              <HelpCircle className="size-4" aria-hidden="true" />
              <span>{'Tutorial'}</span>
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
