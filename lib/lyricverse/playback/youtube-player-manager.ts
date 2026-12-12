import { parseYouTubeUrl } from '../youtube-url'

export interface YTPlayerInstance {
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  setVolume(volume: number): void
  setPlaybackRate(suggestedRate: number): void
  destroy(): void
}

export interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string
      width?: string | number
      height?: string | number
      playerVars?: Record<string, number | string>
      events?: {
        onReady?: () => void
        onStateChange?: (event: { data: number }) => void
        onError?: (event: { data: number }) => void
      }
    },
  ) => YTPlayerInstance
  PlayerState?: {
    UNSTARTED: number
    ENDED: number
    PLAYING: number
    PAUSED: number
    BUFFERING: number
    CUED: number
  }
}

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

export type YouTubeLifecycleState =
  | 'unstarted'
  | 'ended'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'cued'

export type YouTubeErrorCategory =
  | 'INVALID_URL'
  | 'INVALID_VIDEO_ID'
  | 'UNAVAILABLE'
  | 'EMBED_DISABLED'
  | 'HTML5_ERROR'
  | 'CONTAINER_UNAVAILABLE'
  | 'API_LOAD_FAILED'
  | 'PLAYER_TIMEOUT'
  | 'AUTOPLAY_BLOCKED'
  | 'CANCELLED'
  | 'UNKNOWN'

export class YouTubePlayerError extends Error {
  readonly category: YouTubeErrorCategory
  readonly code?: number

  constructor(category: YouTubeErrorCategory, message: string, code?: number) {
    super(message)
    this.name = 'YouTubePlayerError'
    this.category = category
    this.code = code
  }
}

export class YouTubeLoadCancelledError extends YouTubePlayerError {
  constructor(message = 'YouTube player load was superseded by a newer request.') {
    super('CANCELLED', message)
    this.name = 'YouTubeLoadCancelledError'
  }
}

export function mapYouTubeErrorCode(code: number): {
  category: YouTubeErrorCategory
  message: string
} {
  switch (code) {
    case 2:
      return {
        category: 'INVALID_VIDEO_ID',
        message: 'Invalid YouTube video ID. Check the link and try again.',
      }
    case 5:
      return {
        category: 'HTML5_ERROR',
        message: 'YouTube HTML5 playback could not start in this browser. Try reloading or using another browser.',
      }
    case 100:
      return {
        category: 'UNAVAILABLE',
        message: 'This YouTube video is unavailable, removed, or marked private.',
      }
    case 101:
    case 150:
      return {
        category: 'EMBED_DISABLED',
        message: 'Embedded playback is disabled by the video owner or restricted by copyright/region rules.',
      }
    default:
      return {
        category: 'UNKNOWN',
        message: `YouTube player reported error code ${code}.`,
      }
  }
}

export function validateYouTubeVideoInput(input: string): {
  valid: boolean
  videoId: string | null
  error: string | null
} {
  const trimmed = input.trim()
  if (!trimmed) {
    return { valid: false, videoId: null, error: 'YouTube video URL or ID cannot be empty.' }
  }
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
    return { valid: true, videoId: trimmed, error: null }
  }
  const parsed = parseYouTubeUrl(trimmed)
  return {
    valid: parsed.valid,
    videoId: parsed.videoId,
    error: parsed.error,
  }
}

export interface ManagedYouTubeCallbacks {
  onStateChange?: (state: YouTubeLifecycleState, numericState: number) => void
  onError?: (err: YouTubePlayerError) => void
  onReady?: (player: YTPlayerInstance) => void
}

export interface ManagedYouTubeHandle {
  epoch: number
  videoId: string
  player: YTPlayerInstance
  mountEl: HTMLElement
  getLifecycleState: () => YouTubeLifecycleState
  isDestroyed: () => boolean
  destroy: () => void
}

export interface YouTubeManagerEnvironment {
  getWindow: () => (Window & typeof globalThis) | undefined
  getDocument: () => Document | undefined
  loadIframeApi: (timeoutMs: number) => Promise<YTNamespace>
  measureContainer: (el: HTMLElement) => { width: number; height: number; visible: boolean }
}

const YOUTUBE_API_SCRIPT_SRC = 'https://www.youtube.com/iframe_api'
const DEFAULT_API_TIMEOUT_MS = 12000
const DEFAULT_CONTAINER_TIMEOUT_MS = 4500
const DEFAULT_READY_TIMEOUT_MS = 15000

export class YouTubePlayerManager {
  private apiPromise: Promise<YTNamespace> | null = null
  private apiWaiters = new Set<{
    resolve: (yt: YTNamespace) => void
    reject: (err: Error) => void
  }>()
  private dispatcherInstalled = false
  private previousGlobalReady: (() => void) | undefined
  private hostContainer: HTMLElement | null = null
  private hostListeners = new Set<() => void>()
  private activeEpoch = 0
  private activeHandle: ManagedYouTubeHandle | null = null
  private readonly env: YouTubeManagerEnvironment

  constructor(customEnv?: Partial<YouTubeManagerEnvironment>) {
    this.env = {
      getWindow: customEnv?.getWindow ?? (() => (typeof window !== 'undefined' ? window : undefined)),
      getDocument: customEnv?.getDocument ?? (() => (typeof document !== 'undefined' ? document : undefined)),
      loadIframeApi: customEnv?.loadIframeApi ?? ((timeoutMs) => this.defaultLoadIframeApi(timeoutMs)),
      measureContainer: customEnv?.measureContainer ?? ((el) => this.defaultMeasureContainer(el)),
    }
  }

  registerHostContainer(el: HTMLElement | null) {
    this.hostContainer = el
    for (const listener of this.hostListeners) {
      listener()
    }
  }

  getHostContainer(): HTMLElement | null {
    return this.hostContainer
  }

  getCurrentEpoch(): number {
    return this.activeEpoch
  }

  /**
   * Cancels any in-flight initialization and cleanly destroys the active YT.Player instance.
   */
  destroyActivePlayer() {
    this.activeEpoch += 1
    if (this.activeHandle) {
      this.activeHandle.destroy()
      this.activeHandle = null
    }
    for (const listener of this.hostListeners) {
      listener()
    }
  }

  private defaultMeasureContainer(el: HTMLElement): { width: number; height: number; visible: boolean } {
    const win = this.env.getWindow()
    const rect = el.getBoundingClientRect()
    let visible = el.isConnected
    if (visible && win && typeof win.getComputedStyle === 'function') {
      const style = win.getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        visible = false
      }
    }
    return {
      width: rect.width,
      height: rect.height,
      visible,
    }
  }

  private isContainerReady(el: HTMLElement | null): el is HTMLElement {
    if (!el || !el.isConnected) return false
    const metrics = this.env.measureContainer(el)
    return metrics.visible && metrics.width >= 32 && metrics.height >= 24
  }

  waitForHostContainer(epoch: number, timeoutMs = DEFAULT_CONTAINER_TIMEOUT_MS): Promise<HTMLElement> {
    if (epoch !== this.activeEpoch) {
      return Promise.reject(new YouTubeLoadCancelledError())
    }
    if (this.isContainerReady(this.hostContainer)) {
      return Promise.resolve(this.hostContainer)
    }

    const win = this.env.getWindow()
    if (!win) {
      return Promise.reject(
        new YouTubePlayerError('CONTAINER_UNAVAILABLE', 'YouTube player can only initialize in a browser.'),
      )
    }

    return new Promise((resolve, reject) => {
      let settled = false
      let pollId: number | null = null
      let resizeObserver: ResizeObserver | null = null
      let observedEl: HTMLElement | null = null

      const cleanup = () => {
        win.clearTimeout(timer)
        if (pollId !== null) win.clearInterval(pollId)
        this.hostListeners.delete(check)
        resizeObserver?.disconnect()
      }

      const check = () => {
        if (settled) return
        if (epoch !== this.activeEpoch) {
          settled = true
          cleanup()
          reject(new YouTubeLoadCancelledError())
          return
        }
        const current = this.hostContainer
        if (current && current !== observedEl && typeof ResizeObserver !== 'undefined') {
          resizeObserver?.disconnect()
          resizeObserver = new ResizeObserver(check)
          resizeObserver.observe(current)
          observedEl = current
        }
        if (this.isContainerReady(current)) {
          settled = true
          cleanup()
          resolve(current)
        }
      }

      const timer = win.setTimeout(() => {
        if (settled) return
        settled = true
        cleanup()
        reject(
          new YouTubePlayerError(
            'CONTAINER_UNAVAILABLE',
            'YouTube player container is unavailable or hidden.',
          ),
        )
      }, timeoutMs)

      this.hostListeners.add(check)
      pollId = win.setInterval(check, 60)
      check()
    })
  }

  loadYouTubeIframeApi(timeoutMs = DEFAULT_API_TIMEOUT_MS): Promise<YTNamespace> {
    return this.env.loadIframeApi(timeoutMs)
  }

  private installReadyDispatcher(win: Window & typeof globalThis) {
    if (this.dispatcherInstalled) return
    this.dispatcherInstalled = true
    this.previousGlobalReady = win.onYouTubeIframeAPIReady

    win.onYouTubeIframeAPIReady = () => {
      try {
        this.previousGlobalReady?.()
      } catch {
        // Ignore third-party callback failures
      }
      const yt = win.YT
      if (yt?.Player) {
        const waiters = Array.from(this.apiWaiters)
        this.apiWaiters.clear()
        for (const w of waiters) {
          w.resolve(yt)
        }
      }
    }
  }

  private defaultLoadIframeApi(timeoutMs = DEFAULT_API_TIMEOUT_MS): Promise<YTNamespace> {
    const win = this.env.getWindow()
    const doc = this.env.getDocument()
    if (!win || !doc) {
      return Promise.reject(
        new YouTubePlayerError('API_LOAD_FAILED', 'YouTube IFrame API can only run in a browser.'),
      )
    }

    if (win.YT?.Player) {
      return Promise.resolve(win.YT)
    }
    if (this.apiPromise) return this.apiPromise

    this.installReadyDispatcher(win)

    this.apiPromise = new Promise<YTNamespace>((resolve, reject) => {
      let settled = false
      let pollTimer: number | null = null
      let timeoutTimer: number | null = null

      const finishResolve = (yt: YTNamespace) => {
        if (settled) return
        settled = true
        if (pollTimer !== null) win.clearInterval(pollTimer)
        if (timeoutTimer !== null) win.clearTimeout(timeoutTimer)
        this.apiWaiters.delete(waiter)
        resolve(yt)
      }

      const finishReject = (err: Error) => {
        if (settled) return
        settled = true
        if (pollTimer !== null) win.clearInterval(pollTimer)
        if (timeoutTimer !== null) win.clearTimeout(timeoutTimer)
        this.apiWaiters.delete(waiter)
        this.apiPromise = null
        reject(err)
      }

      const waiter = { resolve: finishResolve, reject: finishReject }
      this.apiWaiters.add(waiter)

      // Delayed / cached API fallback polling in case script loaded before dispatcher hooked in
      pollTimer = win.setInterval(() => {
        if (win.YT?.Player) {
          finishResolve(win.YT)
        }
      }, 100)

      let script = doc.querySelector<HTMLScriptElement>(
        `script[src="${YOUTUBE_API_SCRIPT_SRC}"], script[data-vespera-yt-api="1"]`,
      )
      if (script && script.dataset.vesperaYtFailed === '1') {
        script.remove()
        script = null
      }

      if (!script) {
        script = doc.createElement('script')
        script.src = YOUTUBE_API_SCRIPT_SRC
        script.async = true
        script.dataset.vesperaYtApi = '1'
        script.onerror = () => {
          if (script) script.dataset.vesperaYtFailed = '1'
          finishReject(
            new YouTubePlayerError(
              'API_LOAD_FAILED',
              'Failed to load the official YouTube IFrame Player API. Check network or content blockers.',
            ),
          )
        }
        doc.head.appendChild(script)
      }

      timeoutTimer = win.setTimeout(() => {
        if (win.YT?.Player) {
          finishResolve(win.YT)
        } else {
          finishReject(
            new YouTubePlayerError(
              'API_LOAD_FAILED',
              'Timed out waiting for the official YouTube IFrame Player API.',
            ),
          )
        }
      }, timeoutMs)
    })

    return this.apiPromise
  }

  /**
   * Executes the deterministic, race-free 9-step YouTube player initialization sequence:
   * 1. Validate video ID/URL
   * 2. Cancel & destroy any previous active load/player
   * 3. Wait for mounted, visible, non-zero container + official YT.Player API
   * 4. Re-check epoch so stale async callers self-abort
   * 5. Instantiate YT.Player inside a dedicated child node owned exclusively by YouTube
   * 6. Track all 6 YouTube PlayerStates & map player error codes cleanly
   */
  async createManagedPlayer(
    videoIdOrUrl: string,
    callbacks?: ManagedYouTubeCallbacks,
    options?: { readyTimeoutMs?: number; apiTimeoutMs?: number; containerTimeoutMs?: number },
  ): Promise<ManagedYouTubeHandle> {
    const validation = validateYouTubeVideoInput(videoIdOrUrl)
    if (!validation.valid || !validation.videoId) {
      throw new YouTubePlayerError(
        'INVALID_URL',
        validation.error ?? 'Enter a valid YouTube video URL.',
      )
    }
    const videoId = validation.videoId

    // Destroy previous player immediately and claim a fresh epoch
    this.destroyActivePlayer()
    const epoch = this.activeEpoch

    const [YT, container] = await Promise.all([
      this.loadYouTubeIframeApi(options?.apiTimeoutMs ?? DEFAULT_API_TIMEOUT_MS),
      this.waitForHostContainer(epoch, options?.containerTimeoutMs ?? DEFAULT_CONTAINER_TIMEOUT_MS),
    ])

    // Race check: another video or exit occurred while API/container was loading
    if (epoch !== this.activeEpoch) {
      throw new YouTubeLoadCancelledError()
    }
    if (!this.isContainerReady(container)) {
      throw new YouTubePlayerError(
        'CONTAINER_UNAVAILABLE',
        'YouTube player container closed before initialization completed.',
      )
    }

    const doc = this.env.getDocument()
    const win = this.env.getWindow()
    if (!doc || !win) {
      throw new YouTubePlayerError('API_LOAD_FAILED', 'Browser environment unavailable.')
    }

    container.replaceChildren()
    const mountEl = doc.createElement('div')
    mountEl.className = 'w-full h-full'
    container.appendChild(mountEl)

    let player: YTPlayerInstance | null = null
    let lifecycleState: YouTubeLifecycleState = 'unstarted'
    let ready = false
    let destroyed = false

    const mapNumericState = (num: number): YouTubeLifecycleState => {
      const states = YT.PlayerState
      if (num === (states?.PLAYING ?? 1)) return 'playing'
      if (num === (states?.PAUSED ?? 2)) return 'paused'
      if (num === (states?.ENDED ?? 0)) return 'ended'
      if (num === (states?.BUFFERING ?? 3)) return 'buffering'
      if (num === (states?.CUED ?? 5)) return 'cued'
      return 'unstarted'
    }

    const destroyHandle = () => {
      if (destroyed) return
      destroyed = true
      try {
        player?.destroy()
      } catch {
        // Ignore iframe disposal errors if DOM node already detached
      }
      player = null
      if (container.isConnected) {
        container.replaceChildren()
      }
      if (this.activeHandle?.epoch === epoch) {
        this.activeHandle = null
      }
    }

    await new Promise<void>((resolve, reject) => {
      const readyTimeoutMs = options?.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS
      const readyTimer = win.setTimeout(() => {
        if (!ready && !destroyed) {
          destroyHandle()
          reject(
            new YouTubePlayerError(
              'PLAYER_TIMEOUT',
              'YouTube player took too long to initialize. Click Retry to load again.',
            ),
          )
        }
      }, readyTimeoutMs)

      try {
        player = new YT.Player(mountEl, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: 1,
            enablejsapi: 1,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: win.location.origin,
          },
          events: {
            onReady: () => {
              win.clearTimeout(readyTimer)
              if (destroyed || epoch !== this.activeEpoch) {
                destroyHandle()
                reject(new YouTubeLoadCancelledError())
                return
              }
              ready = true
              if (player) callbacks?.onReady?.(player)
              resolve()
            },
            onStateChange: (event) => {
              if (destroyed || epoch !== this.activeEpoch) return
              lifecycleState = mapNumericState(event.data)
              callbacks?.onStateChange?.(lifecycleState, event.data)
            },
            onError: (event) => {
              win.clearTimeout(readyTimer)
              if (destroyed || epoch !== this.activeEpoch) return
              const mapped = mapYouTubeErrorCode(event.data)
              const err = new YouTubePlayerError(mapped.category, mapped.message, event.data)
              callbacks?.onError?.(err)
              if (!ready) {
                destroyHandle()
                reject(err)
              }
            },
          },
        })
      } catch (err) {
        win.clearTimeout(readyTimer)
        destroyHandle()
        reject(
          new YouTubePlayerError(
            'API_LOAD_FAILED',
            err instanceof Error ? err.message : 'Unable to create YouTube player.',
          ),
        )
      }
    })

    if (epoch !== this.activeEpoch || destroyed || !player) {
      destroyHandle()
      throw new YouTubeLoadCancelledError()
    }

    const handle: ManagedYouTubeHandle = {
      epoch,
      videoId,
      player,
      mountEl,
      getLifecycleState: () => lifecycleState,
      isDestroyed: () => destroyed || epoch !== this.activeEpoch,
      destroy: destroyHandle,
    }
    this.activeHandle = handle
    return handle
  }
}

export const youtubePlayerManager = new YouTubePlayerManager()
