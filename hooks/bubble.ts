import { glyphsOf, rainbow, widthOf, type Cells, type Style } from './cells'
import { INK, opaque, type Area } from './panel'
import { READY, SHINY, type ReadyMoment } from './voice'

const COLUMNS = 34
export const THINKING = '. . .'

/** What gives a line a colour of its own: another buddy says it, or what it is about. */
export type Tone = 'guest' | 'rainbow' | 'legendary' | 'egg' | 'reward'
type Topic = { tone: Tone; talk: RegExp; moments: readonly ReadyMoment[] }
/** The first that fits counts. The ready-made lines of the moments belong to it too, since few of them name it. */
const TOPICS: readonly Topic[] = [
  { tone: 'rainbow', talk: /rainbow|aurora|glitter|sparkl|iridescent|\bshin(?:y|ier|iest)\b|\b(?:all|every) colou?rs?\b|colou?rful/i, moments: ['aurora', 'caught', 'merged'] },
  { tone: 'legendary', talk: /\blegend(?:s|ary|aries)?\b|\b(?:shooting|falling|fallen) stars?\b/i, moments: ['star'] },
  { tone: 'egg', talk: /\begg(?:s|shells?)?\b/i, moments: [] },
  { tone: 'reward', talk: /\bgift(?:s|ed)?\b|\blevel(?:s|l?ed|l?ing)?[ -]up\b|\b(?:new|next|friendship) level\b|\blevel \d|\bprestige|\bfriendship\b/i, moments: ['closer', 'prestige'] },
]
const readyIn = new Map(
  TOPICS.flatMap(({ tone, moments }) =>
    [...Object.values(READY), ...Object.values(SHINY)].flatMap(lines => moments.flatMap(moment => (lines[moment] ?? []).map(line => [line, tone] as const))),
  ),
)

export const toneOf = (text: string): Tone | undefined => readyIn.get(text) ?? TOPICS.find(({ talk }) => talk.test(text))?.tone

const COLORS = { guest: '#5fafff', legendary: 'warning', egg: 'success', reward: 'cyan' } as const
/** A text in pieces of one colour, for the grey bubble beside the prompt. */
export function inked(text: string, tone?: Tone): { text: string; color: string }[] {
  if (tone === 'rainbow') return glyphsOf(text).map(({ glyph }, i) => ({ text: glyph, color: rainbow(i) ?? 'text' }))

  return [{ text, color: tone ? COLORS[tone] : 'inactive' }]
}

const ANSI: Record<string, string> = { cyan: '36', success: '32', warning: '38;5;220', inactive: '38;5;245' }
const codeOf = (color: string) => ANSI[color] ?? `38;2;${[1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16)).join(';')}`
/** The same for the status line, which takes escape codes; the grey comes back after it. */
export const inkedAnsi = (text: string, tone?: Tone) =>
  `${inked(text, tone).map(piece => `\u001b[${codeOf(piece.color)}m${piece.text}`).join('')}\u001b[${ANSI['inactive']}m`

function cutWord(word: string, columns: number): string[] {
  const pieces = ['']
  for (const { glyph, width } of glyphsOf(word)) {
    if (widthOf(pieces.at(-1) ?? '') + width > columns) pieces.push('')
    pieces[pieces.length - 1] += glyph
  }

  return pieces
}

export function wrapWords(text: string, columns: number): string[] {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const last = lines.at(-1)
    if (last !== undefined && widthOf(last) + 1 + widthOf(word) <= columns) lines[lines.length - 1] = `${last} ${word}`
    // A word wider than the bubble is cut into pieces that fit.
    else lines.push(...cutWord(word, columns))
  }

  return lines
}

/** Long lines stay up longer. */
const bubbleMs = (text: string) => 10_000 + Math.max(0, widthOf(text) - 40) * 100

const readMs = (part: string) => 800 + widthOf(part) * 45

/** How long a line stays up in these parts: until the last one was read too. */
export const partsMs = (parts: readonly string[]) =>
  Math.max(bubbleMs(parts.join(' ')), parts.reduce((sum, part) => sum + readMs(part), 2_000))

/** Which part of a long line is up after `ms`: each for as long as it takes to read, and the last one stays. */
export function partAt(parts: readonly string[], ms: number): string {
  let end = 0

  return parts.find(part => ms < (end += readMs(part))) ?? parts.at(-1) ?? ''
}

type Perch = { right: number; foot: number; tail: number }

/**
 * Draws a rounded bubble whose last row is just above `foot`, its right edge
 * at `right` and its point over `tail`. Answers where it is, for clicks.
 */
export function drawBubble(cells: Cells, text: string, { right, foot, tail }: Perch, isFading = false): Area {
  const lines = wrapWords(text, Math.max(6, Math.min(COLUMNS, right) - 4))
  const inner = Math.max(...lines.map(widthOf))
  const area = { x: right - inner - 4, y: foot - lines.length - 2, columns: inner + 4, rows: lines.length + 2 }
  const edge: Style = isFading ? INK.faint : INK.dim
  const ink: Style = isFading ? INK.dim : INK.plain
  const tone = isFading ? undefined : toneOf(text)
  // The point is two glyphs wide and stays clear of the corners.
  const before = Math.max(0, Math.min(inner, tail - area.x - 1))
  cells.put(area.x, area.y, `╭${'─'.repeat(inner + 2)}╮`, edge)
  lines.forEach((line, i) => {
    const y = area.y + 1 + i
    cells.put(area.x, y, opaque(`│${' '.repeat(inner + 2)}│`), edge)
    let x = area.x + 2
    for (const piece of tone ? inked(line, tone) : [{ text: line, ...ink }]) {
      cells.put(x, y, piece.text, tone ? { color: piece.color } : ink)
      x += widthOf(piece.text)
    }
  })
  cells.put(area.x, foot - 1, `╰${'─'.repeat(before)}\\/${'─'.repeat(inner - before)}╯`, edge)

  return area
}
