/** With `keeps`, a blank has a colour of its own and does not take that of the run before it. */
export type Style = { color?: string; bold?: boolean; dim?: boolean; inverse?: boolean; underline?: boolean; back?: string; sheen?: Sheen; keeps?: boolean }
/** A band of light that crosses what is written: how far it has come, measured from column `x` in row `y`; `isDark` for its dark rainbow. */
export type Sheen = { front: number; x: number; y: number; isDark?: boolean }
type Run = Style & { text: string }

// A blank that a floating box paints, where a plain space lets what is
// beneath show through.
export const SOLID = '\u00a0'

const alike = (a: Style, b: Style) => a.color === b.color && !a.bold === !b.bold && !a.dim === !b.dim && !a.inverse === !b.inverse && !a.underline === !b.underline
const PLAIN: Style = {}

const HUES = ['#ee6352', '#ee8a3a', '#d9b52b', '#8fbf3f', '#46b86a', '#35b5d6', '#6f8ff5', '#8f7bf0', '#b57bee']
const between = (a: string, b: string, share = 0.5) =>
  `#${[1, 3, 5].map(at => Math.round(parseInt(a.slice(at, at + 2), 16) * (1 - share) + parseInt(b.slice(at, at + 2), 16) * share).toString(16).padStart(2, '0')).join('')}`
/** A rainbow that ends where it begins, in steps small enough to look smooth from letter to letter. */
const RAINBOW = HUES.flatMap((hue, i) => [hue, between(hue, HUES[(i + 1) % HUES.length] ?? hue)])
/** The same rainbow in the dark. Its colours are dark themselves, since a terminal may draw a dimmed colour grey. */
export const DARK_RAINBOW = RAINBOW.map(hue => between(hue, '#000000', 0.42))
const around = (hues: readonly string[]) => (at: number) => hues[((Math.floor(at) % hues.length) + hues.length) % hues.length]
/** The colour at a place in the rainbow, which goes round and round. */
export const rainbow = around(RAINBOW)
export const darkRainbow = around(DARK_RAINBOW)
/** The band from its front backwards: a rainbow. */
export const SHEEN = RAINBOW.slice(0, -1)
const DARK_SHEEN = DARK_RAINBOW.slice(0, -1)

/** The style for one cell, with the band's colour where the band is. It slants, a column for each row. */
function lit({ sheen, ...style }: Style, column: number, row: number): Style {
  const color = sheen && (sheen.isDark ? DARK_SHEEN : SHEEN)[Math.floor(sheen.front - (column - sheen.x) + (row - sheen.y))]

  return color ? { ...style, color, bold: true, dim: false } : style
}

const WIDE =
  /\p{Emoji_Presentation}|[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\ua960-\ua97f\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|[\u{20000}-\u{3fffd}]/u
const CLINGS = /[\p{Mn}\p{Me}]/u
const HIDDEN = /[\p{Cc}\p{Cf}\ufe0e\ufe0f\u{1f3fb}-\u{1f3ff}]/u
const JOINER = '\u200d'
const PICTURE = /\p{Extended_Pictographic}/u
// A flag is two of these.
const FLAG_HALF = /^\p{Regional_Indicator}$/u

type Glyph = { glyph: string; width: number }

/** Splits text into what stands in one cell, or in two; of a joined emoji its first part stays. */
export function glyphsOf(text: string): Glyph[] {
  const glyphs: Glyph[] = []
  let isJoined = false
  for (const mark of text.normalize('NFC')) {
    const last = glyphs.at(-1)
    if (mark === JOINER) isJoined = last !== undefined
    else if (HIDDEN.test(mark)) continue
    else if (isJoined && PICTURE.test(mark)) isJoined = false
    else if (last && FLAG_HALF.test(mark) && FLAG_HALF.test(last.glyph)) last.glyph += mark
    else if (CLINGS.test(mark)) {
      if (last) last.glyph += mark
    } else {
      isJoined = false
      glyphs.push({ glyph: mark, width: WIDE.test(mark) ? 2 : 1 })
    }
  }

  return glyphs
}

/** How many cells a text takes. */
export const widthOf = (text: string) => glyphsOf(text).reduce((sum, { width }) => sum + width, 0)

/** A sheet of character cells. A glyph two cells wide leaves an empty string in the second. What is put outside is cut. */
export class Cells {
  readonly #glyphs: string[]
  readonly #styles: Style[]
  readonly #backs: (string | undefined)[]

  constructor(
    readonly columns: number,
    readonly rows: number,
  ) {
    this.#glyphs = new Array<string>(columns * rows).fill(' ')
    this.#styles = new Array<Style>(columns * rows).fill(PLAIN)
    this.#backs = new Array<string | undefined>(columns * rows).fill(undefined)
  }

  /** Writes text over what is there; its spaces are see-through. */
  put(x: number, y: number, text: string, style: Style = PLAIN, right = this.columns, left = 0): void {
    const row = Math.round(y)
    if (row < 0 || row >= this.rows) return
    let column = Math.round(x)
    const end = Math.min(right, this.columns)
    for (const { glyph, width } of glyphsOf(text)) {
      if ((glyph !== ' ' || style.keeps) && column >= left && column >= 0 && column + width <= end) {
        const ink = style.sheen ? lit(style, column, row) : style
        this.#set(row * this.columns + column, glyph, ink)
        if (width === 2) this.#set(row * this.columns + column + 1, '', ink)
      }
      column += width
    }
  }

  /** Gives the cells on both sides of one its colour: a terminal may draw the edges of a wide glyph in the colours of its neighbours. */
  tintBeside(x: number, y: number): void {
    const [column, row] = [Math.round(x), Math.round(y)]
    if (row < 0 || row >= this.rows || column < 0 || column >= this.columns) return
    const { color } = this.#styles[row * this.columns + column] ?? PLAIN
    for (const beside of [column - 1, column + 1]) {
      const at = row * this.columns + beside
      if (beside >= 0 && beside < this.columns) this.#styles[at] = { ...this.#styles[at], color, keeps: true }
    }
  }

  /** Sets one cell, and blanks the other half of a wide glyph that this breaks. */
  #set(at: number, glyph: string, style: Style): void {
    if (glyph !== '' && this.#glyphs[at] === '') this.#glyphs[at - 1] = ' '
    if (this.#glyphs[at + 1] === '') this.#glyphs[at + 1] = ' '
    this.#glyphs[at] = glyph
    this.#styles[at] = style
  }

  /** Empties an area and gives it a background, or none. */
  fill(x: number, y: number, columns: number, rows: number, back?: string): void {
    for (let row = Math.max(0, y); row < Math.min(this.rows, y + rows); row++) {
      for (let column = Math.max(0, x); column < Math.min(this.columns, x + columns); column++) {
        this.#set(row * this.columns + column, ' ', PLAIN)
        this.#backs[row * this.columns + column] = back
      }
    }
  }

  /** Lays a smaller sheet over this one, blanks and all. */
  paste(other: Cells, x: number, y: number): void {
    this.fill(x, y, other.columns, other.rows)
    other.#glyphs.forEach((glyph, i) =>
      this.put(x + (i % other.columns), y + Math.floor(i / other.columns), glyph, other.#styles[i]),
    )
  }

  /** Each row as runs of one style. Blanks join the run before them. */
  runs(): Run[][] {
    return Array.from({ length: this.rows }, (_, row) => {
      const line: Run[] = []
      for (let i = row * this.columns; i < (row + 1) * this.columns; i++) {
        const text = this.#glyphs[i] ?? ' '
        const style = this.#styles[i] ?? PLAIN
        const back = style.back ?? this.#backs[i]
        const last = line.at(-1)
        // A blank inside something inverted, as in a button, is part of it.
        const isBlank = !style.inverse && !style.keeps && (text === ' ' || text === SOLID || text === '')
        if (last && last.back === back && (isBlank ? !last.inverse && !last.underline : alike(last, style))) last.text += text
        else line.push(isBlank ? { back, text } : { ...style, back, text })
      }

      return line
    })
  }
}
