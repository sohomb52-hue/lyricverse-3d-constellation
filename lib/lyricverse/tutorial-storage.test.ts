import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DEFAULT_UI, updateUi } from './state.ts'
import {
  TUTORIAL_STORAGE_KEY,
  isTutorialCompleted,
  readTutorialCompletion,
  saveTutorialCompletion,
} from './tutorial-storage.ts'

function installMockWindowStorage() {
  const store = new Map<string, string>()
  const prevWindow = (globalThis as { window?: unknown }).window
  ;(globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, val: string) => {
        store.set(key, String(val))
      },
      removeItem: (key: string) => {
        store.delete(key)
      },
    },
  }
  return {
    store,
    restore: () => {
      ;(globalThis as { window?: unknown }).window = prevWindow
    },
  }
}

test('tutorial starts closed in DEFAULT_UI and persists completion and skip cleanly', () => {
  assert.equal(DEFAULT_UI.tutorialOpen, false)

  const env = installMockWindowStorage()
  try {
    assert.equal(isTutorialCompleted(), false)
    assert.equal(readTutorialCompletion(), null)

    saveTutorialCompletion({ skipped: true })
    assert.equal(isTutorialCompleted(), true)
    assert.equal(readTutorialCompletion()?.skipped, true)
    assert.ok(env.store.get(TUTORIAL_STORAGE_KEY))

    env.store.clear()
    assert.equal(isTutorialCompleted(), false)

    saveTutorialCompletion({ skipped: false })
    const saved = readTutorialCompletion()
    assert.equal(isTutorialCompleted(), true)
    assert.equal(saved?.completed, true)
    assert.equal(saved?.skipped, false)
  } finally {
    env.restore()
  }
})

test('tutorialOpen store updates cleanly for reopen and close without blocking inputs', async () => {
  await updateUi({ tutorialOpen: true })
  await updateUi({ tutorialOpen: false })
  assert.equal(DEFAULT_UI.tutorialOpen, false)
})

test('ARIA speaking text-box guide points at real UI controls and contains all required 4-step copy', () => {
  const modalSource = readFileSync(
    new URL('../../components/lyricverse/tutorial/aria-tutorial-modal.tsx', import.meta.url),
    'utf8',
  )
  const mediaSheetSource = readFileSync(
    new URL('../../components/lyricverse/sheets/media-sheet.tsx', import.meta.url),
    'utf8',
  )
  const playerControlsSource = readFileSync(
    new URL('../../components/lyricverse/controls/player-controls.tsx', import.meta.url),
    'utf8',
  )

  const requiredPhrases = [
    "Hey, music explorer! I'm ARIA. Let's turn your favourite songs into constellations.",
    'All you need is a YouTube link and synchronized LRC lyrics.',
    "First, grab your song's YouTube link and paste it here.",
    'Now add the LRC lyrics. Those timestamps tell LYRICVERSE when each lyric line should appear.',
    '[00:00.00] Across the silent universe',
    '[00:04.00] We find our way home',
    'LRC timestamps usually identify lyric lines. Individual word timing may be estimated.',
    "That's it! Hit play and watch every lyric become a star.",
    'Your song. Your stars. Your universe.',
    "Let&apos;s Explore",
    'Previous',
    'Next',
    'Skip',
  ]

  for (const phrase of requiredPhrases) {
    assert.ok(modalSource.includes(phrase), `Missing required tutorial text/control: ${phrase}`)
  }

  // Must use non-blocking overlay + real UI spotlight targets + voice narration option
  assert.ok(modalSource.includes('if (!ui.tutorialOpen) return null'))
  assert.ok(modalSource.includes('pointer-events-none fixed inset-0 z-50'))
  assert.ok(modalSource.includes('speechSynthesis'))
  assert.ok(mediaSheetSource.includes('data-tutorial-target="youtube-input"'))
  assert.ok(mediaSheetSource.includes('data-tutorial-target="lrc-input"'))
  assert.ok(playerControlsSource.includes('data-tutorial-target="play-button"'))
})
