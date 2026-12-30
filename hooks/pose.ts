import type { PetRecord } from '../types'
import { hats, PARTY_HAT, rarityOf, SPRITE, type Kind, type Step } from './catalog'
import { darkRainbow, SOLID, widthOf, type Cells, type Style } from './cells'

/** A strip of glyphs, placed from the sprite's top left corner. */
type Strip = { x: number; y: number; text: string; part: 'body' | 'hat' | 'item'; color?: string }
type Look = Pick<PetRecord, 'eye' | 'hat'>

const SQUEEZED = '><'
const size = (row: string) => [...row].length

export function withEyes(rows: readonly string[], eyes: string): string[] {
  const all = rows.join('')
  const isUnfit = eyes === SQUEEZED && (all.split('¤').length !== 3 || /[<>]/.test(all))
  const pair = [...(isUnfit ? '-' : eyes)]
  let seen = 0

  return rows.map(row => row.replaceAll('¤', () => pair[Math.min(seen++, pair.length - 1)] ?? '·'))
}

function inkSpan(rows: readonly string[]): [first: number, last: number] {
  const inked = rows.filter(row => row.trim())
  if (inked.length === 0) return [0, SPRITE.columns - 1]

  return [
    Math.min(...inked.map(row => size(row) - size(row.trimStart()))),
    Math.max(...inked.map(row => size(row.trimEnd()) - 1)),
  ]
}

/** Lays out one step of a kind: its body, then its hat, then its item. */
export function poseStrips(kind: Kind, look: Look, step?: Step, eyes = step?.eyes): Strip[] {
  const drawn = step?.rows ?? kind.poses[step?.pose ?? 0] ?? kind.poses[0] ?? []
  const rows = withEyes(drawn, eyes ?? look.eye)
  const dx = step?.x ?? 0
  const dy = step?.y ?? 0
  const strips: Strip[] = []
  const add = (part: Strip['part'], x: number, y: number, row: string, color?: string) => {
    const ink = row.trim()
    // The last sprite row stands on the floor: what sinks below it is cut.
    if (!ink || y >= SPRITE.rows) return
    const text = part === 'item' ? ink : ink.replaceAll(' ', SOLID)
    strips.push({ part, x: x + size(row) - size(row.trimStart()), y, text, color })
  }

  rows.forEach((row, y) => add('body', dx, dy + y, row))

  const hatY = kind.hatY ?? 0
  const [first, last] = inkSpan(rows.slice(hatY + 1, hatY + 2))
  const head = step?.headX ?? kind.headX ?? (first + last) / 2
  const centred = (width: number) => dx + Math.floor(head - (width - 1) / 2)

  const hat = look.hat === PARTY_HAT.id ? PARTY_HAT : hats[kind.set].find(one => one.id === look.hat)
  if (hat && !step?.hatOff && !rows[hatY]?.trim()) {
    if (hat.even === undefined) add('hat', dx, dy + hatY, hat.odd)
    else {
      const shape = Number.isInteger(head) ? hat.odd : hat.even
      add('hat', centred(size(shape)), dy + hatY, shape, hat.color)
    }
  }

  const item = step?.item
  if (item) {
    const width = Math.max(...item.rows.map(size))
    const [left, right] = inkSpan(rows)
    const at = { left: dx + left - width, right: dx + right + 1, head: centred(width) }[item.side]
    item.rows.forEach((row, i) =>
      add('item', at + (item.x ?? 0), dy + (item.y ?? 0) + i, row, item.color ?? 'text'),
    )
  }

  return strips
}

type Stage = { x: number; y: number; left?: number; right?: number }

export function drawStrips(cells: Cells, strips: readonly Strip[], at: Stage, body: Style): void {
  for (const { x, y, text, color } of strips) {
    cells.put(at.x + x, at.y + y, text, color ? { color } : body, at.right, at.left)
  }
}

/** Columns from a buddy to a friend that plays, a whole sprite and a blank, and how many a shiny buddy steps to the right in the dex. */
export const FRIEND_STEP = SPRITE.columns + 1
export const SIDESTEP = 2

type Span = readonly [first: number, last: number]
const spanOf = (strips: readonly Strip[], left: number): Span => [
  left + Math.min(...strips.map(({ x }) => x)),
  left + Math.max(...strips.map(({ x, text }) => x + widthOf(text) - 1)),
]

/** The buddy as a ghost in a dark rainbow: only its lines, so that what is behind it shows through. It is hidden behind what stands in `taken`. */
export function drawGhost(cells: Cells, strips: readonly Strip[], at: Stage, ms: number, taken: readonly Span[] = []): void {
  for (const { x, y, text } of strips) {
    ;[...text].forEach((glyph, i) => {
      const column = at.x + x + i
      const isHidden = taken.some(([first, last]) => column >= first && column <= last)
      if (glyph !== SOLID && !isHidden) cells.put(at.x + x + i, at.y + y, glyph, { color: darkRainbow(x + i + y * 1.5 - ms / 200) })
    })
  }
}

/** `rest` is how one looks at rest: a ghost keeps its place by that, whatever move is on. */
type Company = {
  friend?: { strips: readonly Strip[]; rest: readonly Strip[]; out: number; style: Style }
  ghost?: { strips: readonly Strip[]; rest: readonly Strip[]; out: number; count: number }
}

/** How far to the left of a buddy at `at` its friend stands. */
export const friendX = (at: Stage, out: number) => at.x - Math.min(at.x, Math.round(out * FRIEND_STEP))

/**
 * Who comes out from behind a buddy at `at`, to its left: a friend next to it, and its ghosts beyond that.
 * A ghost touches the one before it, without a gap. None overlaps another: what would is hidden. Each `out` runs from 0 to 1.
 */
export function drawCompany(cells: Cells, body: readonly Strip[], at: Stage, { friend, ghost }: Company, ms: number): void {
  const taken = [spanOf(body, at.x)]
  if (friend) {
    const x = friendX(at, friend.out)
    const right = Math.min(cells.columns, ...taken.map(([first]) => first - 1))
    drawStrips(cells, friend.strips, { x, y: at.y, right }, friend.style)
    // With the columns up to the buddy, where a ghost on its way would show between the two.
    const [left, end] = spanOf(friend.strips, x)
    taken.push([left, Math.max(end, right)])
  }
  const [first, last] = spanOf(ghost?.rest ?? [], 0)
  // A friend that steps out moves the ghosts along, up to its own edge.
  const aside = friend && friend.rest.length > 0 ? friend.out * (FRIEND_STEP + first - spanOf(friend.rest, 0)[0]) : 0
  for (let nth = 1; ghost && nth <= ghost.count; nth++) {
    const x = at.x - Math.min(at.x, Math.round(ghost.out * (nth * (last - first + 1) + aside)))
    drawGhost(cells, ghost.strips, { x, y: at.y }, ms, taken)
    taken.push(spanOf(ghost.strips, x))
  }
}

/** Lights up the eyes of a drawn pose; `inkOf` gives the colour of the first and the second. */
export function drawGlow(cells: Cells, kind: Kind, look: Look, step: Step | undefined, eyes: string | undefined, at: Stage, inkOf: (eye: number) => Style): void {
  const marked = poseStrips(kind, look, step, '¤')
  let seen = 0
  poseStrips(kind, look, step, eyes).forEach(({ x, y, text, part }, row) => {
    if (part !== 'body') return
    const spots = [...(marked[row]?.text ?? '')]
    ;[...text].forEach((glyph, i) => {
      if (spots[i] === '¤') cells.put(at.x + x + i, at.y + y, glyph, inkOf(seen++))
    })
  })
}

/** The colour of its rarity; with `front`, a shiny one's band of light passes over it. */
export const petStyle = ({ rarity, shiny }: Pick<PetRecord, 'rarity' | 'shiny'>, front?: number, { x, y } = { x: 0, y: 0 }): Style => ({
  color: rarityOf(rarity).color,
  ...(shiny && front !== undefined && { sheen: { front, x, y } }),
})
