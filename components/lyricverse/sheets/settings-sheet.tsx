'use client'

import { useId, type ReactNode } from 'react'
import { useAuth } from '@/components/lyricverse/auth/auth-context'
import { MODES } from '@/lib/lyricverse/constellation/layout'
import { MODE_LABELS, PALETTES, THEME_IDS } from '@/lib/lyricverse/constellation/palettes'
import { setPlaybackRate, setSyncOffsetMs, setVolume } from '@/lib/lyricverse/session'
import { updateEffects, updateUi, usePlaybackState, useSynchronizerSnapshot, useUiState } from '@/lib/lyricverse/state'
import type { EffectSettings, QualitySetting } from '@/lib/lyricverse/types'
import { cn } from '@/lib/utils'
import { SheetFrame } from './sheet-frame'

const EFFECT_LABELS: Record<keyof EffectSettings, string> = {
  nebula: 'Nebula clouds',
  shootingStars: 'Shooting stars',
  supernova: 'Supernova bursts',
  aurora: 'Aurora ribbons',
  gravity: 'Gravity ripples',
  floatingObjects: 'Floating objects',
}

const EFFECT_KEYS = Object.keys(EFFECT_LABELS) as (keyof EffectSettings)[]

const QUALITY_OPTIONS: { value: QualitySetting; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'low', label: 'Low (mobile)' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'high', label: 'High' },
]

const MOTION_OPTIONS = [
  { value: 'system', label: 'Follow system', preference: null },
  { value: 'reduce', label: 'Reduce motion', preference: true },
  { value: 'full', label: 'Full motion', preference: false },
] as const

const SELECT =
  'w-full rounded-xl border border-star-glow/20 bg-void-black/60 px-3 py-2.5 text-sm text-stellar-white focus-visible:outline-2 focus-visible:outline-star-glow'

export function SettingsSheet() {
  const ui = useUiState()
  const playback = usePlaybackState()
  const snap = useSynchronizerSnapshot()
  const { user, signingIn, authError, signInWithGoogle, signOut } = useAuth()
  if (!ui.settingsOpen) return null

  const close = () => void updateUi({ settingsOpen: false })
  const motionValue = MOTION_OPTIONS.find((option) => option.preference === ui.reduceMotion)?.value ?? 'system'

  return (
    <SheetFrame title="Settings" onClose={close}>
      <div className="flex flex-col gap-8">
        <Group legend="Account">
          {!user ? (
            <div className="flex flex-col gap-3 rounded-xl border border-star-glow/15 bg-void-black/40 p-4">
              <p className="text-sm leading-relaxed text-stellar-white/70">
                {'Sign in with Google to remember your constellation settings across sessions.'}
              </p>
              {authError && (
                <p role="alert" className="text-sm text-red-300">
                  {authError}
                </p>
              )}
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className="inline-flex items-center justify-center rounded-full bg-stellar-white px-5 py-2.5 text-sm font-medium text-void-black transition hover:bg-star-glow focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-50"
              >
                {signingIn ? 'Signing in...' : 'Sign in with Google'}
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-star-glow/15 bg-void-black/40 p-4">
              <p className="min-w-0 truncate text-sm text-stellar-white/85">
                {user.email || user.displayName}
              </p>
              <button
                type="button"
                onClick={() => void signOut()}
                className="shrink-0 rounded-full border border-star-glow/30 px-4 py-1.5 text-xs font-medium text-stellar-white transition hover:border-star-glow hover:bg-star-glow/10 focus-visible:outline-2 focus-visible:outline-star-glow"
              >
                {'Sign out'}
              </button>
            </div>
          )}
        </Group>

        <Group legend="Guide">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-star-glow/15 bg-void-black/40 p-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-stellar-white">ARIA&apos;s Getting Started Comic</p>
              <p className="text-xs text-stellar-white/60">Review YouTube link and LRC lyrics steps</p>
            </div>
            <button
              type="button"
              onClick={() => void updateUi({ settingsOpen: false, tutorialOpen: true })}
              className="shrink-0 rounded-full border border-star-glow/35 px-4 py-1.5 text-xs font-medium text-star-glow transition hover:border-star-glow hover:bg-star-glow/15 focus-visible:outline-2 focus-visible:outline-star-glow"
            >
              Open tutorial
            </button>
          </div>
        </Group>

        <Group legend="Constellation mode">
          <div className="grid grid-cols-2 gap-2">
            {MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={ui.mode === mode}
                onClick={() => void updateUi({ mode })}
                className={cn(
                  'rounded-xl border px-3 py-3 text-sm transition focus-visible:outline-2 focus-visible:outline-star-glow',
                  ui.mode === mode
                    ? 'border-star-glow bg-star-glow/15 text-stellar-white'
                    : 'border-white/10 text-stellar-white/70 hover:border-star-glow/40',
                )}
              >
                {MODE_LABELS[mode]}
              </button>
            ))}
          </div>
        </Group>

        <SelectField
          label="Cosmic theme"
          value={ui.theme}
          onChange={(value) => void updateUi({ theme: value as typeof ui.theme })}
        >
          {THEME_IDS.map((id) => (
            <option key={id} value={id}>
              {PALETTES[id].label}
            </option>
          ))}
        </SelectField>

        <SelectField
          label="Particle density"
          value={ui.quality}
          onChange={(value) => void updateUi({ quality: value as QualitySetting })}
        >
          {QUALITY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </SelectField>

        <SelectField
          label="Motion"
          value={motionValue}
          onChange={(value) => {
            const option = MOTION_OPTIONS.find((candidate) => candidate.value === value)
            if (option) void updateUi({ reduceMotion: option.preference })
          }}
        >
          {MOTION_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </SelectField>

        <RangeField
          label="Camera intensity"
          value={ui.cameraIntensity}
          min={0}
          max={1.5}
          step={0.05}
          onChange={(value) => void updateUi({ cameraIntensity: value })}
        />

        <RangeField
          label="Animation intensity"
          value={ui.animationIntensity}
          min={0}
          max={1.5}
          step={0.05}
          onChange={(value) => void updateUi({ animationIntensity: value })}
        />

        <SelectField
          label="Playback speed"
          value={String(playback.playbackRate)}
          onChange={(value) => setPlaybackRate(Number(value))}
        >
          {[0.5, 0.75, 1, 1.25, 1.5, 2].map((speed) => (
            <option key={speed} value={String(speed)}>
              {`${speed}×`}
            </option>
          ))}
        </SelectField>

        <RangeField
          label="Sound volume"
          value={ui.volume}
          min={0}
          max={1}
          step={0.05}
          onChange={(value) => void setVolume(value)}
        />

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-sm text-stellar-white/85">
            <span>Lyric sync offset</span>
            <output className="font-mono text-xs tabular-nums text-star-glow">
              {snap.syncOffsetMs > 0 ? `+${snap.syncOffsetMs} ms` : `${snap.syncOffsetMs} ms`}
            </output>
          </div>
          <input
            type="range"
            aria-label="Lyric sync offset in milliseconds"
            min={-2000}
            max={2000}
            step={50}
            value={snap.syncOffsetMs}
            onChange={(event) => setSyncOffsetMs(Number(event.target.value))}
            className="w-full accent-star-glow"
          />
          <div className="flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => setSyncOffsetMs(snap.syncOffsetMs - 100)}
              className="rounded-lg border border-white/15 px-2.5 py-1 text-stellar-white/80 hover:border-star-glow"
            >
              -100 ms (Earlier)
            </button>
            <button
              type="button"
              onClick={() => setSyncOffsetMs(0)}
              className="rounded-lg border border-white/10 px-2.5 py-1 text-stellar-white/60 hover:border-star-glow hover:text-stellar-white"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setSyncOffsetMs(snap.syncOffsetMs + 100)}
              className="rounded-lg border border-white/15 px-2.5 py-1 text-stellar-white/80 hover:border-star-glow"
            >
              +100 ms (Later)
            </button>
          </div>
        </div>

        <Group legend="Effects">
          <div className="flex flex-col gap-3">
            <ToggleField
              label="Show lyrics"
              checked={ui.lyricsVisible}
              onChange={(checked) => void updateUi({ lyricsVisible: checked })}
            />
            {EFFECT_KEYS.map((key) => (
              <ToggleField
                key={key}
                label={EFFECT_LABELS[key]}
                checked={ui.effects[key]}
                onChange={(checked) => void updateEffects({ [key]: checked } as Partial<EffectSettings>)}
              />
            ))}
          </div>
        </Group>
      </div>
    </SheetFrame>
  )
}

function Group({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-3 font-heading text-xl font-normal tracking-tight">{legend}</legend>
      {children}
    </fieldset>
  )
}

function SelectField({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm text-stellar-white/85">
        {label}
      </label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={SELECT}>
        {children}
      </select>
    </div>
  )
}

function RangeField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-sm text-stellar-white/85">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="tabular-nums text-stellar-white/60">
          {Math.round((value / max) * 100)}%
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-star-glow"
      />
    </div>
  )
}

function ToggleField({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const id = useId()
  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="text-sm text-stellar-white/85">
        {label}
      </label>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-5 accent-star-glow"
      />
    </div>
  )
}
