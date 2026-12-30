import { SOLID, type Cells, type Style } from './cells'

export { widthOf } from './cells'

export const INK = {
  plain: { color: 'text' },
  dim: { color: 'inactive' },
  faint: { color: 'subtle' },
} satisfies Record<string, Style>
/** The one accent: the title and what is chosen. */
export const ACCENT: Style = { color: 'error', bold: true }

export type Area = { x: number; y: number; columns: number; rows: number }

export const holds = (area: Area | undefined, x: number, y: number) =>
  area !== undefined && x >= area.x && x < area.x + area.columns && y >= area.y && y < area.y + area.rows

export const capital = (text: string) => `${text[0]?.toUpperCase() ?? ''}${text.slice(1)}`
export const opaque = (text: string) => text.replaceAll(' ', SOLID)
type Ranked = { rarity: number; shiny: boolean }
/** One mark of its rarity: a shiny one has its own. */
export const markOf = ({ shiny }: Ranked) => (shiny ? '✦' : '★')
/** Stars fill their cells to the edge, so they touch without a blank between them. */
export const spaced = (stars: string) => [...stars].join(' ')
export const starsOf = (pet: Ranked) => spaced(markOf(pet).repeat(pet.rarity + 1) + (pet.shiny ? '' : '☆'.repeat(4 - pet.rarity)))

export function bar(share: number, columns: number): string {
  const full = Math.round(share * columns)

  return '█'.repeat(full) + '░'.repeat(columns - full)
}

/** An opaque box with its title set in the top edge. */
export function drawFrame(cells: Cells, { x, y, columns, rows }: Area, title: string, style: Style = INK.faint): void {
  cells.fill(x, y, columns, rows)
  cells.put(x, y, `╭${'─'.repeat(columns - 2)}╮`, style)
  cells.put(x, y + rows - 1, `╰${'─'.repeat(columns - 2)}╯`, style)
  for (let row = y + 1; row < y + rows - 1; row++) {
    cells.put(x, row, '│', style)
    cells.put(x + columns - 1, row, '│', style)
  }
  cells.put(x + 2, y, opaque(` ${title} `), INK.dim)
}
