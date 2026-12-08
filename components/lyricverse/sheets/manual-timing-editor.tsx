'use client'

import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, Sparkles, Timer, Wand2 } from 'lucide-react'
import { seekTo, setPlaybackRate, togglePlayback } from '@/lib/lyricverse/session'
import { usePlaybackState } from '@/lib/lyricverse/state'
import {
  generateVocalEnergyDraftWords,
  preprocessAudioTo16kMono,
} from '@/src/engines/lyrics/InternalLyricAlignmentEngine'
import type { WordTimingEntry } from '@/src/engines/lyrics/types'
import { cn } from '@/lib/utils'

interface ManualTimingEditorProps {
  audioFile: File | null
  lyricsText: string
  words: WordTimingEntry[]
  onChangeWords: (next: WordTimingEntry[]) => void
  onEnsureAudioAttached: (autoPlay?: boolean) => Promise<boolean>
  onPreviewSync: () => Promise<void>
}

const BUTTON_SECONDARY =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-star-glow/30 px-3 py-2 text-xs font-medium text-stellar-white transition hover:border-star-glow hover:bg-star-glow/10 focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-40'
const BUTTON_PRIMARY =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-full bg-stellar-white px-5 py-2.5 text-sm font-medium text-void-black transition hover:bg-star-glow focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-45'

export function ManualTimingEditor({
  audioFile,
  lyricsText,
  words,
  onChangeWords,
  onEnsureAudioAttached,
  onPreviewSync,
}: ManualTimingEditorProps) {
  const playback = usePlaybackState()
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [draftPending, setDraftPending] = useState(false)
  const [draftNote, setDraftNote] = useState<string | null>(null)
  const [tapHintActive, setTapHintActive] = useState(false)

  useEffect(() => {
    if (selectedIndex >= words.length && words.length > 0) {
      setSelectedIndex(words.length - 1)
    }
  }, [words.length, selectedIndex])

  const selectedWord = words[selectedIndex] ?? null
  const timedCount = words.filter((w) => w.endTime > w.startTime && w.confidence >= 0.5).length
  const anyTimedCount = words.filter((w) => w.endTime > w.startTime).length
  const isPlaying = playback.status === 'playing' && playback.kind === 'audio'

  async function handlePlayPause() {
    const attached = await onEnsureAudioAttached(false)
    if (!attached) return
    await togglePlayback()
  }

  function round3(value: number) {
    return Math.round(Math.max(0, value) * 1000) / 1000
  }

  function assignStartTime() {
    if (!selectedWord) return
    const now = round3(playback.time)
    const updated = words.map((w, idx) => {
      if (idx !== selectedIndex) return w
      const nextEnd = w.endTime > now ? w.endTime : round3(now + 0.45)
      return { ...w, startTime: now, endTime: nextEnd, confidence: 1 }
    })
    onChangeWords(updated)
  }

  function assignEndTime() {
    if (!selectedWord) return
    const now = round3(playback.time)
    const updated = words.map((w, idx) => {
      if (idx !== selectedIndex) return w
      const nextStart = w.startTime > 0 && w.startTime < now ? w.startTime : Math.max(0, round3(now - 0.35))
      return {
        ...w,
        startTime: nextStart,
        endTime: Math.max(now, round3(nextStart + 0.08)),
        confidence: 1,
      }
    })
    onChangeWords(updated)
  }

  function tapCurrentAndAdvance() {
    if (!selectedWord) return
    const now = round3(playback.time)
    const updated = words.map((w, idx) => {
      if (idx === selectedIndex - 1 && w.endTime > now && w.startTime < now) {
        return { ...w, endTime: now, confidence: 1 }
      }
      if (idx === selectedIndex) {
        const nextWordStart = words[idx + 1]?.startTime ?? 0
        const defaultEnd =
          nextWordStart > now + 0.08 ? Math.min(nextWordStart, round3(now + 0.55)) : round3(now + 0.45)
        return {
          ...w,
          startTime: now,
          endTime: Math.max(defaultEnd, round3(now + 0.1)),
          confidence: 1,
        }
      }
      return w
    })
    onChangeWords(updated)
    setTapHintActive(true)
    window.setTimeout(() => setTapHintActive(false), 140)
    if (selectedIndex < words.length - 1) {
      setSelectedIndex(selectedIndex + 1)
    }
  }

  function updateField(index: number, field: 'startTime' | 'endTime', raw: string) {
    const parsed = Number(raw)
    if (!Number.isFinite(parsed) || parsed < 0) return
    const updated = words.map((w, idx) => {
      if (idx !== index) return w
      const next = { ...w, [field]: round3(parsed), confidence: 1 }
      if (next.endTime <= next.startTime) {
        next.endTime = round3(next.startTime + 0.12)
      }
      return next
    })
    onChangeWords(updated)
  }

  async function handleGenerateDraft() {
    if (!audioFile) {
      setDraftNote('Upload an audio file above first.')
      return
    }
    setDraftPending(true)
    setDraftNote(null)
    try {
      const { pcm16k, durationSec } = await preprocessAudioTo16kMono(audioFile)
      const draft = generateVocalEnergyDraftWords(pcm16k, durationSec, lyricsText)
      onChangeWords(draft)
      setSelectedIndex(0)
      setDraftNote(
        'Energy-paced draft timings placed for manual verification. Play audio and tap words to lock exact beats.',
      )
    } catch (error) {
      setDraftNote(error instanceof Error ? error.message : 'Could not analyze audio waveform.')
    } finally {
      setDraftPending(false)
    }
  }

  // Group words by lineId for readable visual scanning
  const lines: { lineId: number; items: { word: WordTimingEntry; index: number }[] }[] = []
  words.forEach((word, index) => {
    const last = lines[lines.length - 1]
    if (!last || last.lineId !== word.lineId) {
      lines.push({ lineId: word.lineId, items: [{ word, index }] })
    } else {
      last.items.push({ word, index })
    }
  })

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-star-glow/20 bg-void-black/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-stellar-white">Method B · Manual Timing Studio</p>
          <p className="text-xs text-stellar-white/60 tabular-nums">
            {`${timedCount}/${words.length} manually verified · ${anyTimedCount}/${words.length} timed`}
          </p>
        </div>

        <button
          type="button"
          disabled={draftPending || !audioFile || words.length === 0}
          onClick={() => void handleGenerateDraft()}
          className={BUTTON_SECONDARY}
        >
          <Wand2 className="size-3.5" aria-hidden="true" />
          <span>{draftPending ? 'Scanning audio...' : 'Fill vocal-onset draft'}</span>
        </button>
      </div>

      {draftNote && <p className="text-xs text-star-glow/90">{draftNote}</p>}

      {/* Transport + live playback time */}
      <div className="flex flex-col gap-2 rounded-lg border border-white/10 bg-void-black/60 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!audioFile}
              onClick={() => void handlePlayPause()}
              className={BUTTON_SECONDARY}
            >
              {isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <select
              aria-label="Manual editor playback speed"
              value={playback.playbackRate}
              onChange={(event) => setPlaybackRate(Number(event.target.value))}
              className="h-8 rounded-lg border border-white/15 bg-void-black px-2 text-xs tabular-nums text-stellar-white"
            >
              {[0.5, 0.75, 1, 1.25].map((speed) => (
                <option key={speed} value={speed}>
                  {`${speed}×`}
                </option>
              ))}
            </select>
          </div>

          <p className="font-mono text-xs font-medium tabular-nums text-star-glow">
            {`${formatClock(playback.time)} / ${playback.duration ? formatClock(playback.duration) : '--:--.--'}`}
          </p>
        </div>

        <input
          type="range"
          aria-label="Manual editor seek"
          min={0}
          max={playback.duration ?? 0}
          step={0.02}
          value={Math.min(playback.time, playback.duration ?? 0)}
          disabled={playback.kind !== 'audio' || !playback.duration}
          onChange={(event) => seekTo(Number(event.target.value))}
          className="w-full accent-star-glow disabled:opacity-40"
        />
      </div>

      {/* Active selected word controls */}
      {selectedWord && (
        <div className="flex flex-col gap-2.5 rounded-lg border border-star-glow/20 bg-deep-navy/40 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-stellar-white/80">
              {`Word ${selectedIndex + 1} of ${words.length} · Line ${selectedWord.lineId}: `}
              <strong className="text-sm text-stellar-white">{selectedWord.text}</strong>
            </p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={selectedIndex <= 0}
                onClick={() => setSelectedIndex((prev) => Math.max(0, prev - 1))}
                aria-label="Previous word"
                className={BUTTON_SECONDARY}
              >
                <ChevronLeft className="size-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={selectedIndex >= words.length - 1}
                onClick={() => setSelectedIndex((prev) => Math.min(words.length - 1, prev + 1))}
                aria-label="Next word"
                className={BUTTON_SECONDARY}
              >
                <span>Next</span>
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!audioFile}
              onClick={tapCurrentAndAdvance}
              className={cn(
                'inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold text-void-black transition focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-40',
                tapHintActive ? 'bg-stellar-white scale-[0.98]' : 'bg-star-glow hover:brightness-110',
              )}
            >
              <Timer className="size-3.5" aria-hidden="true" />
              <span>Tap Start & Next</span>
            </button>
            <button type="button" disabled={!audioFile} onClick={assignStartTime} className={BUTTON_SECONDARY}>
              Set Start
            </button>
            <button type="button" disabled={!audioFile} onClick={assignEndTime} className={BUTTON_SECONDARY}>
              Set End
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[11px] text-stellar-white/65">
              <span>Start (sec)</span>
              <input
                type="number"
                min={0}
                step={0.05}
                value={selectedWord.startTime}
                onChange={(event) => updateField(selectedIndex, 'startTime', event.target.value)}
                className="rounded-lg border border-white/15 bg-void-black/70 px-2.5 py-1.5 font-mono text-xs tabular-nums text-stellar-white"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-stellar-white/65">
              <span>End (sec)</span>
              <input
                type="number"
                min={0}
                step={0.05}
                value={selectedWord.endTime}
                onChange={(event) => updateField(selectedIndex, 'endTime', event.target.value)}
                className="rounded-lg border border-white/15 bg-void-black/70 px-2.5 py-1.5 font-mono text-xs tabular-nums text-stellar-white"
              />
            </label>
          </div>
        </div>
      )}

      {/* Selectable word list grouped by line */}
      <div className="max-h-48 overflow-y-auto rounded-lg border border-white/10 bg-void-black/55 p-2.5">
        {lines.length === 0 ? (
          <p className="text-xs text-stellar-white/50">Paste lyrics above to generate word timing slots.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {lines.map((line) => (
              <div key={line.lineId} className="flex flex-wrap items-center gap-1.5">
                <span className="w-7 shrink-0 font-mono text-[10px] tabular-nums text-stellar-white/40">
                  {`L${line.lineId}`}
                </span>
                {line.items.map(({ word, index }) => {
                  const isSelected = index === selectedIndex
                  const isActivePlayback = playback.time >= word.startTime && playback.time < word.endTime && word.endTime > word.startTime
                  const hasTiming = word.endTime > word.startTime
                  return (
                    <button
                      key={word.id}
                      type="button"
                      onClick={() => {
                        setSelectedIndex(index)
                        if (hasTiming && playback.kind === 'audio') {
                          seekTo(Math.max(0, word.startTime - 0.25))
                        }
                      }}
                      className={cn(
                        'rounded-md border px-2 py-1 text-xs transition focus-visible:outline-2 focus-visible:outline-star-glow',
                        isSelected
                          ? 'border-star-glow bg-star-glow/20 text-stellar-white'
                          : isActivePlayback
                            ? 'border-stellar-white/60 bg-white/15 text-stellar-white'
                            : hasTiming
                              ? 'border-white/15 bg-white/[0.04] text-stellar-white/85 hover:border-star-glow/40'
                              : 'border-white/10 bg-transparent text-stellar-white/50 hover:border-white/25',
                      )}
                    >
                      <span>{word.text}</span>
                      {hasTiming && (
                        <span className="ml-1 font-mono text-[10px] tabular-nums text-star-glow/80">
                          {word.startTime.toFixed(1)}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        disabled={!audioFile || anyTimedCount === 0}
        onClick={() => void onPreviewSync()}
        className={BUTTON_PRIMARY}
      >
        <Sparkles className="size-4" aria-hidden="true" />
        <span>Preview Synchronization in 2D Constellation</span>
      </button>
    </div>
  )
}

function formatClock(seconds: number) {
  const safe = Math.max(0, seconds)
  const mins = Math.floor(safe / 60)
  const secs = (safe % 60).toFixed(2).padStart(5, '0')
  return `${mins}:${secs}`
}
