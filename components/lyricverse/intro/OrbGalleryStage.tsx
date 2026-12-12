'use client'

import { useEffect, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import type { Palette } from '@/lib/lyricverse/constellation/palettes'
import { ORB_THUMBNAIL_URLS, ORB_TRACK_LABELS } from '@/lib/lyricverse/orb-songs'

const COLS = 12
const ROWS = 8
const TILES = COLS * ROWS

const SPHERE = {
  R: 1,
  nEquator: 20,
  latLimit: 84,
  gap: 0.12,
} as const

const ASPECTS = [1.62, 1.56, 1.5, 1.5, 1.5, 1.44, 1.38, 1.32] as const
const HOVER_POP = 1.13
const AUTO_ROTATION_RAD_PER_SEC = (Math.PI * 2) / 22
const REST_PITCH = 0.24
const REST_TILT_Z = -0.26
const SEG = 7
const PER = 4 * (SEG + 1)

export interface OrbHoverInfo {
  tileIndex: number
  label: string
  latDeg: number
  lonDeg: number
}

interface CardRecord {
  lat: number
  lon: number
  rad: number
  w: number
  h: number
  roll: number
  tile: number
  basis: { n: [number, number, number]; R: [number, number, number]; U: [number, number, number] }
  outline: [number, number][]
  vBase: number
}

interface OrbGalleryStageProps {
  palette: Palette
  reduceMotion: boolean
  clearanceRefs: readonly RefObject<HTMLElement | null>[]
  onFirstDrag?: () => void
  onHoverChange?: (info: OrbHoverInfo | null) => void
}

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = <T,>(r: () => number, arr: readonly T[]) =>
  arr[Math.min(arr.length - 1, (r() * arr.length) | 0)]

const rr = (r: () => number, a: number, b: number) => a + r() * (b - a)

function buildCards(): CardRecord[] {
  const r = mulberry32(424242)
  const out: CardRecord[] = []
  const lim = (SPHERE.latLimit * Math.PI) / 180
  const cellEq = (2 * Math.PI) / SPHERE.nEquator
  const nRings = Math.max(1, Math.round((lim * 2) / (cellEq / 1.5)))
  const pitch = (lim * 2) / nRings

  for (let j = 0; j <= nRings; j++) {
    const lat = -lim + j * pitch
    const cl = Math.max(0.05, Math.cos(lat))
    const n = Math.max(1, Math.round(SPHERE.nEquator * cl))
    const cellW = (2 * Math.PI * cl) / n
    const cellH = pitch
    const maxW = cellW * (1 - SPHERE.gap)
    const maxH = cellH * (1 - SPHERE.gap)
    const off = r() * Math.PI * 2

    for (let i = 0; i < n; i++) {
      const asp = pick(r, ASPECTS)
      const roll = rr(r, -0.045, 0.045)
      const ca = Math.cos(roll)
      const sa = Math.abs(Math.sin(roll))
      let w = Math.min(maxW / (ca + sa / asp), maxH / (ca / asp + sa))
      w *= rr(r, 0.85, 0.95)
      const h = w / asp
      const slackLon = Math.max(0, (cellW - (w * ca + h * sa)) / 2)
      out.push({
        lat,
        lon: off + (i / n) * Math.PI * 2 + (slackLon / cl) * rr(r, -0.85, 0.85),
        rad: SPHERE.R * (1 + rr(r, 0.006, 0.024)),
        w,
        h,
        roll,
        tile: 0,
        basis: { n: [0, 0, 1], R: [1, 0, 0], U: [0, 1, 0] },
        outline: [],
        vBase: 0,
      })
    }
  }

  const idx = out.map((_, i) => i)
  for (let i = idx.length - 1; i > 0; i--) {
    const k = (r() * (i + 1)) | 0
    ;[idx[i], idx[k]] = [idx[k], idx[i]]
  }
  idx.forEach((o, i) => {
    out[o].tile = i % TILES
  })

  const dir = out.map((c) => {
    const cl = Math.cos(c.lat)
    return [cl * Math.sin(c.lon), Math.sin(c.lat), cl * Math.cos(c.lon)] as const
  })

  const minDot = Math.cos(0.62)
  const clash = (i: number) => {
    for (let j = 0; j < out.length; j++) {
      if (j === i || out[j].tile !== out[i].tile) continue
      const d = dir[i][0] * dir[j][0] + dir[i][1] * dir[j][1] + dir[i][2] * dir[j][2]
      if (d > minDot) return true
    }
    return false
  }

  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < out.length; i++) {
      if (!clash(i)) continue
      for (let t = 0; t < 24; t++) {
        const k = (r() * out.length) | 0
        if (k === i) continue
        const a = out[i].tile
        const b = out[k].tile
        out[i].tile = b
        out[k].tile = a
        if (!clash(i) && !clash(k)) break
        out[i].tile = a
        out[k].tile = b
      }
    }
  }

  return out
}

function cardOutline(w: number, h: number, rad: number, seg: number): [number, number][] {
  const a = w / 2
  const b = h / 2
  const q = Math.min(rad, a * 0.9, b * 0.9)
  const pts: [number, number][] = []
  const corners: [number, number, number][] = [
    [a - q, b - q, 0],
    [-a + q, b - q, Math.PI / 2],
    [-a + q, -b + q, Math.PI],
    [a - q, -b + q, -Math.PI / 2],
  ]
  for (const [cx, cy, a0] of corners) {
    for (let s = 0; s <= seg; s++) {
      const t = a0 + (s / seg) * (Math.PI / 2)
      pts.push([cx + Math.cos(t) * q, cy + Math.sin(t) * q])
    }
  }
  return pts
}

function cardBasis(c: CardRecord) {
  const cl = Math.cos(c.lat)
  const sl = Math.sin(c.lat)
  const cs = Math.cos(c.lon)
  const sn = Math.sin(c.lon)
  const n: [number, number, number] = [cl * sn, sl, cl * cs]
  const u: [number, number, number] = [-sl * sn, cl, -sl * cs]
  const g: [number, number, number] = [
    u[1] * n[2] - u[2] * n[1],
    u[2] * n[0] - u[0] * n[2],
    u[0] * n[1] - u[1] * n[0],
  ]
  const cr = Math.cos(c.roll)
  const sr = Math.sin(c.roll)
  return {
    n,
    R: [g[0] * cr + u[0] * sr, g[1] * cr + u[1] * sr, g[2] * cr + u[2] * sr] as [number, number, number],
    U: [u[0] * cr - g[0] * sr, u[1] * cr - g[1] * sr, u[2] * cr - g[2] * sr] as [number, number, number],
  }
}

function writeCard(pos: Float32Array, c: CardRecord, scale: number, radMul: number) {
  const b = c.basis
  const rad = c.rad * radMul
  const ox = b.n[0] * rad
  const oy = b.n[1] * rad
  const oz = b.n[2] * rad
  let p = c.vBase * 3
  pos[p++] = ox
  pos[p++] = oy
  pos[p++] = oz
  for (let i = 0; i < c.outline.length; i++) {
    const x = c.outline[i][0] * scale
    const y = c.outline[i][1] * scale
    pos[p++] = ox + b.R[0] * x + b.U[0] * y
    pos[p++] = oy + b.R[1] * x + b.U[1] * y
    pos[p++] = oz + b.R[2] * x + b.U[2] * y
  }
}

/**
 * Builds spherical latitude/longitude graticule lines, intersection surface nodes,
 * polar axis needles, and sweeping geodesic arcs anchored inside spinGroup.
 */
function buildGlobeGraticule(accentColor: string, ringColor: string) {
  const rGrid = 0.945
  const lonCount = 12
  const latDegs = [-60, -35, -15, 0, 15, 35, 60]
  const segs = 48

  const lineVerts: number[] = []
  const nodeVerts: number[] = []

  // Longitudinal meridians
  for (let m = 0; m < lonCount; m++) {
    const lon = (m / lonCount) * Math.PI * 2
    const cs = Math.cos(lon)
    const sn = Math.sin(lon)
    for (let s = 0; s < segs; s++) {
      const a0 = -Math.PI / 2 + (s / segs) * Math.PI
      const a1 = -Math.PI / 2 + ((s + 1) / segs) * Math.PI
      lineVerts.push(
        rGrid * Math.cos(a0) * sn,
        rGrid * Math.sin(a0),
        rGrid * Math.cos(a0) * cs,
        rGrid * Math.cos(a1) * sn,
        rGrid * Math.sin(a1),
        rGrid * Math.cos(a1) * cs,
      )
    }
  }

  // Latitude parallels & intersection nodes
  for (const deg of latDegs) {
    const lat = (deg * Math.PI) / 180
    const y = rGrid * Math.sin(lat)
    const rad = rGrid * Math.cos(lat)
    for (let s = 0; s < segs; s++) {
      const t0 = (s / segs) * Math.PI * 2
      const t1 = ((s + 1) / segs) * Math.PI * 2
      lineVerts.push(
        rad * Math.sin(t0),
        y,
        rad * Math.cos(t0),
        rad * Math.sin(t1),
        y,
        rad * Math.cos(t1),
      )
    }
    for (let m = 0; m < lonCount; m++) {
      const lon = (m / lonCount) * Math.PI * 2
      const nr = 1.032
      nodeVerts.push(
        nr * Math.cos(lat) * Math.sin(lon),
        nr * Math.sin(lat),
        nr * Math.cos(lat) * Math.cos(lon),
      )
    }
  }

  // Polar axis spires
  lineVerts.push(0, -1.36, 0, 0, 1.36, 0)

  const gridGeo = new THREE.BufferGeometry()
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineVerts, 3))
  const gridMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(ringColor),
    transparent: true,
    opacity: 0.24,
  })
  const gridLines = new THREE.LineSegments(gridGeo, gridMat)

  const nodeGeo = new THREE.BufferGeometry()
  nodeGeo.setAttribute('position', new THREE.Float32BufferAttribute(nodeVerts, 3))
  const nodeMat = new THREE.PointsMaterial({
    color: new THREE.Color(accentColor),
    size: 0.028,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.72,
  })
  const nodePoints = new THREE.Points(nodeGeo, nodeMat)

  // Four subtle great-circle telemetry arcs around the exterior
  const arcVerts: number[] = []
  const arcPairs: [[number, number], [number, number]][] = [
    [
      [0.45, -0.6],
      [-0.35, 0.9],
    ],
    [
      [-0.5, 1.9],
      [0.65, 3.3],
    ],
    [
      [0.2, 4.1],
      [-0.6, 5.5],
    ],
    [
      [-0.2, -2.4],
      [0.55, -0.8],
    ],
  ]

  const v0 = new THREE.Vector3()
  const v1 = new THREE.Vector3()
  const vMid = new THREE.Vector3()
  const arcSteps = 22
  for (const [[lat0, lon0], [lat1, lon1]] of arcPairs) {
    v0.set(
      Math.cos(lat0) * Math.sin(lon0),
      Math.sin(lat0),
      Math.cos(lat0) * Math.cos(lon0),
    ).normalize()
    v1.set(
      Math.cos(lat1) * Math.sin(lon1),
      Math.sin(lat1),
      Math.cos(lat1) * Math.cos(lon1),
    ).normalize()

    for (let s = 0; s < arcSteps; s++) {
      const f0 = s / arcSteps
      const f1 = (s + 1) / arcSteps
      const lift0 = 1.035 + Math.sin(f0 * Math.PI) * 0.11
      const lift1 = 1.035 + Math.sin(f1 * Math.PI) * 0.11
      vMid.copy(v0).lerp(v1, f0).normalize().multiplyScalar(lift0)
      arcVerts.push(vMid.x, vMid.y, vMid.z)
      vMid.copy(v0).lerp(v1, f1).normalize().multiplyScalar(lift1)
      arcVerts.push(vMid.x, vMid.y, vMid.z)
    }
  }

  const arcGeo = new THREE.BufferGeometry()
  arcGeo.setAttribute('position', new THREE.Float32BufferAttribute(arcVerts, 3))
  const arcMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(accentColor),
    transparent: true,
    opacity: 0.4,
  })
  const arcLines = new THREE.LineSegments(arcGeo, arcMat)

  return {
    gridLines,
    nodePoints,
    arcLines,
    geometries: [gridGeo, nodeGeo, arcGeo],
    materials: [gridMat, nodeMat, arcMat],
  }
}

function buildOrbitalTrack(radius: number, withDegreeTicks: boolean, color: string, opacity: number) {
  const segs = 96
  const verts: number[] = []
  for (let s = 0; s < segs; s++) {
    const t0 = (s / segs) * Math.PI * 2
    const t1 = ((s + 1) / segs) * Math.PI * 2
    verts.push(
      Math.cos(t0) * radius,
      0,
      Math.sin(t0) * radius,
      Math.cos(t1) * radius,
      0,
      Math.sin(t1) * radius,
    )
  }

  if (withDegreeTicks) {
    for (let deg = 0; deg < 360; deg += 5) {
      const rad = (deg * Math.PI) / 180
      const len = deg % 30 === 0 ? 0.048 : deg % 15 === 0 ? 0.028 : 0.014
      verts.push(
        Math.cos(rad) * radius,
        0,
        Math.sin(rad) * radius,
        Math.cos(rad) * (radius + len),
        0,
        Math.sin(rad) * (radius + len),
      )
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  const mat = new THREE.LineBasicMaterial({
    color: new THREE.Color(color),
    transparent: true,
    opacity,
  })
  return { line: new THREE.LineSegments(geo, mat), geo, mat }
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  im: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  const iw = im.naturalWidth || im.width
  const ih = im.naturalHeight || im.height
  if (!iw || !ih) return
  const srcRatio = iw / ih
  const dstRatio = dw / dh
  let sx = 0
  let sy = 0
  let sw = iw
  let sh = ih
  if (srcRatio > dstRatio) {
    sw = ih * dstRatio
    sx = (iw - sw) / 2
  } else {
    sh = iw / dstRatio
    sy = (ih - sh) / 2
  }
  ctx.drawImage(im, sx, sy, sw, sh, dx, dy, dw, dh)
}

function clearTo(cx: number, cy: number, el: HTMLElement | null) {
  if (!el) return Number.POSITIVE_INFINITY
  const r = el.getBoundingClientRect()
  if (r.width === 0 && r.height === 0) return Number.POSITIVE_INFINITY
  const dx = Math.max(r.left - cx, 0, cx - r.right)
  const dy = Math.max(r.top - cy, 0, cy - r.bottom)
  return Math.hypot(dx, dy)
}

export function OrbGalleryStage({
  palette,
  reduceMotion,
  clearanceRefs,
  onFirstDrag,
  onHoverChange,
}: OrbGalleryStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const themeTintRef = useRef(new THREE.Color('#ffffff'))
  const backdropRef = useRef(palette.backdrop)
  const accentRef = useRef(palette.accent)
  const ringRef = useRef(palette.ring)
  const reduceRef = useRef(reduceMotion)
  const dragCallbackRef = useRef(onFirstDrag)
  const hoverCallbackRef = useRef(onHoverChange)
  const paletteMaterialsRef = useRef<{
    coreMat?: THREE.MeshBasicMaterial
    gridMat?: THREE.LineBasicMaterial
    nodeMat?: THREE.PointsMaterial
    arcMat?: THREE.LineBasicMaterial
    ringMats: THREE.LineBasicMaterial[]
    beaconMats: THREE.MeshBasicMaterial[]
  }>({ ringMats: [], beaconMats: [] })

  useEffect(() => {
    const tint = new THREE.Color('#ffffff').lerp(new THREE.Color(palette.glass), 0.14)
    themeTintRef.current.copy(tint)
    backdropRef.current = palette.backdrop
    accentRef.current = palette.accent
    ringRef.current = palette.ring

    const pm = paletteMaterialsRef.current
    pm.coreMat?.color.set(palette.backdrop)
    pm.gridMat?.color.set(palette.ring)
    pm.nodeMat?.color.set(palette.accent)
    pm.arcMat?.color.set(palette.accent)
    for (const m of pm.ringMats) m.color.set(palette.accent)
    for (const m of pm.beaconMats) m.color.set(palette.chorus)
  }, [palette])

  useEffect(() => {
    reduceRef.current = reduceMotion
  }, [reduceMotion])

  useEffect(() => {
    dragCallbackRef.current = onFirstDrag
  }, [onFirstDrag])

  useEffect(() => {
    hoverCallbackRef.current = onHoverChange
  }, [onHoverChange])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const parent = canvas.parentElement
    if (!parent) return

    let disposed = false
    let rafId = 0
    let resizeObserver: ResizeObserver | null = null

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      return
    }

    const glCtx = renderer.getContext()
    const glRenderer = String(glCtx.getParameter(glCtx.RENDERER) || '')
    const isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(glRenderer)

    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.setClearColor(0x000000, 0)

    const maxTex = renderer.capabilities.maxTextureSize || 4096
    const tileW = isSoftwareGl ? 192 : maxTex >= 4608 ? 384 : 256
    const tileH = isSoftwareGl ? 128 : maxTex >= 4608 ? 256 : 170

    const atlasCanvas = document.createElement('canvas')
    atlasCanvas.width = tileW * COLS
    atlasCanvas.height = tileH * ROWS
    const atlasCtx = atlasCanvas.getContext('2d')
    if (atlasCtx) {
      atlasCtx.fillStyle = backdropRef.current
      atlasCtx.fillRect(0, 0, atlasCanvas.width, atlasCanvas.height)
    }

    const atlasTex = new THREE.CanvasTexture(atlasCanvas)
    atlasTex.flipY = false
    atlasTex.colorSpace = THREE.SRGBColorSpace
    atlasTex.anisotropy = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy())
    atlasTex.minFilter = THREE.LinearMipmapLinearFilter
    atlasTex.magFilter = THREE.LinearFilter
    atlasTex.generateMipmaps = true

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(19, 1, 0.1, 60)

    const cards = buildCards()
    const hoverT = new Float32Array(cards.length)
    const live = new Set<number>()

    const vCount = cards.length * (PER + 1)
    const pos = new Float32Array(vCount * 3)
    const uv = new Float32Array(vCount * 2)
    const col = new Float32Array(vCount * 3).fill(1)
    const idx = new Uint32Array(cards.length * PER * 3)
    const tileU = 1 / COLS
    const tileV = 1 / ROWS
    const inset = 0.5 / tileW
    let up = 0
    let ip = 0
    let vbase = 0

    for (const c of cards) {
      c.basis = cardBasis(c)
      c.outline = cardOutline(c.w, c.h, c.w * 0.065, SEG)
      c.vBase = vbase
      writeCard(pos, c, 1, 1)

      const cl = c.tile % COLS
      const row = (c.tile / COLS) | 0
      const asp = c.w / c.h
      const tileAsp = tileW / tileH
      const us = asp > tileAsp ? 1 : asp / tileAsp
      const vs = asp > tileAsp ? tileAsp / asp : 1

      uv[up++] = (cl + 0.5) * tileU
      uv[up++] = (row + 0.5) * tileV
      for (let i = 0; i < c.outline.length; i++) {
        const lu = 0.5 + (c.outline[i][0] / c.w) * us
        const lv = 0.5 + (c.outline[i][1] / c.h) * vs
        uv[up++] = (cl + Math.min(1 - inset, Math.max(inset, lu))) * tileU
        uv[up++] = (row + (1 - Math.min(1 - inset, Math.max(inset, lv)))) * tileV
      }
      for (let i = 0; i < PER; i++) {
        idx[ip++] = vbase
        idx[ip++] = vbase + 1 + i
        idx[ip++] = vbase + 1 + ((i + 1) % PER)
      }
      vbase += PER + 1
    }

    const geo = new THREE.BufferGeometry()
    const posAttr = new THREE.BufferAttribute(pos, 3)
    const colAttr = new THREE.BufferAttribute(col, 3)
    geo.setAttribute('position', posAttr)
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    geo.setAttribute('color', colAttr)
    geo.setIndex(new THREE.BufferAttribute(idx, 1))
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.45)

    const mat = new THREE.MeshBasicMaterial({
      map: atlasTex,
      side: THREE.FrontSide,
      vertexColors: true,
      toneMapped: false,
    })
    const cardMesh = new THREE.Mesh(geo, mat)

    // 1. Inner dark occulting sphere separating front tiles cleanly from back hemisphere
    const coreGeo = new THREE.SphereGeometry(0.905, 32, 24)
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(backdropRef.current),
      transparent: false,
      opacity: 1,
    })
    const coreMesh = new THREE.Mesh(coreGeo, coreMat)

    // 2. Spherical lat/lon graticule, surface intersection nodes & geodesic telemetry arcs
    const graticule = buildGlobeGraticule(accentRef.current, ringRef.current)

    // Outer celestial axial tilt group + inner spin group
    const tiltGroup = new THREE.Group()
    tiltGroup.rotation.set(REST_PITCH, 0, REST_TILT_Z)
    const spinGroup = new THREE.Group()
    spinGroup.add(coreMesh)
    spinGroup.add(graticule.gridLines)
    spinGroup.add(graticule.nodePoints)
    spinGroup.add(graticule.arcLines)
    spinGroup.add(cardMesh)
    tiltGroup.add(spinGroup)

    // 3. Three tilted orbital tracks around the tilted sphere with luminous satellite beacons
    const orbitalConfigs = [
      { radius: 1.16, ticks: true, tiltX: 0.04, tiltY: 0, tiltZ: 0, opacity: 0.42, speed: 0.34, beacons: 2 },
      { radius: 1.27, ticks: false, tiltX: 0.44, tiltY: 0.18, tiltZ: 0.28, opacity: 0.24, speed: -0.22, beacons: 1 },
      { radius: 1.38, ticks: false, tiltX: -0.52, tiltY: 0.45, tiltZ: -0.18, opacity: 0.18, speed: 0.16, beacons: 1 },
    ] as const

    const orbitalGroups: Array<{ group: THREE.Group; speed: number }> = []
    const extraGeos: THREE.BufferGeometry[] = [coreGeo, ...graticule.geometries]
    const extraMats: THREE.Material[] = [coreMat, ...graticule.materials]
    const ringMats: THREE.LineBasicMaterial[] = []
    const beaconMats: THREE.MeshBasicMaterial[] = []

    const beaconGeo = new THREE.SphereGeometry(0.017, 10, 10)
    extraGeos.push(beaconGeo)

    for (const cfg of orbitalConfigs) {
      const og = new THREE.Group()
      og.rotation.set(cfg.tiltX, cfg.tiltY, cfg.tiltZ)
      const track = buildOrbitalTrack(cfg.radius, cfg.ticks, accentRef.current, cfg.opacity)
      og.add(track.line)
      extraGeos.push(track.geo)
      extraMats.push(track.mat)
      ringMats.push(track.mat)

      for (let b = 0; b < cfg.beacons; b++) {
        const bMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(palette.chorus),
          transparent: true,
          opacity: 0.9,
        })
        const bMesh = new THREE.Mesh(beaconGeo, bMat)
        const angle = (b / cfg.beacons) * Math.PI * 2 + 0.6
        bMesh.position.set(Math.cos(angle) * cfg.radius, 0, Math.sin(angle) * cfg.radius)
        og.add(bMesh)
        extraMats.push(bMat)
        beaconMats.push(bMat)
      }

      tiltGroup.add(og)
      orbitalGroups.push({ group: og, speed: cfg.speed })
    }

    // 4. Outer subtle camera-facing Fresnel rim circle framing the orb boundary
    const rimVerts: number[] = []
    const rimSegs = 96
    const rimR = 1.055
    for (let s = 0; s < rimSegs; s++) {
      const a0 = (s / rimSegs) * Math.PI * 2
      const a1 = ((s + 1) / rimSegs) * Math.PI * 2
      rimVerts.push(Math.cos(a0) * rimR, Math.sin(a0) * rimR, 0, Math.cos(a1) * rimR, Math.sin(a1) * rimR, 0)
    }
    const rimGeo = new THREE.BufferGeometry()
    rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(rimVerts, 3))
    const rimMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(accentRef.current),
      transparent: true,
      opacity: 0.16,
    })
    const rimCircle = new THREE.LineSegments(rimGeo, rimMat)
    extraGeos.push(rimGeo)
    extraMats.push(rimMat)
    ringMats.push(rimMat)
    scene.add(rimCircle)

    paletteMaterialsRef.current = {
      coreMat,
      gridMat: graticule.materials[0] as THREE.LineBasicMaterial,
      nodeMat: graticule.materials[1] as THREE.PointsMaterial,
      arcMat: graticule.materials[2] as THREE.LineBasicMaterial,
      ringMats,
      beaconMats,
    }

    scene.add(tiltGroup)

    // Populate atlas progressively with real YouTube music video thumbnails
    let atlasDirty = false
    const pendingImages: HTMLImageElement[] = []
    ORB_THUMBNAIL_URLS.slice(0, TILES).forEach((src, i) => {
      const im = new Image()
      im.onload = () => {
        if (disposed || !atlasCtx) return
        drawCoverImage(atlasCtx, im, (i % COLS) * tileW, ((i / COLS) | 0) * tileH, tileW, tileH)
        atlasDirty = true
      }
      im.onerror = () => {
        // Fallback color backing already painted on atlas canvas
      }
      im.src = src
      pendingImages.push(im)
    })

    let fitW = 0
    let fitH = 0
    const fitCamera = (force = false) => {
      const w = parent.clientWidth
      const h = parent.clientHeight
      if (w < 2 || h < 2) return
      if (!force && w === fitW && h === fitH) return
      fitW = w
      fitH = h

      const D = 3.55
      const alpha = Math.asin(1 / D)
      let diameter: number
      if (window.innerWidth <= 900) {
        diameter = Math.min(0.86 * w, 0.86 * h)
        tiltGroup.position.y = 0
      } else {
        const cx = w / 2
        const cy = h / 2
        let clearanceRadius = Number.POSITIVE_INFINITY
        for (const ref of clearanceRefs) {
          clearanceRadius = Math.min(clearanceRadius, clearTo(cx, cy, ref.current) + 20)
        }
        const preferredRadius = Math.min(0.30 * w, 0.37 * h)
        const radius = Math.max(preferredRadius * 0.85, Math.min(preferredRadius, clearanceRadius))
        diameter = 2 * Math.max(145, radius)
        tiltGroup.position.y = -0.025
      }
      rimCircle.position.copy(tiltGroup.position)
      const halfFov = Math.atan((Math.tan(alpha) * h) / diameter)
      camera.fov = Math.max(4, Math.min(100, (halfFov * 2 * 180) / Math.PI))
      camera.aspect = w / h
      camera.position.set(0, 0, D)
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2))
      renderer.setSize(w, h, false)
    }

    let yaw = 0
    let pitch = 0
    let yawVel = 0
    let pitchVel = 0
    let dragging = false
    let draggedOnce = false
    let lastPointer: { x: number; y: number } | null = null

    const canHover =
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(hover:hover) and (pointer:fine)').matches
    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const hoverBall = new THREE.Sphere(new THREE.Vector3(), 1.08)
    const hitPt = new THREE.Vector3()
    const scratchColor = new THREE.Color()
    let hoverPos: { x: number; y: number } | null = null
    let hoverIdx = -1
    let dimT = 0
    let slowT = 0

    const radPx = () => Math.min(canvas.clientWidth, canvas.clientHeight) || 1

    const onPointerDown = (e: PointerEvent) => {
      dragging = true
      if (!draggedOnce) {
        draggedOnce = true
        dragCallbackRef.current?.()
      }
      canvas.style.cursor = 'grabbing'
      try {
        canvas.setPointerCapture(e.pointerId)
      } catch {
        // Ignore if pointer capture is unsupported
      }
      lastPointer = { x: e.clientX, y: e.clientY }
    }

    const onPointerMove = (e: PointerEvent) => {
      if (canHover && e.pointerType !== 'touch') {
        const b = canvas.getBoundingClientRect()
        hoverPos = {
          x: ((e.clientX - b.left) / b.width) * 2 - 1,
          y: -((e.clientY - b.top) / b.height) * 2 + 1,
        }
      }
      if (!dragging || !lastPointer) return
      const dx = e.clientX - lastPointer.x
      const dy = e.clientY - lastPointer.y
      lastPointer = { x: e.clientX, y: e.clientY }
      const k = 2.6 / radPx()
      yaw += dx * k
      yawVel = dx * k * 60 * 0.35
      pitch = Math.max(-0.32, Math.min(0.32, pitch + dy * k * 0.55))
      pitchVel = dy * k * 60 * 0.2
    }

    const endDrag = (e: PointerEvent) => {
      if (!dragging) return
      dragging = false
      canvas.style.cursor = 'grab'
      lastPointer = null
      try {
        canvas.releasePointerCapture(e.pointerId)
      } catch {
        // Ignore if not captured
      }
    }

    const onPointerLeave = (e: PointerEvent) => {
      hoverPos = null
      endDrag(e)
    }

    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', endDrag)
    canvas.addEventListener('pointercancel', endDrag)
    canvas.addEventListener('pointerleave', onPointerLeave)

    const onWindowResize = () => fitCamera(true)
    window.addEventListener('resize', onWindowResize)
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => fitCamera())
      resizeObserver.observe(parent)
    }

    fitCamera(true)

    let prev = performance.now()
    const updateHover = (dt: number) => {
      let want = -1
      if (hoverPos && !dragging && canHover) {
        ndc.set(hoverPos.x, hoverPos.y)
        raycaster.setFromCamera(ndc, camera)
        hoverBall.center.copy(tiltGroup.position)
        if (raycaster.ray.intersectsSphere(hoverBall)) {
          const hit = raycaster.intersectObject(cardMesh, false)[0]
          if (hit && hit.faceIndex != null) {
            want = Math.floor(hit.faceIndex / PER)
          } else if (hoverIdx >= 0) {
            want = hoverIdx
          } else if (raycaster.ray.intersectSphere(hoverBall, hitPt)) {
            cardMesh.worldToLocal(hitPt).normalize()
            let best = -1
            let bd = -2
            for (let i = 0; i < cards.length; i++) {
              const n = cards[i].basis.n
              const d = n[0] * hitPt.x + n[1] * hitPt.y + n[2] * hitPt.z
              if (d > bd) {
                bd = d
                best = i
              }
            }
            want = best
          }
        }
      }

      if (want !== hoverIdx) {
        if (hoverIdx >= 0) live.add(hoverIdx)
        if (want >= 0) live.add(want)
        hoverIdx = want
        if (hoverIdx >= 0 && cards[hoverIdx]) {
          const card = cards[hoverIdx]
          const latDeg = Math.round((card.lat * 180) / Math.PI)
          const rawLon = Math.round((card.lon * 180) / Math.PI) % 360
          const lonDeg = rawLon > 180 ? rawLon - 360 : rawLon < -180 ? rawLon + 360 : rawLon
          hoverCallbackRef.current?.({
            tileIndex: card.tile,
            label: ORB_TRACK_LABELS[card.tile] ?? 'Curated Track',
            latDeg,
            lonDeg,
          })
        } else {
          hoverCallbackRef.current?.(null)
        }
      }

      const ease = 1 - Math.pow(0.0009, dt)
      dimT += ((hoverIdx >= 0 ? 1 : 0) - dimT) * ease
      slowT += ((hoverIdx >= 0 ? 1 : 0) - slowT) * ease
      const dimTo = 1 - 0.24 * dimT
      scratchColor.copy(themeTintRef.current).multiplyScalar(dimTo)
      mat.color.copy(scratchColor)

      let movedGeo = false
      let movedCol = false
      for (const i of Array.from(live)) {
        const target = i === hoverIdx ? 1 : 0
        const t = hoverT[i] + (target - hoverT[i]) * ease
        hoverT[i] = Math.abs(t - target) < 0.0015 ? target : t
        const c = cards[i]
        const k = 1 + hoverT[i] * (HOVER_POP - 1)
        writeCard(pos, c, k, k)
        movedGeo = true

        const lift = 1 + hoverT[i] * (1 / dimTo - 1)
        const v0 = c.vBase * 3
        const v1 = v0 + (PER + 1) * 3
        for (let v = v0; v < v1; v++) col[v] = lift
        movedCol = true

        if (hoverT[i] === 0 && i !== hoverIdx) live.delete(i)
      }

      if (movedGeo) posAttr.needsUpdate = true
      if (movedCol) colAttr.needsUpdate = true
    }

    let contextLost = false
    const scheduleFrame = () => {
      if (disposed || contextLost || rafId !== 0) return
      if (typeof document !== 'undefined' && document.hidden) return
      rafId = requestAnimationFrame(tick)
    }

    const tick = (now: number) => {
      rafId = 0
      if (disposed || contextLost) return
      scheduleFrame()
      let dt = (now - prev) / 1000
      prev = now
      if (dt > 0.1) dt = 0.1
      fitCamera()

      if (atlasDirty) {
        atlasDirty = false
        atlasTex.needsUpdate = true
      }

      if (!dragging) {
        const autoSpeed = reduceRef.current ? 0 : AUTO_ROTATION_RAD_PER_SEC
        yaw += (autoSpeed * (1 - 0.78 * slowT) + yawVel) * dt
        yawVel *= Math.pow(0.0016, dt)
        pitch += pitchVel * dt
        pitchVel *= Math.pow(0.0016, dt)
        pitch *= Math.pow(0.22, dt)
      }

      if (!reduceRef.current) {
        for (const orb of orbitalGroups) {
          orb.group.rotation.y += orb.speed * dt
        }
      }

      spinGroup.rotation.set(pitch, yaw, 0)
      updateHover(dt)
      renderer.render(scene, camera)
    }

    const onContextLost = (e: Event) => {
      e.preventDefault()
      contextLost = true
      if (rafId !== 0) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    }

    const onContextRestored = () => {
      if (disposed) return
      contextLost = false
      atlasTex.needsUpdate = true
      fitCamera(true)
      prev = performance.now()
      scheduleFrame()
    }

    const onVisibilityChange = () => {
      if (disposed || contextLost) return
      if (document.hidden) {
        if (rafId !== 0) {
          cancelAnimationFrame(rafId)
          rafId = 0
        }
      } else {
        prev = performance.now()
        scheduleFrame()
      }
    }

    canvas.addEventListener('webglcontextlost', onContextLost)
    canvas.addEventListener('webglcontextrestored', onContextRestored)
    document.addEventListener('visibilitychange', onVisibilityChange)
    scheduleFrame()

    return () => {
      disposed = true
      if (rafId !== 0) cancelAnimationFrame(rafId)
      resizeObserver?.disconnect()
      window.removeEventListener('resize', onWindowResize)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      canvas.removeEventListener('webglcontextrestored', onContextRestored)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', endDrag)
      canvas.removeEventListener('pointercancel', endDrag)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      for (const im of pendingImages) {
        im.onload = null
        im.onerror = null
      }
      geo.dispose()
      mat.dispose()
      for (const g of extraGeos) g.dispose()
      for (const m of extraMats) m.dispose()
      atlasTex.dispose()
      renderer.dispose()
    }
  }, [clearanceRefs, palette.chorus])

  return (
    <canvas
      ref={canvasRef}
      data-testid="orb-gallery-canvas"
      aria-label="Interactive 3D orbital globe of curated music videos"
      className="absolute inset-0 block size-full cursor-grab touch-none"
    />
  )
}
