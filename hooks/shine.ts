import { SPRITE } from './catalog'
import { darkRainbow, rainbow, SHEEN, type Cells, type Sheen, type Style } from './cells'
import { scatter } from './weather'
import { SHINE_MS, STAR_FLIGHT_MS, STAR_MS, type Wake } from './motion'

/** What only a shiny buddy does is a rainbow; what only a legendary one does is gold. */
const GOLD: Style = { color: 'warning', bold: true }
/** For what is faint: dark by itself, since a terminal may draw a dimmed colour grey. */
const DARK_GOLD: Style = { color: '#b8860b' }
const PALE_GOLD: Style = { color: '#fff0a8', bold: true }
const WHITE: Style = { color: 'text', bold: true }

type Spot = { x: number; y: number }

/** Columns the band goes beyond its start: over a body, or a name and the stars behind it. */
const REACH = 32

/** How far the band has come after `ms`; undefined when it is not there. */
export const frontAt = (ms: number | undefined) =>
  ms === undefined || ms <= 0 || ms >= SHINE_MS ? undefined : (ms / SHINE_MS) * (REACH + SHEEN.length)

/** The dex and the hatching scene have clocks of their own. */
export const frontInDex = (ms: number) => frontAt(ms % 5_000)

/** Columns a shooting star goes sideways for each row it falls. */
const SLOPE = 3
/** From high to low in a cell, so that a slanted line has no steps. */
const STROKES = ['¯', '-', '_']

/** A shooting star: its head at `x`, and `y` rows down, with an unbroken tail that thins out; nothing shows from row `ground` on. */
function drawStreak(cells: Cells, { x, y }: Spot, length: number, ground: number): void {
  for (let i = length; i >= 0; i--) {
    const height = y - i / SLOPE
    const row = Math.floor(height)
    if (row < 0 || row >= ground) continue
    const isThin = i > length * 0.65
    // Sparse at its end, where it goes out.
    if (isThin && i % 2) continue
    const stroke = STROKES[Math.floor((height - row) * STROKES.length)] ?? '-'
    cells.put(Math.round(x) - i, row, i === 0 ? '✦' : isThin ? '·' : stroke, isThin ? DARK_GOLD : { ...GOLD, bold: i < length * 0.4 })
  }
}

/** The star of a legendary buddy: it falls from the upper left, lands at `foot` and bursts into sparks. */
export function drawStar(cells: Cells, ms: number, foot: Spot): void {
  if (ms < STAR_FLIGHT_MS) {
    const left = (1 - ms / STAR_FLIGHT_MS) * 26

    return drawStreak(cells, { x: foot.x - left, y: foot.y + 0.5 - left / SLOPE }, 14, foot.y + 1)
  }
  drawNova(cells, (ms - STAR_FLIGHT_MS) / (STAR_MS - STAR_FLIGHT_MS), foot, true)
}

/** Columns from the middle of the body to the star at its widest: just beside the sprite, in the last column there is. */
const HALO_REACH = 6.5

/**
 * The star that always circles a legendary buddy, three of them after a pat,
 * and two sparks that come and go around it. All are gold, and a dark rainbow where
 * the band of a shiny one, its `sheen`, passes over them. Those behind the body are drawn first, by a call of their own.
 */
export function drawHalo(cells: Cells, ms: number, centre: Spot, isFront: boolean, isFull = false, sheen?: Sheen): void {
  const dark = sheen && { ...sheen, isDark: true }
  for (let i = 0; i < 2 && !isFront; i++) {
    const life = ms / 1_400 + i / 2
    const [turn, grown] = [Math.floor(life), life % 1]
    const x = centre.x + (scatter(turn, 51 + i) - 0.5) * 16
    const y = centre.y - 0.5 + (scatter(turn, 61 + i) - 0.5) * 5
    cells.put(x, y, grown < 0.25 || grown > 0.75 ? '·' : '+', { ...DARK_GOLD, sheen: dark })
  }
  for (let i = 0; i < (isFull ? 3 : 1); i++) {
    const turn = ms / 600 + (i * Math.PI * 2) / 3
    if (Math.sin(turn) > 0 !== isFront) continue
    const [x, y] = [centre.x + Math.cos(turn) * HALO_REACH, centre.y + Math.sin(turn) * 1.6]
    cells.put(x, y, isFront ? '✦' : '·', { ...GOLD, sheen: dark })
    if (isFront) cells.tintBeside(x, y)
  }
}

/** Stars left where a moving body just was, on the side it moves away from. */
export function drawTrail(cells: Cells, trail: readonly Wake[], at: Spot): void {
  trail.forEach(({ x, y, dx }, i) => {
    const column = dx < 0 ? SPRITE.columns - 1 : dx > 0 ? 0 : 3 + ((i * 3) % 7)
    const row = dx === 0 ? SPRITE.rows - 1 : 1 + ((i * 2) % 4)
    cells.put(at.x + x + column, at.y + y + row, ['✦', '·', '.'][i] ?? '.', i > 0 ? DARK_GOLD : GOLD)
  })
}

/** A small ring of sparks that grows out of the body, or half of one from the ground; `grown` runs from 0 to 1. */
export function drawNova(cells: Cells, grown: number, centre: Spot, isHalf = false): void {
  const radius = (1.5 + grown * 4.5) * (isHalf ? 0.6 : 1)
  for (let i = 0; i < 16; i++) {
    const turn = (i / 16) * Math.PI * 2
    if (isHalf && turn > 0 && turn < Math.PI) continue
    const glyph = grown > 0.7 ? '·' : i % 2 ? '*' : '✦'
    cells.put(centre.x + Math.cos(turn) * radius * 2, centre.y + Math.sin(turn) * radius, glyph, i % 2 ? PALE_GOLD : GOLD)
  }
}

const METEOR_MS = 1_800
const METEOR_TAIL = 16

/** Gold shooting stars that fall across the sky, down to `ground`; none at the very start, where reduced motion stands still, and all are down by `until`. */
export function drawMeteors(cells: Cells, ms: number, ground: number, until = Infinity): void {
  for (let lane = 0; lane < 3; lane++) {
    const every = 2_600 + lane * 900
    const since = ms - 200 - lane * 700
    const turn = Math.floor(since / every)
    const age = since - turn * every
    if (since < 0 || age >= METEOR_MS || ms - age + METEOR_MS > until) continue
    const fallen = (age / METEOR_MS) * (ground + METEOR_TAIL / SLOPE)
    const from = scatter(turn, 41 + lane) * cells.columns * 0.9 - cells.columns * 0.15
    drawStreak(cells, { x: from + fallen * SLOPE, y: fallen }, METEOR_TAIL, ground)
  }
}

const SKY_ON_MS = 9_000
const SKY_MS = 13_000
/** The aurora that comes and goes behind a shiny buddy in the dex. */
export const skyInDex = (ms: number) => (ms % SKY_MS < SKY_ON_MS ? { age: ms % SKY_MS, total: SKY_ON_MS } : undefined)
/** The shooting stars of a legendary buddy in the dex; those of a shiny one wait until its aurora is over. */
export const drawMeteorsInDex = (cells: Cells, ms: number, ground: number, isShiny: boolean) =>
  isShiny ? drawMeteors(cells, (ms % SKY_MS) - SKY_ON_MS, ground, SKY_MS - SKY_ON_MS) : drawMeteors(cells, ms, ground)

const FOLD_MS = 1_200
/** A rainbow curtain of light over `width` columns, from row `top` down; `ms` runs from 0 to its end, where it has faded again. */
export function drawAurora(cells: Cells, ms: number, total: number, left: number, width: number, depth: number, top = 0): void {
  if (ms < 0 || ms >= total) return
  const s = ms / 1000
  const strength = Math.min(1, ms / FOLD_MS, (total - ms) / 700)
  for (let i = 0; i < width; i++) {
    // Two slow waves shape the hem, and a third runs through the rays.
    const hem = depth * strength * (0.66 + 0.24 * Math.sin(i / 5 + s * 0.9) + 0.1 * Math.sin(i / 2.3 - s * 1.3))
    const ray = 0.5 + 0.5 * Math.sin(i / 1.4 + Math.sin(i / 6 - s * 0.7) * 2 + s * 1.1)
    for (let y = 0; y < hem; y++) {
      // Brightest at the hem, as the real ones are, and thin towards the sky.
      const light = ray * 0.55 + ((y + 1) / Math.max(1, hem)) * 0.45
      const glyph = light > 0.72 ? '┃' : light > 0.5 ? '│' : light > 0.32 ? '╎' : '·'
      cells.put(left + i, top + y, glyph, { color: (light < 0.5 ? darkRainbow : rainbow)(Math.floor(i / 2) * 0.8 - s * 2 + y), bold: light > 0.72 })
    }
  }
}

/** One rainbow glint that opens into a cross and closes again; `grown` runs from 0 to 1. */
export function drawGlint(cells: Cells, grown: number, { x, y }: Spot): void {
  const reach = Math.round(Math.sin(grown * Math.PI) * 4)
  const hueAt = (i: number): Style => ({ color: SHEEN[(i + Math.floor(grown * SHEEN.length)) % SHEEN.length], bold: true })
  for (let i = 1; i <= reach; i++) {
    for (const side of [-1, 1]) {
      cells.put(x + side * i * 2, y, '─', hueAt(i * 2))
      cells.put(x + side * (i * 2 - 1), y, '─', hueAt(i * 2 - 1))
      if (i <= reach / 2) cells.put(x, y + side * i, '│', hueAt(i * 2))
    }
  }
  cells.put(x, y, reach > 0 ? '✦' : '·', WHITE)
}
