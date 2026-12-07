import { NextResponse } from 'next/server'
import { MODES } from '@/lib/lyricverse/constellation/layout'
import { THEME_IDS } from '@/lib/lyricverse/constellation/palettes'
import type { ConstellationMode, EffectSettings, QualitySetting, ThemeId } from '@/lib/lyricverse/types'
import { getUserPreferences, upsertUserPreferences } from '@/src/db/library.ts'
import { getOrCreateUser } from '@/src/db/users.ts'
import { AuthError, authenticateRequest } from '@/src/lib/auth-server'

const DEFAULT_EFFECTS: EffectSettings = {
  nebula: true,
  shootingStars: true,
  supernova: true,
  aurora: true,
  gravity: true,
  floatingObjects: true,
}

const VALID_QUALITIES: QualitySetting[] = ['auto', 'low', 'balanced', 'high']

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(Math.max(value, min), max)
    : fallback
}

function sanitizeEffects(input: unknown): EffectSettings {
  const raw = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  return {
    nebula: typeof raw.nebula === 'boolean' ? raw.nebula : DEFAULT_EFFECTS.nebula,
    shootingStars: typeof raw.shootingStars === 'boolean' ? raw.shootingStars : DEFAULT_EFFECTS.shootingStars,
    supernova: typeof raw.supernova === 'boolean' ? raw.supernova : DEFAULT_EFFECTS.supernova,
    aurora: typeof raw.aurora === 'boolean' ? raw.aurora : DEFAULT_EFFECTS.aurora,
    gravity: typeof raw.gravity === 'boolean' ? raw.gravity : DEFAULT_EFFECTS.gravity,
    floatingObjects:
      typeof raw.floatingObjects === 'boolean' ? raw.floatingObjects : DEFAULT_EFFECTS.floatingObjects,
  }
}

export async function GET(request: Request) {
  try {
    const user = await authenticateRequest(request)
    await getOrCreateUser(user.uid, user.email)
    const preferences = await getUserPreferences(user.uid)
    return NextResponse.json({ preferences })
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    const message = error instanceof Error ? error.message : 'Failed to load preferences'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  try {
    const user = await authenticateRequest(request)
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null

    if (!body) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }

    const mode = MODES.includes(body.mode as ConstellationMode)
      ? (body.mode as ConstellationMode)
      : 'sequential'
    const theme = THEME_IDS.includes(body.theme as ThemeId) ? (body.theme as ThemeId) : 'deep-space'
    const quality = VALID_QUALITIES.includes(body.quality as QualitySetting)
      ? (body.quality as QualitySetting)
      : 'auto'

    const preferences = await upsertUserPreferences(user.uid, user.email, {
      mode,
      theme,
      quality,
      lyricsVisible: typeof body.lyricsVisible === 'boolean' ? body.lyricsVisible : true,
      effects: sanitizeEffects(body.effects),
      volume: clamp(body.volume, 0, 1, 0.9),
      cameraIntensity: clamp(body.cameraIntensity, 0, 1.5, 1),
      animationIntensity: clamp(body.animationIntensity, 0, 1.5, 1),
    })

    return NextResponse.json({ preferences })
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    const message = error instanceof Error ? error.message : 'Failed to save preferences'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
