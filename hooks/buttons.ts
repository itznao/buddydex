import type { Cells } from './cells'
import { ACCENT, INK, opaque, widthOf, type Area } from './panel'

/** Something to press: by its key, or with the mouse. */
export type Action = {
  key: string
  label: string
  /** Cannot be used now; pressing it still tells why. */
  isOff?: boolean
  /** The tab that is open. */
  isOpen?: boolean
}
export type Button = Action & { area: Area; hint: string }

const HINTS: Record<string, string> = { return: 'Enter' }
const GAP = 3
const hintOf = (key: string) => HINTS[key] ?? key.toUpperCase()

/** Sets buttons in rows from the left; what finds no room is left out. */
export function flow(actions: readonly Action[], { x, y, columns, rows }: Area, hasHints = true): Button[] {
  const buttons: Button[] = []
  let [at, row] = [x, y]
  for (const action of actions) {
    const hint = hasHints ? hintOf(action.key) : ''
    const width = widthOf(action.label) + 2
    const whole = width + (hint ? widthOf(hint) + 1 : 0)
    if (at > x && at + whole > x + columns) [at, row] = [x, row + 1]
    if (row >= y + rows || at + whole > x + columns) break
    buttons.push({ ...action, hint, area: { x: at, y: row, columns: width, rows: 1 } })
    at += whole + GAP
  }

  return buttons
}

/** One button in the middle of a row. */
export function centred(action: Action, { x, y, columns }: Area): Button[] {
  const width = widthOf(action.label) + 3 + widthOf(hintOf(action.key))

  return flow([action], { x: x + Math.max(0, Math.floor((columns - width) / 2)), y, columns: Math.max(columns, width), rows: 1 })
}

export function drawButton(cells: Cells, { label, area, hint, isOff, isOpen }: Button, isHovered: boolean, isTab = false): void {
  const isSolid = isTab ? isOpen || isHovered : !isOff
  const ink = isHovered && !isOff && !isOpen ? ACCENT : isOff || (isTab && !isOpen) ? INK.dim : INK.plain
  cells.put(area.x, area.y, opaque(` ${label} `), { ...ink, inverse: isSolid, bold: isOpen === true })
  if (hint) cells.put(area.x + area.columns + 1, area.y, hint, INK.dim)
}
