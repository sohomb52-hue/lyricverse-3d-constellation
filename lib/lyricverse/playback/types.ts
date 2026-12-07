export interface PlaybackSource {
  readonly kind: 'demo' | 'youtube'
  readonly title: string
  /** Total length in seconds, or null when the provider does not report it. */
  duration(): number | null
  getTime(): number
  isPlaying(): boolean
  play(): Promise<void>
  pause(): void
  seek(seconds: number): void
  /** Volume from 0 to 1. Providers without volume control omit this. */
  setVolume?(volume: number): void
  destroy(): void
}
