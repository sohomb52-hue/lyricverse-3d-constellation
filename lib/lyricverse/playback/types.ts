export interface PlaybackSource {
  readonly kind: 'demo' | 'audio' | 'youtube'
  readonly title: string
  duration(): number | null
  getTime(): number
  isPlaying(): boolean
  play(): Promise<void>
  pause(): void
  seek(seconds: number): void
  setVolume?(volume: number): void
  setPlaybackRate?(rate: number): void
  onEnded?: (handler: () => void) => void
  destroy(): void
}
