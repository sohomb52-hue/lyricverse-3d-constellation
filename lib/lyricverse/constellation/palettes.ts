import type { ConstellationMode, ThemeId } from '../types'

export interface Palette {
  label: string
  backdrop: string
  accent: string
  dust: string
  word: string
  halo: string
  chorus: string
  line: string
  nebula: [string, string, string]
  aurora: [string, string]
  shooting: string
  supernova: [string, string, string]
  planet: string
  glass: string
  ring: string
}

export const PALETTES: Record<ThemeId, Palette> = {
  'deep-space': {
    label: 'Deep Space',
    backdrop: '#040a1f',
    accent: '#9fdcff',
    dust: '#e6f4ff',
    word: '#bfe9ff',
    halo: '#7fd6ff',
    chorus: '#ffffff',
    line: '#6fb8ff',
    nebula: ['#1b3b8f', '#2a6fb8', '#0a1a3d'],
    aurora: ['#3ee6c8', '#4d7cff'],
    shooting: '#dff3ff',
    supernova: ['#7fd6ff', '#ffffff', '#2a6fb8'],
    planet: '#2d4f8a',
    glass: '#a9d8ff',
    ring: '#7fd6ff',
  },
  'nebula-dream': {
    label: 'Nebula Dream',
    backdrop: '#1a0a2e',
    accent: '#f0b8ff',
    dust: '#f6e7ff',
    word: '#f0b8ff',
    halo: '#ff8fd0',
    chorus: '#ffd6f0',
    line: '#b58cff',
    nebula: ['#7b2ff7', '#ff5fa2', '#6fa8ff'],
    aurora: ['#ff7ad9', '#8f9bff'],
    shooting: '#ffe0f6',
    supernova: ['#ff7ad9', '#c9a5ff', '#6fa8ff'],
    planet: '#5a2d8f',
    glass: '#f2c4ff',
    ring: '#ff8fd0',
  },
  'golden-hour': {
    label: 'Golden Hour',
    backdrop: '#1f1205',
    accent: '#ffd27a',
    dust: '#fff1d6',
    word: '#ffd27a',
    halo: '#ffb347',
    chorus: '#fff1c7',
    line: '#ffab4d',
    nebula: ['#ff9a3c', '#ffcc66', '#7a3a12'],
    aurora: ['#ffd27a', '#ff7a3c'],
    shooting: '#fff3d1',
    supernova: ['#ffb347', '#fff1c7', '#ff7a3c'],
    planet: '#8a4b1c',
    glass: '#ffd9a0',
    ring: '#ffb347',
  },
  midnight: {
    label: 'Midnight',
    backdrop: '#050507',
    accent: '#d6dae3',
    dust: '#c7ccd6',
    word: '#e6e8ee',
    halo: '#ffffff',
    chorus: '#ffffff',
    line: '#9aa3b5',
    nebula: ['#2a2f3a', '#3b4252', '#15171d'],
    aurora: ['#8e97ab', '#4b5366'],
    shooting: '#f2f4f8',
    supernova: ['#dfe4ee', '#ffffff', '#6b7385'],
    planet: '#3a404d',
    glass: '#c9d0de',
    ring: '#aab2c4',
  },
  'cosmic-ocean': {
    label: 'Cosmic Ocean',
    backdrop: '#021a1f',
    accent: '#7ff5e6',
    dust: '#d8fffa',
    word: '#7ff5e6',
    halo: '#2ee6d6',
    chorus: '#c6fff8',
    line: '#29c7d6',
    nebula: ['#0ea5b7', '#14f1d9', '#053b47'],
    aurora: ['#14f1d9', '#0ea5b7'],
    shooting: '#dcfffb',
    supernova: ['#14f1d9', '#c6fff8', '#0ea5b7'],
    planet: '#0b4f5a',
    glass: '#9ff7ee',
    ring: '#2ee6d6',
  },
  supernova: {
    label: 'Supernova',
    backdrop: '#14040a',
    accent: '#ffb199',
    dust: '#ffe3d6',
    word: '#ffd0c2',
    halo: '#ff5a4a',
    chorus: '#ffffff',
    line: '#ff7a5c',
    nebula: ['#ff2d3d', '#ff7a1a', '#ffe9d6'],
    aurora: ['#ff2d3d', '#ff9a1a'],
    shooting: '#fff0e6',
    supernova: ['#ff2d3d', '#ff7a1a', '#ffffff'],
    planet: '#6b1220',
    glass: '#ffb199',
    ring: '#ff5a4a',
  },
}

export const THEME_IDS = Object.keys(PALETTES) as ThemeId[]

export const MODE_LABELS: Record<ConstellationMode, string> = {
  organic: 'Organic',
  galaxy: 'Spiral',
  wave: 'Wave',
  sequential: 'Galaxy',
}

export const MODE_DESCRIPTIONS: Record<ConstellationMode, string> = {
  organic: '2D organic constellation trail across the starfield',
  galaxy: '2D expanding spiral galaxy',
  wave: '2D flowing cosmic wave',
  sequential: '2D compact cluster expanding into a galaxy',
}

/** Camera distance frames the active 2D phrase cleanly while keeping completed trails visible. */
export const MODE_CAMERA_DISTANCE: Record<ConstellationMode, number> = {
  organic: 14.5,
  galaxy: 15.5,
  wave: 15,
  sequential: 15.5,
}

