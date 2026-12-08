import { NextResponse } from 'next/server'
import { ORB_YOUTUBE_IDS } from '@/lib/lyricverse/orb-songs'

const ALLOWED_IDS = new Set<string>(ORB_YOUTUBE_IDS)
const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/

function fallbackSvg(videoId: string) {
  let hash = 0
  for (let i = 0; i < videoId.length; i++) {
    hash = (hash * 31 + videoId.charCodeAt(i)) | 0
  }
  const hueA = Math.abs(hash) % 360
  const hueB = (hueA + 48) % 360
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="256" viewBox="0 0 384 256">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="hsl(${hueA}, 52%, 18%)"/>
      <stop offset="100%" stop-color="hsl(${hueB}, 46%, 10%)"/>
    </linearGradient>
  </defs>
  <rect width="384" height="256" fill="url(#g)"/>
  <circle cx="192" cy="128" r="56" fill="none" stroke="rgba(234,244,255,0.22)" stroke-width="1.5"/>
  <circle cx="192" cy="128" r="14" fill="rgba(234,244,255,0.35)"/>
</svg>`
  return new NextResponse(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params
  if (!VIDEO_ID_PATTERN.test(id) || !ALLOWED_IDS.has(id)) {
    return NextResponse.json({ error: 'Unknown thumbnail identifier' }, { status: 404 })
  }

  const variants = [
    `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  ]

  for (const url of variants) {
    try {
      const upstream = await fetch(url, {
        signal: AbortSignal.timeout(5000),
        headers: {
          Accept: 'image/jpeg,image/webp,image/*;q=0.8',
        },
        next: { revalidate: 86400 },
      })
      if (!upstream.ok) continue

      const bytes = await upstream.arrayBuffer()
      if (bytes.byteLength === 0) continue

      return new NextResponse(bytes, {
        status: 200,
        headers: {
          'Content-Type': upstream.headers.get('content-type') || 'image/jpeg',
          'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
        },
      })
    } catch {
      // Try next variant or fall back cleanly
    }
  }

  return fallbackSvg(id)
}
