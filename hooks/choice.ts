import type { PetSave } from '../types'
import { SET_NAMES, SETS, type Season } from './catalog'
import type { Cells, Style } from './cells'
import { unmet } from './dice'
import { crackedShell, EGG_LOOKS, drawShell, PANEL_SIZE } from './egg'
import { ACCENT, INK, widthOf, type Area } from './panel'

export function eggAreas(columns: number, rows: number): Record<Season, Area> {
  const gap = columns >= 60 ? 6 : 2
  const card = Math.min(24, Math.floor((columns - gap - 2) / 2))
  const left = Math.floor((columns - card * 2 - gap) / 2)
  const y = Math.max(3, Math.floor((rows - 10) / 2))

  return {
    spring: { x: left, y, columns: card, rows: 10 },
    winter: { x: left + card + gap, y, columns: card, rows: 10 },
  }
}

/** Both eggs side by side; the picked one is named in the accent, between marks. */
export function drawChoice(cells: Cells, save: PetSave, picked: Season): void {
  const areas = eggAreas(cells.columns, cells.rows)
  const centred = (text: string, middle: number, y: number, style: Style = INK.plain) =>
    cells.put(Math.floor(middle - widthOf(text) / 2), y, text, style)
  const middle = cells.columns / 2
  centred('Which egg will you hatch?', middle, areas.spring.y - 2, { ...INK.plain, bold: true })

  for (const set of SETS) {
    const { x, y, columns } = areas[set]
    const left = unmet(save.pets, set).length
    const centre = x + columns / 2
    const isPicked = set === picked
    drawShell(cells, crackedShell(PANEL_SIZE, 0.35), Math.floor(centre), y + 5, EGG_LOOKS[save.egg?.glow ?? 0].style)
    centred(isPicked ? `> ${SET_NAMES[set]} <` : SET_NAMES[set], centre, y + 7, isPicked ? ACCENT : INK.dim)
    centred(left > 0 ? `${left} to find` : 'all found', centre, y + 8, INK.dim)
  }
}
