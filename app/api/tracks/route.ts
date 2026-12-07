import { NextResponse } from 'next/server'
import { parseYouTubeVideoId } from '@/lib/lyricverse/playback/youtube-source'
import { createSavedTrack, listSavedTracks } from '@/src/db/library.ts'
import { getOrCreateUser } from '@/src/db/users.ts'
import { AuthError, authenticateRequest } from '@/src/lib/auth-server'

export async function GET(request: Request) {
  try {
    const user = await authenticateRequest(request)
    await getOrCreateUser(user.uid, user.email)
    const tracks = await listSavedTracks(user.uid)
    return NextResponse.json({ tracks })
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    const message = error instanceof Error ? error.message : 'Failed to load tracks'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const user = await authenticateRequest(request)
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null

    if (!body) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }

    const youtubeUrl = typeof body.youtubeUrl === 'string' ? body.youtubeUrl.trim() : ''
    const videoId = parseYouTubeVideoId(youtubeUrl)
    if (!videoId) {
      return NextResponse.json({ error: 'Invalid YouTube link' }, { status: 400 })
    }

    const rawTitle = typeof body.title === 'string' ? body.title.trim() : ''
    const title = (rawTitle || `YouTube (${videoId})`).slice(0, 180)
    const lrcContent = typeof body.lrcContent === 'string' ? body.lrcContent.slice(0, 100000) : ''

    const track = await createSavedTrack(user.uid, user.email, {
      title,
      youtubeUrl,
      videoId,
      lrcContent,
    })

    return NextResponse.json({ track }, { status: 201 })
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    const message = error instanceof Error ? error.message : 'Failed to save track'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
