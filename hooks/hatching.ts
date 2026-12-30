import type { PetRecord } from '../types'
import { SIGNS } from './dice'
import { kindOf, LEGENDARY, movesFor, rarityOf, SET_NAMES, SPRITE, type Kind } from './catalog'
import { Cells, widthOf } from './cells'
import { drawBubble } from './bubble'
import { crackedShell, drawHalves, drawShell, sizesThatFit } from './egg'
import { lengthOf, stepAt } from './motion'
import { drawFrame, INK, opaque, starsOf } from './panel'
import { drawStrips, petStyle, poseStrips } from './pose'
import { drawAurora, drawGlint, drawMeteors, frontInDex } from './shine'
import { burstLength, drawBurst, scenery } from './weather'

const ROLL_MS = 1_300
const CRACK_MS = 1_000
/** How long the halves of the shell slide apart. */
const SPLIT_MS = 450
/** When the pet jumps out. */
export const OUT_AT = ROLL_MS + CRACK_MS
/** The dark and quiet moment before a shiny one shows itself. */
const HUSH_MS = 1_300
/** How long the sky honours a shiny or a legendary one. */
const SKY_MS = 4_000
const hop = movesFor('hatch')[0]
const CARD_AT = OUT_AT + (hop ? lengthOf(hop) : 0)

/** How long the scene runs before it stands still on the card. */
export const hatchLength = (rarity: number, shiny = false) =>
  Math.max(CARD_AT, OUT_AT + (shiny || rarity === LEGENDARY ? SKY_MS : burstLength(rarity))) + (shiny ? HUSH_MS : 0)

/**
 * The scene at `ms`; past its length, and so once skipped, it rests on the
 * card, with the pet's first words. `clock` moves the snow or petals. A buddy
 * that turned shiny in a merge has no egg: its scene starts at OUT_AT.
 */
export function drawHatch(
  pet: PetRecord,
  south: boolean,
  ms: number,
  columns: number,
  rows: number,
  { clock = ms, says, isMerged = false }: { clock?: number; says?: string; isMerged?: boolean } = {},
): Cells {
  const kind = kindOf(pet.id)
  if (!kind) return new Cells(columns, rows)
  const x = Math.floor(columns / 2)
  const ground = Math.max(SPRITE.rows + 1, Math.min(rows - 8, Math.round(rows * 0.62)))
  if (pet.shiny && ms >= OUT_AT && ms < OUT_AT + HUSH_MS) {
    const dark = new Cells(columns, rows)
    if (isMerged) drawStrips(dark, poseStrips(kind, pet), { x: x - 6, y: ground - SPRITE.rows }, INK.dim)
    else drawArrival(dark, OUT_AT - 1, x, ground - 1)
    drawGlint(dark, (ms - OUT_AT) / HUSH_MS, { x, y: ground - 3 })

    return dark
  }
  const cells = scenery(columns, rows, clock, ground, south, kind.set)
  if (ms < OUT_AT) {
    drawArrival(cells, ms, x, ground - 1)

    return cells
  }

  const since = ms - OUT_AT - (pet.shiny ? HUSH_MS : 0)
  if (pet.shiny) drawAurora(cells, since, SKY_MS, 0, columns, Math.max(3, ground - 7))
  else if (pet.rarity === LEGENDARY) drawMeteors(cells, since, ground, SKY_MS)
  const size = sizesThatFit(columns - 2, ground - 1) - 1
  // Opaque inside, so the pet shows only as the halves part.
  const shell = crackedShell(size, 1).map(row => row.replace(row.trim(), opaque))
  // A shiny one always gets the largest burst, in gold.
  drawBurst(cells, since, pet.shiny ? LEGENDARY : pet.rarity, x, ground - (shell.length + 1) / 2, shell.length / 2)
  const step = hop && stepAt(hop, since)?.step
  drawStrips(cells, poseStrips(kind, pet, step), { x: x - 6, y: ground - SPRITE.rows }, petStyle(pet, frontInDex(clock), { x: x - 6, y: ground - SPRITE.rows }))
  if (since < SPLIT_MS && !isMerged) {
    const gone = since / SPLIT_MS
    const away = { apart: Math.round(1 + gone * 7), fallen: Math.round(gone * gone * shell.length) }
    drawHalves(cells, shell, x, ground - 1, away)
  }
  if (since >= CARD_AT - OUT_AT) {
    drawCard(cells, pet, kind, { x, y: ground + 1, title: isMerged ? 'now shiny' : 'hatched', front: frontInDex(clock) })
    if (says) drawBubble(cells, says, { right: x + 17, foot: ground - SPRITE.rows, tail: x })
  }

  return cells
}

/** The egg rolls in from the left, growing, then stops, shakes and cracks. */
function drawArrival(cells: Cells, ms: number, x: number, floor: number) {
  const sizes = sizesThatFit(cells.columns - 2, floor)
  const rolled = Math.min(1, ms / ROLL_MS)
  const eased = 1 - (1 - rolled) ** 2
  const size = Math.min(sizes - 1, Math.floor(eased * sizes))
  const cracked = Math.max(0, (ms - ROLL_MS) / CRACK_MS)
  const shake = cracked > 0.3 ? Math.round(Math.sin(ms / 45)) : 0
  const at = Math.round(eased * (x + 4)) - 4 + shake
  const shell = crackedShell(size, cracked)
  drawShell(cells, shell, at, floor)
  if (rolled === 1 || shell.length < 5) return
  // Two specks circling inside make it read as rolling.
  const reach = shell.length / 2 - 1.6
  for (const side of [0, Math.PI]) {
    const turn = ms / 170 + side
    const y = floor - shell.length / 2 + 0.5 + Math.sin(turn) * reach
    cells.put(at + Math.cos(turn) * reach * 1.6, y, side ? '.' : 'o', INK.dim)
  }
}

function drawCard(cells: Cells, pet: PetRecord, { kind, set }: Kind, { x, y, title, front }: { x: number; y: number; title: string; front?: number }) {
  const { name, color } = rarityOf(pet.rarity)
  const lines = [
    { text: `${pet.name} ${SIGNS[pet.gender]}  ${starsOf(pet)}`, style: { ...petStyle(pet, front, { x: x - 8, y }), bold: true } },
    { text: `${name} ${kind}${pet.shiny ? '  ✧ shiny' : ''}`, style: INK.plain },
    { text: SET_NAMES[set], style: INK.plain },
    { text: 'press any key', style: INK.dim },
  ]
  const columns = Math.min(cells.columns, Math.max(...lines.map(line => widthOf(line.text))) + 6)
  drawFrame(cells, { x: x - Math.floor(columns / 2), y, columns, rows: lines.length + 2 }, title, { color })
  lines.forEach(({ text, style }, i) => cells.put(x - Math.floor(widthOf(text) / 2), y + 1 + i, text, style))
}
