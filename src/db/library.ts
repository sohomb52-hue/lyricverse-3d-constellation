import { and, desc, eq } from 'drizzle-orm'
import { db } from './index.ts'
import { savedTracks, userPreferences, users, type DbEffectSettings } from './schema.ts'
import { getOrCreateUser } from './users.ts'

export interface SavedTrackInput {
  title: string
  youtubeUrl: string
  videoId: string
  lrcContent: string
}

export interface UserPreferencesInput {
  mode: string
  theme: string
  quality: string
  lyricsVisible: boolean
  effects: DbEffectSettings
  volume: number
  cameraIntensity: number
  animationIntensity: number
}

export async function listSavedTracks(uid: string) {
  try {
    return await db
      .select({
        id: savedTracks.id,
        title: savedTracks.title,
        youtubeUrl: savedTracks.youtubeUrl,
        videoId: savedTracks.videoId,
        lrcContent: savedTracks.lrcContent,
        createdAt: savedTracks.createdAt,
        updatedAt: savedTracks.updatedAt,
      })
      .from(savedTracks)
      .innerJoin(users, eq(savedTracks.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(savedTracks.updatedAt))
  } catch (error) {
    console.error('Database query failed listing saved tracks:', error)
    throw new Error('Failed to load saved tracks. Please try again later.', { cause: error })
  }
}

export async function createSavedTrack(uid: string, email: string, input: SavedTrackInput) {
  try {
    const user = await getOrCreateUser(uid, email)
    const [created] = await db
      .insert(savedTracks)
      .values({
        userId: user.id,
        title: input.title,
        youtubeUrl: input.youtubeUrl,
        videoId: input.videoId,
        lrcContent: input.lrcContent,
      })
      .returning({
        id: savedTracks.id,
        title: savedTracks.title,
        youtubeUrl: savedTracks.youtubeUrl,
        videoId: savedTracks.videoId,
        lrcContent: savedTracks.lrcContent,
        createdAt: savedTracks.createdAt,
        updatedAt: savedTracks.updatedAt,
      })

    return created
  } catch (error) {
    console.error('Database insert failed saving track:', error)
    throw new Error('Failed to save track. Please try again later.', { cause: error })
  }
}

export async function deleteSavedTrack(uid: string, trackId: number) {
  try {
    const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.uid, uid))
    if (!owner) return false

    const deleted = await db
      .delete(savedTracks)
      .where(and(eq(savedTracks.id, trackId), eq(savedTracks.userId, owner.id)))
      .returning({ id: savedTracks.id })

    return deleted.length > 0
  } catch (error) {
    console.error('Database delete failed removing track:', error)
    throw new Error('Failed to remove saved track. Please try again later.', { cause: error })
  }
}

export async function getUserPreferences(uid: string) {
  try {
    const [row] = await db
      .select({
        mode: userPreferences.mode,
        theme: userPreferences.theme,
        quality: userPreferences.quality,
        lyricsVisible: userPreferences.lyricsVisible,
        effects: userPreferences.effects,
        volume: userPreferences.volume,
        cameraIntensity: userPreferences.cameraIntensity,
        animationIntensity: userPreferences.animationIntensity,
        updatedAt: userPreferences.updatedAt,
      })
      .from(userPreferences)
      .innerJoin(users, eq(userPreferences.userId, users.id))
      .where(eq(users.uid, uid))

    return row ?? null
  } catch (error) {
    console.error('Database query failed reading preferences:', error)
    throw new Error('Failed to load preferences. Please try again later.', { cause: error })
  }
}

export async function upsertUserPreferences(uid: string, email: string, input: UserPreferencesInput) {
  try {
    const user = await getOrCreateUser(uid, email)
    const [saved] = await db
      .insert(userPreferences)
      .values({
        userId: user.id,
        mode: input.mode,
        theme: input.theme,
        quality: input.quality,
        lyricsVisible: input.lyricsVisible,
        effects: input.effects,
        volume: input.volume,
        cameraIntensity: input.cameraIntensity,
        animationIntensity: input.animationIntensity,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: {
          mode: input.mode,
          theme: input.theme,
          quality: input.quality,
          lyricsVisible: input.lyricsVisible,
          effects: input.effects,
          volume: input.volume,
          cameraIntensity: input.cameraIntensity,
          animationIntensity: input.animationIntensity,
          updatedAt: new Date(),
        },
      })
      .returning({
        mode: userPreferences.mode,
        theme: userPreferences.theme,
        quality: userPreferences.quality,
        lyricsVisible: userPreferences.lyricsVisible,
        effects: userPreferences.effects,
        volume: userPreferences.volume,
        cameraIntensity: userPreferences.cameraIntensity,
        animationIntensity: userPreferences.animationIntensity,
        updatedAt: userPreferences.updatedAt,
      })

    return saved
  } catch (error) {
    console.error('Database upsert failed saving preferences:', error)
    throw new Error('Failed to save preferences. Please try again later.', { cause: error })
  }
}
