import { and, desc, eq } from 'drizzle-orm'
import { db, isDbConfigured } from './index.ts'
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

interface MemoryTrack {
  id: number
  uid: string
  title: string
  youtubeUrl: string
  videoId: string
  lrcContent: string
  createdAt: Date
  updatedAt: Date
}

interface MemoryPreferences extends UserPreferencesInput {
  updatedAt: Date
}

declare global {
  var _mockTracks: MemoryTrack[] | undefined
  var _mockTrackSeq: number | undefined
  var _mockPreferencesByUid: Map<string, MemoryPreferences> | undefined
}

function getMockTracks() {
  if (!global._mockTracks) {
    global._mockTracks = []
  }
  return global._mockTracks
}

function getMockPreferences() {
  if (!global._mockPreferencesByUid) {
    global._mockPreferencesByUid = new Map()
  }
  return global._mockPreferencesByUid
}

export async function listSavedTracks(uid: string) {
  if (!isDbConfigured) {
    return getMockTracks()
      .filter((t) => t.uid === uid)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .map(({ uid: _uid, ...rest }) => rest)
  }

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
  if (!isDbConfigured) {
    await getOrCreateUser(uid, email)
    const nextId = (global._mockTrackSeq ?? 0) + 1
    global._mockTrackSeq = nextId
    const now = new Date()
    const created: MemoryTrack = {
      id: nextId,
      uid,
      title: input.title,
      youtubeUrl: input.youtubeUrl,
      videoId: input.videoId,
      lrcContent: input.lrcContent,
      createdAt: now,
      updatedAt: now,
    }
    getMockTracks().push(created)
    const { uid: _uid, ...rest } = created
    return rest
  }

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
  if (!isDbConfigured) {
    const list = getMockTracks()
    const index = list.findIndex((t) => t.id === trackId && t.uid === uid)
    if (index === -1) return false
    list.splice(index, 1)
    return true
  }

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
  if (!isDbConfigured) {
    return getMockPreferences().get(uid) ?? null
  }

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
  if (!isDbConfigured) {
    await getOrCreateUser(uid, email)
    const saved: MemoryPreferences = {
      ...input,
      updatedAt: new Date(),
    }
    getMockPreferences().set(uid, saved)
    return saved
  }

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

