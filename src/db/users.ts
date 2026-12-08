import { db, isDbConfigured } from './index.ts'
import { users } from './schema.ts'

interface MemoryUser {
  id: number
  uid: string
  email: string
  createdAt: Date
}

declare global {
  var _mockUsersByUid: Map<string, MemoryUser> | undefined
  var _mockUserSeq: number | undefined
}

function getMockUsersMap() {
  if (!global._mockUsersByUid) {
    global._mockUsersByUid = new Map()
  }
  return global._mockUsersByUid
}

export async function getOrCreateUser(uid: string, email: string) {
  if (!isDbConfigured) {
    const store = getMockUsersMap()
    const existing = store.get(uid)
    if (existing) {
      existing.email = email
      return existing
    }
    const nextId = (global._mockUserSeq ?? 0) + 1
    global._mockUserSeq = nextId
    const created: MemoryUser = {
      id: nextId,
      uid,
      email,
      createdAt: new Date(),
    }
    store.set(uid, created)
    return created
  }

  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
        },
      })
      .returning()

    return result[0]
  } catch (error) {
    console.error('Database user upsert failed:', error)
    throw new Error('Unable to synchronize user account. Please try again later.', { cause: error })
  }
}

