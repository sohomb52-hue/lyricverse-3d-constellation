import test from 'node:test'
import assert from 'node:assert/strict'
import { LyricTimelineSynchronizer } from '../../../src/engines/lyrics/LyricTimelineSynchronizer'
import { parseLrc } from '../../../src/engines/lyrics/LyricParser'
import { normalizeUserError, errorRecoveryManager } from '../error-recovery'
import { parseYouTubeUrl } from '../youtube-url'
import {
  YouTubeLoadCancelledError,
  YouTubePlayerError,
  YouTubePlayerManager,
  mapYouTubeErrorCode,
  validateYouTubeVideoInput,
  type YTNamespace,
  type YTPlayerInstance,
} from './youtube-player-manager'

function createFakeDomEnv(options?: { containerWidth?: number; containerHeight?: number; visible?: boolean }) {
  const listeners = new Map<string, Set<() => void>>()
  const timers = new Map<number, ReturnType<typeof setTimeout>>()
  const intervals = new Map<number, ReturnType<typeof setInterval>>()
  let seq = 1

  const fakeWin = {
    location: { origin: 'https://vespera.example' },
    YT: undefined as YTNamespace | undefined,
    onYouTubeIframeAPIReady: undefined as (() => void) | undefined,
    setTimeout: (cb: () => void, ms: number) => {
      const id = seq++
      timers.set(id, setTimeout(cb, ms))
      return id
    },
    clearTimeout: (id: number) => {
      const t = timers.get(id)
      if (t) clearTimeout(t)
      timers.delete(id)
    },
    setInterval: (cb: () => void, ms: number) => {
      const id = seq++
      intervals.set(id, setInterval(cb, ms))
      return id
    },
    clearInterval: (id: number) => {
      const iv = intervals.get(id)
      if (iv) clearInterval(iv)
      intervals.delete(id)
    },
    getComputedStyle: () => ({
      display: options?.visible === false ? 'none' : 'block',
      visibility: options?.visible === false ? 'hidden' : 'visible',
      opacity: options?.visible === false ? '0' : '1',
    }),
  }

  const containerChildren: unknown[] = []
  const fakeContainer = {
    isConnected: true,
    replaceChildren() {
      containerChildren.length = 0
    },
    appendChild(child: unknown) {
      containerChildren.push(child)
      return child
    },
    getBoundingClientRect() {
      return {
        width: options?.containerWidth ?? 320,
        height: options?.containerHeight ?? 180,
      }
    },
  } as unknown as HTMLElement

  const fakeDoc = {
    createElement: () => ({ className: '' }) as unknown as HTMLElement,
    querySelector: () => null,
    head: { appendChild: () => undefined },
    addEventListener: (ev: string, fn: () => void) => {
      if (!listeners.has(ev)) listeners.set(ev, new Set())
      listeners.get(ev)!.add(fn)
    },
    removeEventListener: (ev: string, fn: () => void) => {
      listeners.get(ev)?.delete(fn)
    },
  } as unknown as Document

  return { fakeWin, fakeContainer, fakeDoc }
}

test('validates standard, shortened, embed, shorts, and live YouTube URLs cleanly', () => {
  assert.equal(parseYouTubeUrl('https://www.youtube.com/watch?v=4NRXx6U8ABQ').videoId, '4NRXx6U8ABQ')
  assert.equal(parseYouTubeUrl('https://youtu.be/4NRXx6U8ABQ?t=30').videoId, '4NRXx6U8ABQ')
  assert.equal(parseYouTubeUrl('https://www.youtube.com/embed/4NRXx6U8ABQ').videoId, '4NRXx6U8ABQ')
  assert.equal(parseYouTubeUrl('https://www.youtube.com/shorts/4NRXx6U8ABQ').videoId, '4NRXx6U8ABQ')
  assert.equal(parseYouTubeUrl('https://www.youtube.com/live/4NRXx6U8ABQ').videoId, '4NRXx6U8ABQ')
  assert.equal(validateYouTubeVideoInput('4NRXx6U8ABQ').valid, true)
  assert.equal(validateYouTubeVideoInput('').valid, false)
  assert.equal(validateYouTubeVideoInput('https://vimeo.com/123456').valid, false)
})

test('maps all YouTube error codes to clear user-facing categories', () => {
  assert.equal(mapYouTubeErrorCode(2).category, 'INVALID_VIDEO_ID')
  assert.equal(mapYouTubeErrorCode(5).category, 'HTML5_ERROR')
  assert.equal(mapYouTubeErrorCode(100).category, 'UNAVAILABLE')
  assert.equal(mapYouTubeErrorCode(101).category, 'EMBED_DISABLED')
  assert.equal(mapYouTubeErrorCode(150).category, 'EMBED_DISABLED')
})

test('prevents initialization in zero-sized/hidden containers and cleans up cleanly', async () => {
  const { fakeWin, fakeContainer, fakeDoc } = createFakeDomEnv({
    containerWidth: 0,
    containerHeight: 0,
    visible: false,
  })
  const manager = new YouTubePlayerManager({
    getWindow: () => fakeWin as unknown as Window & typeof globalThis,
    getDocument: () => fakeDoc,
    loadIframeApi: async () => ({
      Player: class {
        constructor() {
          throw new Error('Should not initialize YT.Player inside zero-sized container')
        }
      } as unknown as YTNamespace['Player'],
    }),
  })
  manager.registerHostContainer(fakeContainer)

  await assert.rejects(
    () => manager.createManagedPlayer('4NRXx6U8ABQ', undefined, { containerTimeoutMs: 120 }),
    (err: unknown) => err instanceof YouTubePlayerError && err.category === 'CONTAINER_UNAVAILABLE',
  )
})

test('eliminates overlapping YouTube player races and cancels stale async loads cleanly', async () => {
  const { fakeWin, fakeContainer, fakeDoc } = createFakeDomEnv()
  const createdPlayers: Array<{ videoId: string; destroyed: boolean; callbacks: { onReady?: () => void; onStateChange?: (e: { data: number }) => void } }> = []
  let apiResolve!: (yt: YTNamespace) => void
  const sharedApiPromise = new Promise<YTNamespace>((resolve) => {
    apiResolve = resolve
  })

  const manager = new YouTubePlayerManager({
    getWindow: () => fakeWin as unknown as Window & typeof globalThis,
    getDocument: () => fakeDoc,
    loadIframeApi: () => sharedApiPromise,
  })
  manager.registerHostContainer(fakeContainer)

  const FakeYT: YTNamespace = {
    PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
    Player: class {
      constructor(_el: HTMLElement, opts: { videoId: string; events?: { onReady?: () => void; onStateChange?: (e: { data: number }) => void } }) {
        const rec = { videoId: opts.videoId, destroyed: false, callbacks: opts.events ?? {} }
        createdPlayers.push(rec)
        queueMicrotask(() => rec.callbacks.onReady?.())
        return {
          playVideo: () => undefined,
          pauseVideo: () => undefined,
          seekTo: () => undefined,
          getCurrentTime: () => 0,
          getDuration: () => 180,
          getPlayerState: () => 1,
          setVolume: () => undefined,
          setPlaybackRate: () => undefined,
          destroy: () => {
            rec.destroyed = true
          },
        } satisfies YTPlayerInstance
      }
    } as unknown as YTNamespace['Player'],
  }

  const statesObserved: string[] = []
  const firstPromise = manager.createManagedPlayer('4NRXx6U8ABQ')
  const secondPromise = manager.createManagedPlayer('GCdwKhTtNNw', {
    onStateChange: (st) => statesObserved.push(st),
  })

  // Simulate delayed API arrival after both requests queued
  apiResolve(FakeYT)

  await assert.rejects(firstPromise, YouTubeLoadCancelledError)
  const secondHandle = await secondPromise

  assert.equal(secondHandle.videoId, 'GCdwKhTtNNw')
  assert.equal(createdPlayers.length, 1)
  assert.equal(createdPlayers[0].videoId, 'GCdwKhTtNNw')

  // Verify all 6 player states transition cleanly through callbacks
  const callbacks = createdPlayers[0].callbacks
  callbacks.onStateChange?.({ data: -1 })
  callbacks.onStateChange?.({ data: 5 })
  callbacks.onStateChange?.({ data: 3 })
  callbacks.onStateChange?.({ data: 1 })
  callbacks.onStateChange?.({ data: 2 })
  callbacks.onStateChange?.({ data: 0 })
  assert.deepEqual(statesObserved, ['unstarted', 'cued', 'buffering', 'playing', 'paused', 'ended'])

  manager.destroyActivePlayer()
  assert.equal(createdPlayers[0].destroyed, true)
  assert.equal(secondHandle.isDestroyed(), true)
})

test('injects YouTube IFrame API script once and preserves pre-existing global callback', async () => {
  const { fakeWin, fakeContainer, fakeDoc } = createFakeDomEnv()
  let injectedScripts = 0
  let existingReadyCalled = 0
  fakeWin.onYouTubeIframeAPIReady = () => {
    existingReadyCalled += 1
  }

  const docWithTracking = {
    ...fakeDoc,
    createElement: (tag: string) => ({ tagName: tag.toUpperCase(), dataset: {} as Record<string, string>, src: '', async: false, remove: () => undefined }),
    querySelector: () => (injectedScripts > 0 ? ({ dataset: {} } as unknown as HTMLScriptElement) : null),
    head: {
      appendChild: () => {
        injectedScripts += 1
      },
    },
  } as unknown as Document

  const manager = new YouTubePlayerManager({
    getWindow: () => fakeWin as unknown as Window & typeof globalThis,
    getDocument: () => docWithTracking,
  })
  manager.registerHostContainer(fakeContainer)

  const p1 = manager.loadYouTubeIframeApi(2000)
  const p2 = manager.loadYouTubeIframeApi(2000)
  assert.equal(injectedScripts, 1)

  fakeWin.YT = {
    Player: class {
      constructor() {
        return {}
      }
    } as unknown as YTNamespace['Player'],
  }
  fakeWin.onYouTubeIframeAPIReady?.()

  const [yt1, yt2] = await Promise.all([p1, p2])
  assert.equal(yt1, fakeWin.YT)
  assert.equal(yt2, fakeWin.YT)
  assert.equal(existingReadyCalled, 1)
})

test('synchronizer guards NaN source clock and resets cleanly on pause/seek', () => {
  const sync = new LyricTimelineSynchronizer()
  const song = parseLrc('[00:00.00]Hello world\n[00:04.00]Stars shine')
  let t = Number.NaN
  let playing = false

  sync.attach(
    {
      kind: 'youtube',
      title: 'Test',
      duration: () => 20,
      getTime: () => t,
      isPlaying: () => playing,
      play: async () => {
        playing = true
      },
      pause: () => {
        playing = false
      },
      seek: (s) => {
        t = s
      },
      destroy: () => undefined,
    },
    song,
  )

  assert.equal(sync.getTime(), 0)
  t = 4.2
  playing = true
  sync.syncNow(true)
  assert.equal(sync.getSnapshot().status, 'playing')
  assert.equal(sync.getSnapshot().activeLineIndex, 1)

  playing = false
  sync.syncNow(true)
  assert.equal(sync.getSnapshot().status, 'paused')
  sync.destroy()
})

test('ErrorRecoveryManager sanitizes internal errors and deduplicates bursts', () => {
  errorRecoveryManager.clear()
  const norm = normalizeUserError(new TypeError("Cannot read properties of undefined (reading 'player')"))
  assert.equal(norm.code, 'RUNTIME_ERROR')
  assert.ok(!norm.userMessage.includes('Cannot read properties'))

  const first = errorRecoveryManager.report(new Error('Network request timed out at https://secret.example/token?a=1'))
  const duplicate = errorRecoveryManager.report(new Error('Network request timed out at https://secret.example/token?a=1'))
  assert.ok(first !== null)
  assert.equal(duplicate, null)
  assert.ok(!first!.userMessage.includes('?a=1'))
})
