'use client'

const DEDUP_WINDOW_MS = 2500
const IS_DEV = process.env.NODE_ENV === 'development'

export interface NormalizedRecoveryError {
  code: string
  userMessage: string
  recoverable: boolean
  timestamp: number
}

type ErrorListener = (err: NormalizedRecoveryError) => void

function sanitizeRawMessage(raw: string): string {
  return raw
    .replace(/https?:\/\/[^\s)]+/gi, (url) => {
      try {
        const parsed = new URL(url)
        return `${parsed.origin}${parsed.pathname}`
      } catch {
        return '[link]'
      }
    })
    .replace(/\s+at\s+[^\n]+/g, '')
    .trim()
}

export function normalizeUserError(error: unknown, fallback = 'Something went wrong. Please try again.'): NormalizedRecoveryError {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : ''
  const lower = raw.toLowerCase()

  if (lower.includes('cancelled') || lower.includes('superseded')) {
    return {
      code: 'CANCELLED',
      userMessage: '',
      recoverable: true,
      timestamp: Date.now(),
    }
  }

  if (lower.includes('network') || lower.includes('failed to fetch') || lower.includes('timeout') || lower.includes('timed out')) {
    return {
      code: 'NETWORK_ERROR',
      userMessage: 'Connection timed out or network failed. Check your connection and retry.',
      recoverable: true,
      timestamp: Date.now(),
    }
  }

  if (lower.includes('autoplay')) {
    return {
      code: 'AUTOPLAY_BLOCKED',
      userMessage: 'Browser autoplay was blocked. Press Play on the player or controls to start.',
      recoverable: true,
      timestamp: Date.now(),
    }
  }

  if (lower.includes('webgl') || lower.includes('context lost')) {
    return {
      code: 'WEBGL_CONTEXT_LOST',
      userMessage: 'Graphics context was interrupted by the browser. Restoring automatically...',
      recoverable: true,
      timestamp: Date.now(),
    }
  }

  // Filter out opaque JS engine internals so users never see raw ReferenceError/TypeError text
  const looksLikeInternalBug =
    error instanceof TypeError ||
    error instanceof ReferenceError ||
    error instanceof SyntaxError ||
    /cannot read propert|undefined is not|null is not|is not a function/i.test(raw)

  const cleaned = sanitizeRawMessage(raw)
  const userMessage =
    !cleaned || looksLikeInternalBug
      ? fallback
      : cleaned.length > 220
        ? `${cleaned.slice(0, 217)}...`
        : cleaned

  return {
    code: 'RUNTIME_ERROR',
    userMessage,
    recoverable: true,
    timestamp: Date.now(),
  }
}

class ErrorRecoveryManager {
  private listeners = new Set<ErrorListener>()
  private recentByKey = new Map<string, number>()
  private lastError: NormalizedRecoveryError | null = null
  private globalInstalled = false

  subscribe(listener: ErrorListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getLastError(): NormalizedRecoveryError | null {
    return this.lastError
  }

  clear() {
    this.lastError = null
  }

  report(error: unknown, context?: { source?: string; fallback?: string }): NormalizedRecoveryError | null {
    const normalized = normalizeUserError(error, context?.fallback)
    if (!normalized.userMessage) return null

    const now = Date.now()
    const key = `${normalized.code}:${normalized.userMessage}`
    const prevAt = this.recentByKey.get(key)
    if (prevAt !== undefined && now - prevAt < DEDUP_WINDOW_MS) {
      return null
    }
    this.recentByKey.set(key, now)

    // Evict stale dedup entries periodically
    if (this.recentByKey.size > 40) {
      for (const [k, t] of this.recentByKey) {
        if (now - t > DEDUP_WINDOW_MS * 2) this.recentByKey.delete(k)
      }
    }

    if (IS_DEV) {
      console.warn(`[VESPERA][${context?.source ?? 'app'}]`, error)
    }

    this.lastError = normalized
    for (const listener of this.listeners) {
      listener(normalized)
    }
    return normalized
  }

  installGlobalHandlers(): () => void {
    if (typeof window === 'undefined' || this.globalInstalled) {
      return () => undefined
    }
    this.globalInstalled = true

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason
      // Avoid noisy console crashes on known handled cancellation / ResizeObserver warnings
      const msg = reason instanceof Error ? reason.message : String(reason ?? '')
      if (/cancelled|superseded|ResizeObserver loop/i.test(msg)) {
        event.preventDefault()
        return
      }
      this.report(reason, {
        source: 'unhandledrejection',
        fallback: 'A background task was interrupted. Your lyrics are still preserved.',
      })
      event.preventDefault()
    }

    const onWindowError = (event: ErrorEvent) => {
      const msg = event.message || ''
      if (/ResizeObserver loop/i.test(msg)) return
      this.report(event.error ?? msg, {
        source: 'window.error',
        fallback: 'An unexpected display issue occurred. You can retry safely.',
      })
    }

    window.addEventListener('unhandledrejection', onUnhandledRejection)
    window.addEventListener('error', onWindowError)

    return () => {
      window.removeEventListener('unhandledrejection', onUnhandledRejection)
      window.removeEventListener('error', onWindowError)
      this.globalInstalled = false
    }
  }
}

export const errorRecoveryManager = new ErrorRecoveryManager()
