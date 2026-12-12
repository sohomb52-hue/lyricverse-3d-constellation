export const TUTORIAL_STORAGE_KEY = 'vespera:tutorial-completed-v1'
export const TUTORIAL_VERSION = 1

export interface TutorialCompletionRecord {
  completed: boolean
  skipped: boolean
  completedAt: string
  version: number
}

export function readTutorialCompletion(): TutorialCompletionRecord | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(TUTORIAL_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<TutorialCompletionRecord>
    if (typeof parsed.completed !== 'boolean') return null
    return {
      completed: parsed.completed,
      skipped: Boolean(parsed.skipped),
      completedAt: typeof parsed.completedAt === 'string' ? parsed.completedAt : new Date().toISOString(),
      version: typeof parsed.version === 'number' ? parsed.version : TUTORIAL_VERSION,
    }
  } catch {
    return null
  }
}

export function isTutorialCompleted(): boolean {
  const record = readTutorialCompletion()
  return Boolean(record && (record.completed || record.skipped))
}

export function saveTutorialCompletion(options?: { skipped?: boolean }): void {
  if (typeof window === 'undefined') return
  const record: TutorialCompletionRecord = {
    completed: true,
    skipped: Boolean(options?.skipped),
    completedAt: new Date().toISOString(),
    version: TUTORIAL_VERSION,
  }
  try {
    window.localStorage.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify(record))
  } catch {
    // Ignore private-mode storage quota failures safely.
  }
}
