import { NextResponse } from 'next/server'
import { deleteSavedTrack } from '@/src/db/library.ts'
import { AuthError, authenticateRequest } from '@/src/lib/auth-server'

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await authenticateRequest(request)
    const { id } = await context.params
    const trackId = Number.parseInt(id, 10)
    if (!Number.isFinite(trackId) || trackId <= 0) {
      return NextResponse.json({ error: 'Invalid track ID' }, { status: 400 })
    }

    const removed = await deleteSavedTrack(user.uid, trackId)
    if (!removed) {
      return NextResponse.json({ error: 'Track not found' }, { status: 404 })
    }

    return NextResponse.json({ deleted: true })
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    const message = error instanceof Error ? error.message : 'Failed to remove track'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
