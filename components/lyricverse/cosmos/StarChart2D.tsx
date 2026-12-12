'use client'

import { useEffect, useMemo, useRef, type PointerEvent } from 'react'
import { CONSTELLATION_MODES, computeConstellationLayout } from '@/src/engines/lyrics/ConstellationLayoutEngine'
import { ConstellationConnectionEngine } from '@/src/engines/lyrics/ConstellationConnectionEngine'
import { lyricSynchronizer } from '@/src/engines/lyrics/LyricSynchronizer'
import {
  STANZA_EXIT_SECONDS,
  STATE_GLOW,
  STATE_HALO,
  STATE_LABEL,
  WORD_STATE_STRIDE,
  computeWindowFade,
  getStanzaWindowAt,
  latestStartedWordIndexAt,
  sampleWordWindowState,
} from '@/src/engines/lyrics/WordStarEngine'
import type { Palette } from '@/lib/lyricverse/constellation/palettes'
import { sectionAt } from '@/lib/lyricverse/song'
import { setFocusedWord, useFocusedWord, useSong, useUiState } from '@/lib/lyricverse/state'
import { useReducedMotion } from '../hooks/use-reduced-motion'

const FONT_LABEL = '500 13px "Manrope", system-ui, sans-serif'
const FONT_LABEL_ACTIVE = '600 14px "Manrope", system-ui, sans-serif'
const FONT_COORDS = '500 10px "Manrope", monospace'

interface ScreenStar {
  wordIndex: number
  x: number
  y: number
  hitRadius: number
}

interface DustMote {
  xFrac: number
  yFrac: number
  phase: number
  speed: number
  size: number
  tint: string
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  const norm =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean
  const num = Number.parseInt(norm, 16)
  if (Number.isNaN(num)) return `rgba(159, 220, 255, ${alpha})`
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`
}

function createStaticMotes(count: number, palette: Palette): DustMote[] {
  const motes: DustMote[] = []
  let seed = 1337
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < count; i++) {
    motes.push({
      xFrac: rand(),
      yFrac: rand(),
      phase: rand() * Math.PI * 2,
      speed: 0.4 + rand() * 0.9,
      size: 0.6 + rand() * 1.1,
      tint: i % 4 === 0 ? palette.accent : palette.dust,
    })
  }
  return motes
}

function buildSkyCache(
  width: number,
  height: number,
  palette: Palette,
  hasBackdropImage: boolean,
): HTMLCanvasElement {
  const cache = document.createElement('canvas')
  cache.width = Math.max(1, Math.round(width))
  cache.height = Math.max(1, Math.round(height))
  const ctx = cache.getContext('2d')
  if (!ctx) return cache

  if (!hasBackdropImage) {
    // 1. Deep void backdrop when no song thumbnail is active
    ctx.fillStyle = palette.backdrop
    ctx.fillRect(0, 0, width, height)

    // 2. Full-height vertical aurora veil (no sharp seam cutoff)
    const auroraGrad = ctx.createLinearGradient(0, 0, 0, height)
    auroraGrad.addColorStop(0, hexToRgba(palette.aurora[0], 0.14))
    auroraGrad.addColorStop(0.38, hexToRgba(palette.aurora[1], 0.08))
    auroraGrad.addColorStop(0.76, hexToRgba(palette.nebula[2], 0.03))
    auroraGrad.addColorStop(1, hexToRgba(palette.backdrop, 0))
    ctx.fillStyle = auroraGrad
    ctx.fillRect(0, 0, width, height)

    // 3. Soft cosmic nebulae clouds
    const maxDim = Math.max(width, height)
    const nebulae = [
      { x: width * 0.24, y: height * 0.36, r: maxDim * 0.44, hex: palette.nebula[0], alpha: 0.2 },
      { x: width * 0.76, y: height * 0.56, r: maxDim * 0.42, hex: palette.nebula[1], alpha: 0.16 },
      { x: width * 0.5, y: height * 0.48, r: maxDim * 0.38, hex: palette.nebula[2], alpha: 0.14 },
    ]
    for (const n of nebulae) {
      const grad = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r)
      grad.addColorStop(0, hexToRgba(n.hex, n.alpha))
      grad.addColorStop(1, hexToRgba(n.hex, 0))
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, width, height)
    }
  }

  // 4. Precision astrometric chart rings & axes (delicate hairlines over opaque artwork or void)
  const cx = width * 0.5
  const cy = height * 0.46
  const minDim = Math.min(width, height)
  const ringRadii = [minDim * 0.19, minDim * 0.34, minDim * 0.49]

  ctx.save()
  if (hasBackdropImage) {
    ctx.shadowColor = hexToRgba(palette.backdrop, 0.85)
    ctx.shadowBlur = 3
  }
  ctx.strokeStyle = hexToRgba(palette.accent, hasBackdropImage ? 0.19 : 0.075)
  ctx.lineWidth = 1

  for (let rIdx = 0; rIdx < ringRadii.length; rIdx++) {
    const r = ringRadii[rIdx]
    ctx.beginPath()
    if (rIdx === 1) ctx.setLineDash([3, 6])
    else ctx.setLineDash([])
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.setLineDash([])

  // Degree graduation ticks on outer chart ring
  const outerR = ringRadii[2]
  ctx.strokeStyle = hexToRgba(palette.accent, hasBackdropImage ? 0.26 : 0.11)
  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * Math.PI) / 180
    const inner = outerR - (deg % 45 === 0 ? 7 : 3)
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner)
    ctx.lineTo(cx + Math.cos(rad) * outerR, cy + Math.sin(rad) * outerR)
    ctx.stroke()
  }

  // Faint equatorial and meridian hairlines
  ctx.strokeStyle = hexToRgba(palette.accent, hasBackdropImage ? 0.13 : 0.055)
  ctx.beginPath()
  ctx.moveTo(cx - outerR * 1.15, cy)
  ctx.lineTo(cx + outerR * 1.15, cy)
  ctx.moveTo(cx, cy - outerR * 1.05)
  ctx.lineTo(cx, cy + outerR * 1.05)
  ctx.stroke()

  // Static crisp micro-starfield (110 stars)
  let seed = 9001
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < 110; i++) {
    const sx = rand() * width
    const sy = rand() * height
    const sr = 0.45 + rand() * 0.95
    ctx.fillStyle = hexToRgba(
      i % 5 === 0 ? palette.accent : palette.dust,
      (hasBackdropImage ? 0.22 : 0.16) + rand() * 0.34,
    )
    ctx.beginPath()
    ctx.arc(sx, sy, sr, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  return cache
}

export function StarChart2D({
  palette,
  hasBackdropImage = false,
}: {
  palette: Palette
  hasBackdropImage?: boolean
}) {
  const song = useSong()
  const ui = useUiState()
  const focused = useFocusedWord()
  const reduceMotion = useReducedMotion(ui.reduceMotion)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const layout = useMemo(() => computeConstellationLayout(song), [song])
  const connectionEngine = useMemo(() => {
    const engine = new ConstellationConnectionEngine()
    engine.setData(song.words, layout.edges[ui.mode])
    return engine
  }, [song.words, layout.edges, ui.mode])

  // Pre-measure all word label widths once per song
  const wordWidths = useMemo(() => {
    if (typeof document === 'undefined' || song.words.length === 0) return new Float32Array(0)
    const measureCanvas = document.createElement('canvas')
    const ctx = measureCanvas.getContext('2d')
    if (!ctx) return new Float32Array(song.words.length)
    ctx.font = FONT_LABEL_ACTIVE
    const widths = new Float32Array(song.words.length)
    for (let i = 0; i < song.words.length; i++) {
      widths[i] = ctx.measureText(song.words[i].text).width
    }
    return widths
  }, [song.words])

  const wordChorusMask = useMemo(() => {
    const mask = new Uint8Array(song.words.length)
    for (let i = 0; i < song.words.length; i++) {
      mask[i] = sectionAt(song, song.words[i].start)?.kind === 'chorus' ? 1 : 0
    }
    return mask
  }, [song])

  const interpolatedPosRef = useRef<Float32Array>(new Float32Array(0))
  const hitStarsRef = useRef<ScreenStar[]>([])
  const skyCacheRef = useRef<{ canvas: HTMLCanvasElement | null; w: number; h: number; key: string }>({
    canvas: null,
    w: 0,
    h: 0,
    key: '',
  })

  // Mutable live props read inside RAF without tearing down loop
  const liveRef = useRef({
    song,
    layout,
    connectionEngine,
    wordWidths,
    wordChorusMask,
    mode: ui.mode,
    palette,
    reduceMotion,
    labelsVisible: ui.lyricsVisible,
    focusedIndex: focused?.index ?? null,
    animIntensity: ui.animationIntensity,
    hasBackdropImage,
  })

  useEffect(() => {
    liveRef.current = {
      song,
      layout,
      connectionEngine,
      wordWidths,
      wordChorusMask,
      mode: ui.mode,
      palette,
      reduceMotion,
      labelsVisible: ui.lyricsVisible,
      focusedIndex: focused?.index ?? null,
      animIntensity: ui.animationIntensity,
      hasBackdropImage,
    }
  }, [song, layout, connectionEngine, wordWidths, wordChorusMask, ui.mode, palette, reduceMotion, ui.lyricsVisible, focused?.index, ui.animationIntensity, hasBackdropImage])

  // Snap or initialize interpolated positions when song changes
  useEffect(() => {
    const target = layout.targets[ui.mode]
    if (interpolatedPosRef.current.length !== target.length) {
      interpolatedPosRef.current = new Float32Array(target)
    }
  }, [song.id, layout, ui.mode])

  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = container.clientWidth || window.innerWidth
    let height = container.clientHeight || window.innerHeight
    let dpr = Math.min(window.devicePixelRatio || 1, 2)
    let rafId = 0
    let disposed = false
    let prevNow = performance.now()
    let lastDatasetSig = ''

    const states = new Float32Array(Math.max(1, liveRef.current.song.words.length) * WORD_STATE_STRIDE)
    const motes = createStaticMotes(26, liveRef.current.palette)

    const resize = () => {
      width = container.clientWidth || window.innerWidth
      height = container.clientHeight || window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (width < 2 || height < 2) return
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      skyCacheRef.current.w = 0
    }

    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    observer?.observe(container)
    window.addEventListener('resize', resize)
    resize()

    const scheduleFrame = () => {
      if (disposed || rafId !== 0) return
      if (typeof document !== 'undefined' && document.hidden) return
      rafId = requestAnimationFrame(renderFrame)
    }

    const renderFrame = (now: number) => {
      rafId = 0
      if (disposed) return
      scheduleFrame()

      const dt = Math.min(0.08, Math.max(0.001, (now - prevNow) / 1000))
      prevNow = now

      if (width < 2 || height < 2) return

      const {
        song: curSong,
        layout: curLayout,
        connectionEngine: curConn,
        wordWidths: curWidths,
        wordChorusMask: curChorus,
        mode: curMode,
        palette: curPalette,
        reduceMotion: curReduce,
        labelsVisible,
        focusedIndex,
        animIntensity,
        hasBackdropImage: curHasBackdropImage,
      } = liveRef.current

      // Rebuild cached sky background only when size, palette, or backdrop mode changes
      const paletteKey = `${curPalette.backdrop}|${curPalette.accent}|${curPalette.aurora[0]}|${curPalette.nebula[0]}|${curHasBackdropImage ? 'img' : 'void'}`
      if (
        !skyCacheRef.current.canvas ||
        skyCacheRef.current.w !== width ||
        skyCacheRef.current.h !== height ||
        skyCacheRef.current.key !== paletteKey
      ) {
        skyCacheRef.current = {
          canvas: buildSkyCache(width, height, curPalette, curHasBackdropImage),
          w: width,
          h: height,
          key: paletteKey,
        }
      }

      ctx.clearRect(0, 0, width, height)
      if (skyCacheRef.current.canvas) {
        ctx.drawImage(skyCacheRef.current.canvas, 0, 0, width, height)
      }

      // Subtle animated dust twinkle (skipped if reduced motion)
      const timeSec = lyricSynchronizer.getTime()
      if (!curReduce && animIntensity > 0.05) {
        const animTime = now * 0.001
        for (let m = 0; m < motes.length; m++) {
          const mote = motes[m]
          const alpha = 0.14 + 0.34 * (0.5 + 0.5 * Math.sin(animTime * mote.speed + mote.phase))
          ctx.fillStyle = hexToRgba(mote.tint, alpha * animIntensity)
          ctx.beginPath()
          ctx.arc(mote.xFrac * width, mote.yFrac * height, mote.size, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      const words = curSong.words
      if (words.length === 0) {
        hitStarsRef.current = []
        const emptySig = `${curMode}|-1|-1|0`
        if (emptySig !== lastDatasetSig) {
          lastDatasetSig = emptySig
          canvas.dataset.mode = curMode
          canvas.dataset.stanzaIndex = '-1'
          canvas.dataset.activeLine = '-1'
          canvas.dataset.visibleStars = '0'
        }
        return
      }

      // Interpolate normalized positions cleanly toward active mode target
      const targetPos = curLayout.targets[curMode] ?? curLayout.targets[CONSTELLATION_MODES[0]]
      if (interpolatedPosRef.current.length !== targetPos.length) {
        interpolatedPosRef.current = new Float32Array(targetPos)
      } else {
        const lerpRate = curReduce ? 1 : 1 - Math.exp(-9 * dt)
        const curPos = interpolatedPosRef.current
        for (let i = 0; i < targetPos.length; i++) {
          curPos[i] += (targetPos[i] - curPos[i]) * lerpRate
        }
      }

      const stanzas = curLayout.stanzas
      const latestIdx = latestStartedWordIndexAt(words, timeSec)
      const activeStanza = getStanzaWindowAt(stanzas, timeSec)
      const { minVisibleIndex, maxVisibleIndex, stanzaIndex } = computeWindowFade(
        words,
        latestIdx,
        timeSec,
        stanzas,
      )

      let activeLine = -1
      for (let i = 0; i < curSong.lines.length; i++) {
        if (timeSec >= curSong.lines[i].start && timeSec < curSong.lines[i].end) {
          activeLine = i
          break
        }
      }

      if (!activeStanza || maxVisibleIndex < minVisibleIndex) {
        hitStarsRef.current = []
        const sig = `${curMode}|${stanzaIndex}|${activeLine}|0`
        if (sig !== lastDatasetSig) {
          lastDatasetSig = sig
          canvas.dataset.mode = curMode
          canvas.dataset.stanzaIndex = String(stanzaIndex)
          canvas.dataset.activeLine = String(activeLine)
          canvas.dataset.visibleStars = '0'
        }
        return
      }

      // Calculate safe single-page 2D viewport box clearing top HUD, YouTube dock, and bottom PlayerControls
      const isMobile = width < 768
      const hasYouTubeOverlay = !isMobile && curSong.origin === 'youtube'
      const safeLeft = isMobile ? 34 : 78
      const safeRight = width - (isMobile ? 34 : hasYouTubeOverlay ? Math.max(84, Math.min(365, width * 0.27)) : 78)
      const safeTop = isMobile ? 74 : 92
      const safeBottom = height - (isMobile ? 228 : 176)
      const safeW = Math.max(120, safeRight - safeLeft)
      const safeH = Math.max(120, safeBottom - safeTop)
      const centerX = safeLeft + safeW * 0.5
      const centerY = safeTop + safeH * 0.5
      const halfSpanX = safeW * 0.46
      const halfSpanY = safeH * 0.44

      // Screen projection & sample state only inside active stanza [wordStart..wordEnd]
      const screenX = new Float32Array(words.length)
      const screenY = new Float32Array(words.length)
      const hitStars: ScreenStar[] = []
      const stateScratch = states.length >= words.length * WORD_STATE_STRIDE
        ? states
        : new Float32Array(words.length * WORD_STATE_STRIDE)

      let visibleCount = 0
      const curPos = interpolatedPosRef.current
      for (let i = activeStanza.wordStart; i <= activeStanza.wordEnd; i++) {
        const o = i * WORD_STATE_STRIDE
        sampleWordWindowState(words, i, latestIdx, timeSec, stateScratch, o, activeStanza)

        const nx = curPos[i * 3] ?? 0
        const ny = curPos[i * 3 + 1] ?? 0
        const halfLabelW = (curWidths[i] ?? 48) * 0.5 + 10
        const px = Math.min(
          Math.max(centerX + (nx / 0.84) * halfSpanX, safeLeft + halfLabelW),
          safeRight - halfLabelW,
        )
        const py = Math.min(
          Math.max(centerY + (ny / 0.68) * halfSpanY, safeTop + 20),
          safeBottom - 26,
        )
        screenX[i] = px
        screenY[i] = py

        if (i <= latestIdx && stateScratch[o + STATE_GLOW] > 0.008) {
          visibleCount++
          hitStars.push({ wordIndex: i, x: px, y: py, hitRadius: 18 })
        }
      }
      hitStarsRef.current = hitStars

      // 1. Draw chronological hairline links inside active stanza ONLY
      const connEval = curConn.evaluateAt(timeSec, minVisibleIndex, maxVisibleIndex)
      const stanzaExitFade =
        timeSec > activeStanza.endTime
          ? 1 -
            Math.min(
              1,
              Math.max(0, (timeSec - activeStanza.endTime) / STANZA_EXIT_SECONDS),
            )
          : 1

      ctx.save()
      for (let c = 0; c < connEval.visibleConnections.length; c++) {
        const edge = connEval.visibleConnections[c]
        const x0 = screenX[edge.fromWordIndex]
        const y0 = screenY[edge.fromWordIndex]
        const x1 = screenX[edge.toWordIndex]
        const y1 = screenY[edge.toWordIndex]
        const xEnd = x0 + (x1 - x0) * edge.progress
        const yEnd = y0 + (y1 - y0) * edge.progress
        const alpha = (edge.completed ? 0.62 : 0.88) * stanzaExitFade

        if (curHasBackdropImage) {
          ctx.strokeStyle = hexToRgba(curPalette.backdrop, 0.72 * stanzaExitFade)
          ctx.lineWidth = edge.completed ? 3.0 : 3.4
          ctx.beginPath()
          ctx.moveTo(x0, y0)
          ctx.lineTo(xEnd, yEnd)
          ctx.stroke()
        }

        ctx.strokeStyle = hexToRgba(curPalette.line, alpha)
        ctx.lineWidth = edge.completed ? 1.2 : 1.55
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(xEnd, yEnd)
        ctx.stroke()

        // Midpoint tiny astrometric tick along completed lines
        if (edge.completed) {
          const mx = (x0 + x1) * 0.5
          const my = (y0 + y1) * 0.5
          ctx.fillStyle = hexToRgba(curPalette.accent, 0.5 * stanzaExitFade)
          ctx.beginPath()
          ctx.arc(mx, my, 1.2, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.restore()

      // 2. Draw pinpoint 2D stars, coordinate rings, crosshairs, and crisp labels
      ctx.save()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'

      for (let i = activeStanza.wordStart; i <= maxVisibleIndex; i++) {
        const o = i * WORD_STATE_STRIDE
        const labelAlpha = stateScratch[o + STATE_LABEL]
        const glow = stateScratch[o + STATE_GLOW]
        const halo = stateScratch[o + STATE_HALO]
        if (glow <= 0.008) continue

        const px = screenX[i]
        const py = screenY[i]
        const isCurrent = timeSec >= words[i].start - 0.03 && timeSec < words[i].end + 0.04
        const isLatest = i === latestIdx
        const isChorus = curChorus[i] === 1
        const isFocused = focusedIndex === i
        const coreColor = isCurrent || isChorus ? curPalette.chorus : curPalette.word

        // Outer fine coordinate ring
        const ringAlpha = Math.min(1, (0.28 + halo * 0.55) * stanzaExitFade)
        const ringRadius = isCurrent ? 10.5 + halo * 2.5 : 6.8
        ctx.strokeStyle = hexToRgba(isFocused ? curPalette.chorus : curPalette.accent, ringAlpha)
        ctx.lineWidth = isCurrent || isFocused ? 1.1 : 0.75
        ctx.beginPath()
        ctx.arc(px, py, ringRadius, 0, Math.PI * 2)
        ctx.stroke()

        // Active / focused rotating dashed astrometric reticle
        if (isCurrent || isLatest || isFocused) {
          const reticleR = isCurrent ? 16 : 12.5
          const angle = curReduce ? 0 : now * 0.0008
          ctx.save()
          ctx.translate(px, py)
          ctx.rotate(angle)
          ctx.setLineDash([3, 3.5])
          ctx.strokeStyle = hexToRgba(curPalette.halo, (isCurrent ? 0.72 : 0.42) * stanzaExitFade)
          ctx.lineWidth = 0.9
          ctx.beginPath()
          ctx.arc(0, 0, reticleR, 0, Math.PI * 2)
          ctx.stroke()
          ctx.setLineDash([])
          ctx.restore()
        }

        // Subtle cardinal crosshairs on active, line-first, or chorus pinpoint stars
        const isLineStart = i === activeStanza.wordStart || words[i].lineIndex !== words[i - 1]?.lineIndex
        if (isCurrent || isLineStart || isChorus || isFocused) {
          const tickInner = isCurrent ? 5.5 : 4
          const tickOuter = isCurrent ? 13 : 9.5
          ctx.strokeStyle = hexToRgba(curPalette.accent, (isCurrent ? 0.68 : 0.34) * stanzaExitFade)
          ctx.lineWidth = 0.8
          ctx.beginPath()
          ctx.moveTo(px - tickOuter, py)
          ctx.lineTo(px - tickInner, py)
          ctx.moveTo(px + tickInner, py)
          ctx.lineTo(px + tickOuter, py)
          ctx.moveTo(px, py - tickOuter)
          ctx.lineTo(px, py - tickInner)
          ctx.moveTo(px, py + tickInner)
          ctx.lineTo(px, py + tickOuter)
          ctx.stroke()
        }

        // Crisp pinpoint star disc (2.3px - 4.1px radius — compact & refined)
        const dotRadius = isCurrent ? 4.1 : isLatest ? 3.2 : 2.35
        if (curHasBackdropImage) {
          ctx.fillStyle = hexToRgba(curPalette.backdrop, 0.85 * stanzaExitFade)
          ctx.beginPath()
          ctx.arc(px, py, dotRadius + 1.8, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.fillStyle = hexToRgba(coreColor, Math.min(1, (0.76 + glow * 0.24) * stanzaExitFade))
        ctx.beginPath()
        ctx.arc(px, py, dotRadius, 0, Math.PI * 2)
        ctx.fill()

        // Inner bright white pinpoint spark
        ctx.fillStyle = hexToRgba('#ffffff', (isCurrent ? 0.98 : 0.82) * stanzaExitFade)
        ctx.beginPath()
        ctx.arc(px, py, isCurrent ? 1.8 : 1.05, 0, Math.PI * 2)
        ctx.fill()

        // Word label directly below dot (or above if very near bottom safe edge)
        if (labelsVisible && labelAlpha > 0.02) {
          const placeAbove = py > safeBottom - 36
          const labelY = placeAbove ? py - 24 : py + (isCurrent ? 15 : 12)
          ctx.font = isCurrent ? FONT_LABEL_ACTIVE : FONT_LABEL
          if (curHasBackdropImage) {
            ctx.save()
            ctx.lineJoin = 'round'
            ctx.lineWidth = isCurrent ? 4.4 : 3.8
            ctx.strokeStyle = hexToRgba(curPalette.backdrop, Math.min(1, labelAlpha * 0.94))
            ctx.strokeText(words[i].text, px, labelY)
            ctx.restore()
          }
          ctx.fillStyle = hexToRgba(
            isCurrent ? '#ffffff' : coreColor,
            Math.min(1, labelAlpha * (isCurrent ? 1 : 0.94)),
          )
          ctx.fillText(words[i].text, px, labelY)
        }
      }

      // Subtle stanza index telemetry in bottom-left safe corner above HUD
      if (stanzas.length > 0) {
        const telemetryText = `STANZA ${String(stanzaIndex + 1).padStart(2, '0')} / ${String(stanzas.length).padStart(2, '0')} · ${curMode.toUpperCase()}`
        ctx.font = FONT_COORDS
        ctx.textAlign = 'left'
        ctx.textBaseline = 'alphabetic'
        if (curHasBackdropImage) {
          ctx.lineJoin = 'round'
          ctx.lineWidth = 3.2
          ctx.strokeStyle = hexToRgba(curPalette.backdrop, 0.92)
          ctx.strokeText(telemetryText, safeLeft, safeBottom + 14)
        }
        ctx.fillStyle = hexToRgba(curPalette.accent, curHasBackdropImage ? 0.85 : 0.55)
        ctx.fillText(telemetryText, safeLeft, safeBottom + 14)
      }
      ctx.restore()

      const nextSig = `${curMode}|${stanzaIndex}|${activeLine}|${visibleCount}`
      if (nextSig !== lastDatasetSig) {
        lastDatasetSig = nextSig
        canvas.dataset.mode = curMode
        canvas.dataset.stanzaIndex = String(stanzaIndex)
        canvas.dataset.activeLine = String(activeLine)
        canvas.dataset.visibleStars = String(visibleCount)
      }
    }

    const onVisibilityChange = () => {
      if (disposed) return
      if (document.hidden) {
        if (rafId !== 0) {
          cancelAnimationFrame(rafId)
          rafId = 0
        }
      } else {
        prevNow = performance.now()
        scheduleFrame()
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    scheduleFrame()
    return () => {
      disposed = true
      if (rafId !== 0) cancelAnimationFrame(rafId)
      observer?.disconnect()
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    for (const star of hitStarsRef.current) {
      if (Math.hypot(x - star.x, y - star.y) <= star.hitRadius) {
        const w = song.words[star.wordIndex]
        if (w) {
          void setFocusedWord({
            index: w.index,
            text: w.text,
            pickedAt: performance.now(),
          })
          return
        }
      }
    }
  }

  return (
    <div ref={containerRef} className="absolute inset-0 select-none" onPointerDown={handlePointerDown}>
      <canvas
        ref={canvasRef}
        data-testid="star-chart-canvas"
        aria-label="Single-page 2D cosmic lyric star-chart"
        className="block size-full"
      />
    </div>
  )
}
