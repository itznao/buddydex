import { SUN } from './art'
import { rarityOf, type Season } from './catalog'
import { Cells } from './cells'
import type { Mote } from './motion'

/** A steady pseudo-random number from 0 to 1 for a whole number and a salt. */
export function scatter(n: number, salt: number): number {
  const wave = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453

  return wave - Math.floor(wave)
}

const DEPTHS = [
  { glyph: '·', fall: 1.1, sway: 0.4 },
  { glyph: '*', fall: 2.1, sway: 0.9 },
  { glyph: '❅', fall: 3.6, sway: 1.6 },
] as const

/** Falling snow and the drifts at `ground`; `ms` moves it. */
function drawSnow(cells: Cells, ms: number, ground: number): void {
  const s = ms / 1000
  const count = Math.min(43, Math.round((cells.columns * cells.rows) / 100))
  for (let i = 0; i < count; i++) {
    // Half the flakes are far, a third in between, and few are near.
    const depth = DEPTHS[i % 6 < 3 ? 0 : i % 6 < 5 ? 1 : 2] ?? DEPTHS[0]
    const y = (scatter(i, 1) * ground + s * depth.fall * (0.85 + scatter(i, 2) * 0.3)) % ground
    const x = scatter(i, 3) * cells.columns + Math.sin(s * 0.7 + i) * depth.sway
    cells.put(x, Math.floor(y), depth.glyph, { color: 'inactive', dim: true })
  }
  const lying = Math.round((cells.columns * (cells.rows - ground)) / 60)
  for (let i = 0; i < lying; i++) {
    const y = ground + 1 + Math.floor(scatter(i, 9) * (cells.rows - ground))
    cells.put(scatter(i, 10) * cells.columns, y, '·', { color: 'subtle', dim: true })
  }
  for (let x = 0; x < cells.columns; x++) {
    const height = Math.sin(x / 7) + Math.sin(x / 3.1 + 2) * 0.6
    cells.put(x, ground, height > 0.7 ? '▃' : height > -0.3 ? '▂' : '▁', { color: 'subtle' })
  }
}

/** A calm beach: the sun, gulls, a sea that ends in surf, and sand below `ground`. */
function drawBeach(cells: Cells, ms: number, ground: number): void {
  const s = ms / 1000
  SUN.forEach((row, i) => cells.put(cells.columns - 17, i, row, { color: 'warning', dim: true }))
  for (let i = 0; i < 3; i++) {
    const x = ((scatter(i, 5) * cells.columns + s * (0.8 + i * 0.35)) % (cells.columns + 6)) - 3
    const y = 1 + i * 1.4 + Math.sin(s * 0.8 + i * 2)
    cells.put(x, y, Math.sin(s * 3 + i) > 0 ? '\\_/' : '-v-', { color: 'inactive' })
  }
  const horizon = Math.max(1, ground - 3)
  for (let y = horizon; y <= ground; y++) {
    const pace = 0.5 + (y - horizon) * 0.45
    for (let x = 0; x < cells.columns; x++) {
      const swell = Math.sin((x + s * pace) / (1.6 + y - horizon) + y * 1.9)
      const glyph = y === ground ? (swell > 0 ? '~' : '_') : swell > 0.55 ? '~' : y === horizon ? '-' : ' '
      cells.put(x, y, glyph, { color: y === ground ? 'text' : 'permission', dim: y < ground })
    }
  }
  for (let i = 0; i < cells.columns; i++) {
    const y = ground + 1 + Math.floor(scatter(i, 7) * (cells.rows - ground))
    cells.put(scatter(i, 8) * cells.columns, y, i % 9 ? '.' : ',', { color: 'warning', dim: true })
  }
}

const BLOSSOM = '#d98fa8'

/** A spring meadow: petals drift across on a breeze, over grass and small flowers. */
function drawMeadow(cells: Cells, ms: number, ground: number): void {
  const s = ms / 1000
  const count = Math.min(23, Math.round((cells.columns * cells.rows) / 180))
  for (let i = 0; i < count; i++) {
    const isNear = i % 4 === 0
    const fall = (isNear ? 1.3 : 0.7) * (0.8 + scatter(i, 31) * 0.4)
    const y = Math.floor((scatter(i, 32) * ground + s * fall) % ground)
    const breeze = s * (isNear ? 2.4 : 1.3) + Math.sin(s * 0.9 + i * 1.7) * 2
    const x = (scatter(i, 33) * cells.columns + breeze) % cells.columns
    // A petal turns as it falls, so its shape changes slowly.
    const turn = Math.floor(s * 1.2 + i) % 3
    const glyph = isNear ? (['❀', '✿', '❀'][turn] ?? '❀') : (["'", ',', '`'][turn] ?? ',')
    cells.put(x, y, glyph, { color: BLOSSOM, dim: true })
  }
  for (let x = 0; x < cells.columns; x++) {
    const kind = scatter(x, 34)
    cells.put(x, ground, kind < 0.4 ? ',' : kind < 0.6 ? '.' : kind < 0.78 ? 'v' : kind < 0.9 ? 'w' : '|', { color: 'success', dim: true })
    if (scatter(x, 35) < 0.07) cells.put(x, ground - 1, x % 2 ? '✿' : '*', { color: BLOSSOM, dim: true })
    if (scatter(x, 36) < 0.12) cells.put(x, ground + 1, "'", { color: 'success', dim: true })
  }
}

/** The scene behind a pet: quiet, so that the pet is what one sees. */
export function scenery(columns: number, rows: number, ms: number, ground: number, south: boolean, set: Season): Cells {
  const cells = new Cells(columns, rows)
  if (set === 'spring') drawMeadow(cells, ms / 2, ground)
  else if (south) drawBeach(cells, ms / 2, ground)
  else drawSnow(cells, ms / 2, ground)

  return cells
}

/** Rings and sparks from a burst that starts `from` rows wide; rarer pets get more of both and a wider reach. */
export function drawBurst(cells: Cells, ms: number, rarity: number, x: number, y: number, from = 0): void {
  const color = rarityOf(rarity).color
  const life = burstLength(rarity)
  if (ms < 0 || ms >= life) return
  const grown = ms / life
  for (let ring = 0; ring <= rarity; ring++) {
    const since = grown - ring * 0.12
    const radius = from + since * (6 + rarity * 2.2)
    if (since < 0 || radius <= 0.5) continue
    const points = Math.round(radius * 7)
    for (let i = 0; i < points; i++) {
      const turn = (i / points) * Math.PI * 2
      cells.put(x + Math.cos(turn) * radius * 2, y + Math.sin(turn) * radius, grown > 0.65 ? '·' : 'o', { color })
    }
  }
  const sparks = 10 + rarity * 9
  for (let i = 0; i < sparks; i++) {
    const turn = scatter(i, 11) * Math.PI * 2
    const reach = grown * (5 + rarity * 1.8) * (0.6 + scatter(i, 12))
    const glyph = grown > 0.7 ? '.' : (['*', '+', "'"][i % 3] ?? '*')
    const rise = Math.sin(turn) * reach + grown * grown * 3
    cells.put(x + Math.cos(turn) * reach * 2.2, y + rise, glyph, { color: i % 2 ? color : 'text', bold: true })
  }
}

const CONFETTI = ['*', '+', '~', '°', '=', '\'']
const PAPER = ['#ffd75f', '#ff87af', '#87d7ff', '#87d787']

export const burstLength = (rarity: number) => 700 + rarity * 170

/** Hearts rise from (x, y) and fade; flakes and petals fall past it; sparks glint around it. */
export function drawMotes(cells: Cells, motes: readonly Mote[], now: number, x: number, y: number): void {
  for (const { kind, x: dx, drift, born } of motes) {
    const age = (now - born) / 1000
    if (age < 0) continue
    const sway = Math.sin(age * 3 + drift)
    if (kind === 'spark') cells.put(x + dx * 1.6, y + 1 - (drift - 3) * 1.1, age % 0.6 < 0.3 ? '✦' : '·', { color: 'warning', bold: true })
    else if (kind === 'confetti') cells.put(x + dx * 2.2 + sway, y - 4 + age * 3.4, CONFETTI[Math.floor(drift)] ?? '*', { color: PAPER[Math.floor(drift * 2) % PAPER.length], bold: true })
    else if (kind === 'flake') cells.put(x + dx * 1.4 + sway, y - 3 + age * 2.6, age < 1.8 ? '*' : '·', { color: 'text' })
    else if (kind === 'petal') cells.put(x + dx * 1.4 + sway * 1.8, y - 3 + age * 2, age < 1.8 ? '❀' : ',', { color: BLOSSOM })
    else {
      const glyph = age < 1.3 ? '♥' : age < 2 ? '♡' : '·'
      cells.put(x + dx + sway * 0.7, y - age * 2.4, glyph, { color: 'error', dim: age >= 1.3 })
    }
  }
}
