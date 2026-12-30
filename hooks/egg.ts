import { SNOWBALLS } from './art'
import { SOLID, type Cells, type Style } from './cells'

/** Every egg is the same snowball, whatever hatches from it. */
const SHELL_STYLE: Style = { color: 'text', bold: true }
/** The look of an egg by its `glow`, with the word for it. */
export const EGG_LOOKS = [
  { word: '', style: SHELL_STYLE },
  { word: 'Odd', style: { color: 'permission', bold: true } },
  { word: 'Glowing', style: { color: 'warning', bold: true } },
  { word: 'Galaxy', style: { color: '#b57bee', bold: true } },
] as const satisfies readonly { word: string; style: Style }[]
/** The size with a 9 by 5 shell, for standing still in a panel. */
export const PANEL_SIZE = 4

/** How many of its sizes, smallest first, fit in a room. */
export const sizesThatFit = (columns: number, rows: number) =>
  SNOWBALLS.filter(shell => shell.length <= rows && (shell[0]?.length ?? 0) <= columns).length

const WANDER = [0, 1, 0, -1, -2, -1, 0, 1]
const wander = (i: number) => WANDER[i % WANDER.length] ?? 0

/** A shell cracked by `share` from 0 to 1: first from the crown down, then sideways. */
export function crackedShell(size: number, share: number): string[] {
  const rows = (SNOWBALLS[size] ?? []).map(row => [...row])
  const middle = Math.floor((rows[0]?.length ?? 1) / 2)
  const trunk = rows.slice(1, -1).map((_, i) => ({ x: middle + wander(i), y: i + 1, glyph: wander(i + 1) > wander(i) ? '\\' : '/' }))
  const twigs = trunk.flatMap(({ x, y }, i) => {
    const side = i % 2 ? -1 : 1

    return [
      { x: x + side, y, glyph: '_' },
      { x: x + side * 2, y, glyph: side > 0 ? '/' : '\\' },
      { x: x - side * 2, y, glyph: '.' },
    ]
  })
  const inside = (row: readonly string[], x: number) => row.slice(0, x).some(g => g !== ' ') && row.slice(x + 1).some(g => g !== ' ')
  const cracks = [...trunk, ...twigs].filter(({ x, y }) => inside(rows[y] ?? [], x))
  for (const { x, y, glyph } of cracks.slice(0, Math.ceil(cracks.length * Math.min(1, share)))) {
    const row = rows[y]
    if (row) row[x] = glyph
  }

  return rows.map(row => row.join(''))
}

/** Draws a shell opaque, its middle at `x` and its lowest row on `floor`. */
export function drawShell(cells: Cells, shell: readonly string[], x: number, floor: number, style: Style = SHELL_STYLE): void {
  shell.forEach((row, i) => {
    const indent = row.length - row.trimStart().length
    const start = x - Math.floor(row.length / 2) + indent
    cells.put(start, floor - shell.length + 1 + i, row.trim().replaceAll(' ', SOLID), style)
  })
}

/** The two halves of a broken shell, `apart` columns from the middle and `fallen` rows down. */
export function drawHalves(
  cells: Cells,
  shell: readonly string[],
  x: number,
  floor: number,
  { apart, fallen }: { apart: number; fallen: number },
): void {
  shell.forEach((row, i) => {
    const at = Math.floor(row.length / 2) + wander(i)
    const start = x - Math.floor(row.length / 2)
    const y = floor - shell.length + 1 + i + fallen
    // What sinks to the floor is gone, so nothing falls into the ground.
    if (y > floor) return
    cells.put(start - apart, y, row.slice(0, at), SHELL_STYLE)
    cells.put(start + apart + at, y, row.slice(at), SHELL_STYLE)
  })
}
