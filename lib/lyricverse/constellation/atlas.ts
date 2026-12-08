export const ATLAS_CELL_HEIGHT = 112
const ATLAS_WIDTH = 2048
const FONT_PX = 72
const CELL_PADDING = 22

export interface AtlasCell {
  u0: number
  v0: number
  u1: number
  v1: number
  /** Width divided by height, used to size the label quad in world units. */
  aspect: number
}

export interface WordAtlas {
  canvas: HTMLCanvasElement
  cells: Map<string, AtlasCell>
}

/**
 * Packs every distinct lyric word into a high-resolution crisp canvas atlas
 * with subtle dark contrast haloing so word labels stay razor-sharp in 3D space.
 */
export function buildWordAtlas(words: string[], fontFamily: string): WordAtlas {
  const unique = [...new Set(words)]
  const measure = document.createElement('canvas').getContext('2d')
  if (!measure) throw new Error('Canvas 2D is unavailable for word labels.')
  measure.font = `600 ${FONT_PX}px ${fontFamily}`

  const placements = unique.map((text) => ({
    text,
    width: Math.ceil(measure.measureText(text).width) + CELL_PADDING * 2,
    x: 0,
    y: 0,
  }))

  let cursorX = 0
  let cursorY = 0
  for (const placement of placements) {
    if (cursorX + placement.width > ATLAS_WIDTH) {
      cursorX = 0
      cursorY += ATLAS_CELL_HEIGHT
    }
    placement.x = cursorX
    placement.y = cursorY
    cursorX += placement.width
  }

  const canvas = document.createElement('canvas')
  canvas.width = ATLAS_WIDTH
  canvas.height = cursorY + ATLAS_CELL_HEIGHT
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D is unavailable for word labels.')

  context.font = `600 ${FONT_PX}px ${fontFamily}`
  context.textBaseline = 'middle'
  context.fillStyle = '#ffffff'
  context.shadowColor = 'rgba(4, 10, 31, 0.85)'
  context.shadowBlur = 8

  const cells = new Map<string, AtlasCell>()
  const { width: atlasWidth, height: atlasHeight } = canvas

  for (const placement of placements) {
    context.fillText(placement.text, placement.x + CELL_PADDING, placement.y + ATLAS_CELL_HEIGHT / 2)
    cells.set(placement.text, {
      u0: placement.x / atlasWidth,
      u1: (placement.x + placement.width) / atlasWidth,
      v0: 1 - (placement.y + ATLAS_CELL_HEIGHT) / atlasHeight,
      v1: 1 - placement.y / atlasHeight,
      aspect: placement.width / ATLAS_CELL_HEIGHT,
    })
  }

  return { canvas, cells }
}
