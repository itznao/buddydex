import type { PetGift } from '../types'
import { STAT_NAMES } from './art'
import { rarityOf, SPRITE } from './catalog'
import type { Cells, Style } from './cells'
import { INK, opaque, type Area } from './panel'
import { REFERENCES } from './lines'
import { colorOf, paintPixels, PALETTE } from './pixels'
import { cleanLine, wrapped } from './voice'

/** The room for a picture, and the card that frames it. */
export const PICTURE = { columns: 16, rows: 7 } as const
export const CARD = { columns: PICTURE.columns + 2, rows: PICTURE.rows + 2 } as const
/** Cards on a page, at most. */
const PAGE = { across: 3, down: 2 } as const
/** Rows under the cards that tell about the picked one, at least. */
const TOLD_ROWS = 4
const ABOUT_LIMIT = 110

const LETTERS = Object.keys(PALETTE).join('')
const PIXELS = { columns: PICTURE.columns, rows: PICTURE.rows * 2 } as const
const cellsIn = ({ columns, rows }: { columns: number; rows: number }) => columns * rows
const PIXEL_ART = new RegExp(`^[.${LETTERS}]+$`)
/** Pictures of earlier versions stay until they are redrawn: pixels, or smaller character pictures with a letter for the colour of each. */
const LINE_ART = /^[ -~°·•≈─-◿★☆♥♪♫✦✧]+$/
/** The pictures there are, by the length of their art: how wide each is, and what it is made of. */
const FORMATS = [
  { size: cellsIn(PIXELS), columns: PIXELS.columns, isPixels: true },
  { size: cellsIn(SPRITE) * 2, columns: SPRITE.columns, isPixels: true },
  { size: cellsIn(PICTURE), columns: PICTURE.columns, isPixels: false },
  { size: cellsIn(SPRITE), columns: SPRITE.columns, isPixels: false },
]
/** Fewer pixels or marks than this are no picture. */
const FEWEST = { pixels: 16, marks: 8 } as const

/** What a picture can be drawn with besides ASCII; each takes one cell. */
export const SYMBOLS = [
  ['round and straight lines', '╭╮╰╯─│├┤┬┴┼'],
  ['slopes', '╱╲╳'],
  ['shapes', '●○◉◦•◆◇△▽◠◡'],
  ['marks', '★☆✦✧♪♫♥≈°·'],
] as const
const STRANGE = new RegExp(`[^ -~${SYMBOLS.map(([, marks]) => marks).join('')}]`, 'gu')

/** A wrapped present, for a gift without a picture of its own. */
const PRESENT = [
  '    .-.  .-.    ',
  '    \\  \\/  /    ',
  "  .--'-..-'--.  ",
  '  |____||____|  ',
  '  |    ||    |  ',
  '  |    ||    |  ',
  "  '----''----'  ",
].join('')
const PRESENT_INK = [...PRESENT].map((mark, i) => (mark === ' ' ? '.' : i < PICTURE.columns * 2 || '|\''.includes(mark) && [7, 8].includes(i % PICTURE.columns) ? 'Y' : 'C')).join('')

export type Picture = { art: string; ink: string; about: string; stat?: string }

/** The first level of each tier, from common to legendary, and how much its gifts raise a stat. */
const TIERS = [
  { from: 1, raise: 1 },
  { from: 5, raise: 2 },
  { from: 7, raise: 3 },
  { from: 9, raise: 5 },
  { from: 10, raise: 8 },
] as const
export const tierOf = (level: number) => TIERS.findLastIndex(({ from }) => level >= from)

/** What a gift does for a buddy. Until the model has chosen a stat, its number decides. */
export function boostOf({ n, level, stat }: PetGift) {
  const chosen = STAT_NAMES.findIndex(one => one === stat)
  const at = chosen >= 0 ? chosen : n % STAT_NAMES.length

  return { at, stat: STAT_NAMES[at] ?? '', raise: TIERS[tierOf(level)]?.raise ?? 1 }
}

/** Asks for the picture of a gift, a line about it, and the stat it suits. Sonnet draws far better than Haiku, in less time and with fewer tokens. */
export const pictureRequest = (text: string) => ({
  model: 'sonnet',
  system: 'You are a master of ASCII line art, known for small coloured drawings that everyone recognises at once and finds charming.',
  prompt: `Draw this gift as coloured line art made of characters:
${wrapped('quoted', text)}

The drawing has at most ${PICTURE.rows} rows of at most ${PICTURE.columns - 2} characters; a larger one is thrown away. A character is twice as high as it is wide.
The colours, a capital for the plain colour and its small letter for the shade of it: ${Object.entries(PALETTE).filter(([letter]) => letter !== 'K').map(([letter, [name]]) => `${letter} ${name}`).join(', ')}.

These are drawings in the right style, with their colours. Learn from how each mark is chosen for the angle of the line, how a curve is built from . - ' \` and _, how few marks a detail takes, and how each part has its own colour:

${REFERENCES}

How to draw yours:
- Draw the one real thing it is, or the thing that holds it, from its most telling side and in true proportions. If it is a sign or a letter, draw that sign itself, large. If one of the drawings above is the same kind of thing, start from its lines.
- Lines only: a clean, closed outline that joins at every corner, with the few inner lines that make it that thing. No filled areas and no shading.
- Use most of the room, and keep what is even in the thing even in the drawing. Check that each line of the outline goes on in the row below it, in the right column.
- Add one small detail that shows what is special about this very gift. Plain ASCII does nearly everything; for a detail you also have ${SYMBOLS.map(([, marks]) => [...marks].join(' ')).join(' ')}.
- No words, no initials, no frame, no ground, and no face on a thing that has none.
How to colour it:
- Give each part the colour it has in life: glass light blue, wood brown, metal grey or yellow, leaves green, fire orange and yellow. Where the thing could have any colour, choose a cheerful one that suits the gift.
- Use three to five colours, each for a whole part, so that the parts stand out from each other: the outline, the lid or handle, what is inside, the detail. A shade is for the far or inner side of a part.
- The detail gets the brightest colour, one that no other part has. It is shown on a dark background, so dark shades are for small parts only.

Answer in exactly this form, nothing else; COLOURS holds the same rows as ART, with a colour letter in the place of each mark and a dot for each blank:
DESCRIPTION: one short, playful sentence of at most 14 words on what is special about it
STAT: the one of these that owning it would raise most: ${STAT_NAMES.join(', ')}
ART:
(the rows)
COLOURS:
(the rows)`,
  effort: 'low' as const,
  // Room for the reasoning that a model may do unasked: too low a limit cuts the picture off.
  maxTokens: 8_000,
  timeoutMs: 45_000,
})

export function isPicture(art: string, ink = ''): boolean {
  const format = FORMATS.find(({ size }) => size === art.length)
  if (format?.isPixels) return PIXEL_ART.test(art) && art.replaceAll('.', '').length >= FEWEST.pixels

  return format !== undefined && ink.length === art.length && LINE_ART.test(art) && PIXEL_ART.test(ink) && art.replaceAll(' ', '').length >= FEWEST.marks
}

/** The rows of a grid, up to its closing fence, without the blank ones around it. One inside it, as under steam, is part of it. */
function rowsIn(grid: string, blank = /^\s*$/): string[] {
  const lines = grid.replace(/^\s*```.*\n/, '').split(/^\s*```/m)[0]?.split('\n').map(line => line.trimEnd()) ?? []
  const isDrawn = (line: string) => !blank.test(line)

  return lines.slice(Math.max(0, lines.findIndex(isDrawn)), lines.findLastIndex(isDrawn) + 1)
}

/** Lays the colours of a row under its marks. A model miscounts blanks, so they go by order where there is one for each mark, and else by where both begin. */
function inksUnder(row: string, inks = ''): string {
  const letters = inks.replace(/[^A-Za-z]/g, '')
  const marks = row.replaceAll(' ', '').length
  const shift = Math.max(0, inks.search(/[A-Za-z]/)) - Math.max(0, row.search(/\S/))
  let nth = 0

  return [...row].map((mark, i) => (mark === ' ' ? '.' : ((letters.length === marks ? letters[nth++] : inks[i + shift]) ?? '.'))).join('')
}

/** The picture in an answer, set in the middle, or nothing where it holds none that fits. */
export function readPicture(answer: string): Picture | undefined {
  const grids = /\bART[*_]*:[*_ ]*\n([\s\S]*?)\n[*_ ]*COLOU?RS[*_]*:[*_ ]*\n([\s\S]*)/.exec(answer.replaceAll('\r', ''))
  // A symbol it was not given could be two cells wide.
  const rows = rowsIn(grids?.[1] ?? '').map(row => row.replace(STRANGE, '*'))
  const colours = rowsIn(grids?.[2] ?? '', /^[.\s]*$/)
  const left = Math.min(...rows.filter(Boolean).map(row => row.search(/\S/)))
  const width = Math.max(...rows.map(row => row.length)) - left
  if (rows.length === 0 || rows.length > PICTURE.rows || width > PICTURE.columns) return undefined

  const [top, side] = [Math.floor((PICTURE.rows - rows.length) / 2), Math.floor((PICTURE.columns - width) / 2)]
  const lay = (grid: string[], blank: string) =>
    Array.from({ length: PICTURE.rows }, (_, y) => (blank.repeat(side) + (grid[y - top] ?? '').slice(left)).padEnd(PICTURE.columns, blank)).join('')
  const art = lay(rows, ' ')
  const ink = lay(rows.map((row, i) => inksUnder(row, colours[i])), '.').replace(new RegExp(`[^${LETTERS}]`, 'g'), '.')
  if (!isPicture(art, ink)) return undefined
  const told = /description[*_]*:(.*)/i.exec(answer)?.[1] ?? ''
  const named = /\bstat[*_]*:[ *_]*(\w+)/i.exec(answer)?.[1]?.toLowerCase()
  const stat = STAT_NAMES.find(one => one === named)

  return { art, ink, about: cleanLine(told, ABOUT_LIMIT) ?? '', ...(stat ? { stat } : {}) }
}

/** White and grey come from the theme, so that a line reads on a light one too. */
const inkOf = (letter?: string) => (letter === 'W' ? 'text' : letter === 'S' ? 'inactive' : colorOf(letter))
const cut = (text: string, length: number) => Array.from({ length: Math.ceil(text.length / length) }, (_, i) => text.slice(i * length, (i + 1) * length))

/** Draws a picture; a smaller one stands in the middle. In one made of characters, a mark that was given no colour takes that of a neighbour. */
export function drawPicture(cells: Cells, { art = PRESENT, ink = art === PRESENT ? PRESENT_INK : '' }: Pick<PetGift, 'art' | 'ink'>, x: number, y: number): void {
  const { columns, isPixels } = FORMATS.find(({ size }) => size === art.length) ?? { columns: PICTURE.columns, isPixels: true }
  const rows = art.length / columns / (isPixels ? 2 : 1)
  const [left, top] = [x + (PICTURE.columns - columns) / 2, y + (PICTURE.rows - rows) / 2]
  if (isPixels) return paintPixels(cells, cut(art, columns), left, top)
  const inks = cut(ink, columns)
  cut(art, columns).forEach((marks, row) => {
    let color = inkOf(/[A-Za-z]/.exec(inks[row] ?? '')?.[0] ?? /[A-Za-z]/.exec(ink)?.[0]) ?? 'inactive'
    ;[...marks].forEach((mark, column) => {
      color = inkOf(inks[row]?.[column]) ?? color
      cells.put(left + column, top + row, mark, { color })
    })
  })
}

/** Which cards are on show, and where each stands; for drawing and for the mouse. */
export function cardsOf({ x, y, columns, rows }: Area, count: number, picked: number) {
  const { across: most, down: deep } = PAGE
  const gapX = columns >= most * (CARD.columns + 2) - 2 ? 2 : 1
  const across = Math.max(1, Math.min(most, Math.floor((columns + gapX) / (CARD.columns + gapX))))
  const down = Math.max(1, Math.min(deep, Math.floor((rows - TOLD_ROWS) / CARD.rows)))
  const gapY = rows - TOLD_ROWS > down * CARD.rows ? 1 : 0
  const size = across * down
  const page = Math.floor(picked / size)
  const cards = Array.from({ length: Math.max(0, Math.min(size, count - page * size)) }, (_, i) => ({
    spot: page * size + i,
    area: { x: x + (i % across) * (CARD.columns + gapX), y: y + Math.floor(i / across) * (CARD.rows + gapY), ...CARD },
  }))

  return { cards, across, size, page, pages: Math.max(1, Math.ceil(count / size)) }
}

/** What it raises stands in the upper edge, and the day it was given in the lower. The frame has the colour of the tier, and is heavy on the picked card. */
export function drawCard(cells: Cells, { x, y, columns, rows }: Area, gift: PetGift, isPicked: boolean): void {
  const { on, level } = gift
  const { stat, raise } = boostOf(gift)
  const style: Style = { color: rarityOf(tierOf(level)).color, bold: isPicked }
  const [topLeft, topRight, lowLeft, lowRight, flat, side] = isPicked ? '┏┓┗┛━┃' : '╭╮╰╯─│'
  cells.put(x, y, `${topLeft}${flat?.repeat(columns - 2)}${topRight}`, style)
  cells.put(x, y + rows - 1, `${lowLeft}${flat?.repeat(columns - 2)}${lowRight}`, style)
  for (let row = y + 1; row < y + rows - 1; row++) {
    cells.put(x, row, side ?? '', style)
    cells.put(x + columns - 1, row, side ?? '', style)
  }
  cells.put(x + 1, y, opaque(` +${raise} ${stat} `), { ...INK.plain, bold: isPicked })
  if (on) cells.put(x + 1, y + rows - 1, opaque(` ${on} `), INK.dim)
  drawPicture(cells, gift, x + 1, y + 1)
}
