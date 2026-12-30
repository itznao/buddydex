import type { Cells } from './cells'

/** The letters of the colours: a capital for the plain one, its small letter for the shade of it. */
export const PALETTE: Record<string, readonly [name: string, color: string]> = {
  W: ['white', '#f0f0f0'],
  w: ['pale grey', '#b4b9c3'],
  S: ['grey', '#8c919b'],
  s: ['dark grey', '#50545e'],
  K: ['near black', '#2d2a32'],
  L: ['cream', '#fae1b4'],
  l: ['tan', '#d2a878'],
  R: ['red', '#e05050'],
  r: ['dark red', '#96303a'],
  O: ['orange', '#e08c32'],
  o: ['rust', '#a05a23'],
  Y: ['yellow', '#f0c83c'],
  y: ['ochre', '#b48c28'],
  G: ['green', '#5abe5a'],
  g: ['dark green', '#2d783c'],
  B: ['blue', '#5a82f0'],
  b: ['dark blue', '#344ba0'],
  C: ['light blue', '#78d2f0'],
  c: ['teal blue', '#3c8cb4'],
  P: ['purple', '#aa78e6'],
  p: ['dark purple', '#6e41a0'],
  M: ['pink', '#f08cb9'],
  m: ['dark pink', '#b4507d'],
  N: ['brown', '#b47d50'],
  n: ['dark brown', '#69412d'],
}
export const colorOf = (letter = '') => PALETTE[letter]?.[1]

/** Paints rows of letters as pixels, two to a cell, one above the other. What is no letter lets through what lies beneath. */
export function paintPixels(cells: Cells, grid: readonly string[], x: number, y: number): void {
  for (let row = 0; row < grid.length; row += 2) {
    const [upper = '', lower = ''] = [grid[row], grid[row + 1]]
    for (let column = 0; column < Math.max(upper.length, lower.length); column++) {
      const [top, bottom] = [colorOf(upper[column]), colorOf(lower[column])]
      const at = [x + column, y + row / 2] as const
      if (top && top === bottom) cells.put(...at, '█', { color: top })
      else if (top) cells.put(...at, '▀', bottom ? { color: top, back: bottom } : { color: top })
      else if (bottom) cells.put(...at, '▄', { color: bottom })
    }
  }
}
