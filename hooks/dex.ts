import type { PetGift, PetMemory, PetRecord, PetSave } from '../types'
import { kindOf, kinds, LEGENDARY, PARTY_HAT, rarityOf, SET_NAMES, SPRITE, type Kind, type Move, type Season, type Step } from './catalog'
import { Cells, SOLID, type Style } from './cells'
import { centred, drawButton, flow, type Action, type Button } from './buttons'
import { boostOf, cardsOf, drawCard, tierOf } from './cards'
import { drawChoice, eggAreas } from './choice'
import { birthdayOf } from './diary'
import { crackedShell, EGG_LOOKS, drawShell, PANEL_SIZE } from './egg'
import { drawEntry, headOf, numberOf, type Place } from './entry'
import { bondOf, levelOf } from './friendship'
import { FIND_ENOUGH, isReady, isStarter, luckOf, MOST_WARMTH, petOf, petsOf, tradeWarmth, twinOf, warmthLeft, warmthNeeded, warmthOf, whyNoBoost, whyNoGift, whyNoMerge, whyNoPrestige, whyNoTrade } from './nest'
import { wrapWords } from './bubble'
import { ACCENT, bar, capital, holds, INK, markOf, spaced, widthOf, type Area } from './panel'
import { drawCompany, drawStrips, petStyle, poseStrips, SIDESTEP } from './pose'
import { drawAurora, drawHalo, drawMeteorsInDex, frontInDex, skyInDex } from './shine'
import { scenery } from './weather'

export type Tab = 'buddies' | 'gifts' | 'help'

/** What the person is asked to confirm, and for which pet. In a merge that is the one that stays. */
export type Question = { do: 'trade' | 'prestige' | 'merge'; pet: PetRecord }

export type DexView = {
  save: PetSave
  south: boolean
  today: string
  /** The pet that is shown, or the kind where none was found. */
  cursor: string
  /** Which page of the entry is open; it stays open from animal to animal. */
  place: Place
  /** Milliseconds since the screen opened; stands still under reduced motion. */
  ms: number
  step?: Step
  /** Columns the pet stands right of its spot, to make room for a move. */
  shift?: number
  asking?: Question
  /** The egg picked so far, while the person chooses one. */
  choosing?: Season
  /** The open tab; without one, the buddies. */
  tab?: Tab
  /** The spot of the picked gift, the newest first. */
  gift?: number
  /** How many gifts there are, where `save` holds only the newest. */
  giftCount?: number
  /** Lists every kind; without it, only those that were found. */
  isAll?: boolean
  message?: string
  /** The cell under the mouse. */
  mouse?: { x: number; y: number }
  /** What the shown pet remembers, once it is known. */
  memory?: PetMemory
}

export type DexLayout = {
  list: Area
  /** The egg and how far it is; no rows where there is no room. */
  nest: Area
  /** What the buttons of the shown buddy, or of a gift, stand in. */
  actions: Area
  /** Under the list: what is still to find, and the way to all or back. */
  missing: Area
  /** The scene with the pet; the entry's text stands below it. */
  screen: Area
  entry: Area
  egg: Area
  /** Row under the list and the entry that says which page and part are shown. */
  pageRow: number
  isTiny: boolean
}

type Listing = { save: PetSave; isAll?: boolean }
const isShort = ({ save, isAll }: Listing) => !isAll && save.pets.length > 0

/** What the list shows, by id: the pets found, or with them every kind that was not. */
export function listed(view: Listing): string[] {
  return kinds.flatMap(kind => {
    const own = petsOf(view.save, kind.id).map(pet => pet.id)

    return own.length > 0 || isShort(view) ? own : [kind.id]
  })
}

const foundCount = (save: PetSave) => kinds.filter(kind => petsOf(save, kind.id).length > 0).length

const ACTION_ROWS = 2
const QUESTION_ROWS = 4
/** Windows from this width on have a section for the egg on the right. */
const NEST_FROM = 78

export function layoutOf(columns: number, rows: number, view?: Listing): DexLayout {
  const isRoomy = rows >= 22
  const top = isRoomy ? 2 : 1
  const gap = isRoomy ? 1 : 0
  const pageRow = rows - (rows < 26 ? 3 : 4)
  const body = pageRow - top
  // Blank columns part the sections; lines would only crowd them.
  const [margin, listColumns, nestColumns, gutter] = columns < NEST_FROM ? [1, 18, 0, 3] : columns < 92 ? [2, 18, 16, 3] : columns < 110 ? [2, 22, 20, 4] : [2, 26, 24, 6]
  const x = margin + listColumns + gutter
  const nestX = columns - margin - nestColumns
  const isTiny = columns < 48 || rows < 18
  const wide = (nestColumns > 0 ? nestX - gutter : columns - margin) - x
  const missingRows = view && isShort(view) ? 5 + gap : 2
  const screenRows = Math.max(6, Math.min(11, body - 15))
  const entryY = top + screenRows + gap

  return {
    list: { x: margin, y: top, columns: listColumns, rows: body - missingRows },
    nest: { x: nestX, y: top, columns: nestColumns, rows: nestColumns > 0 ? body : 0 },
    missing: { x: margin, y: pageRow - missingRows, columns: listColumns, rows: missingRows },
    screen: { x, y: top, columns: Math.min(46, wide), rows: screenRows },
    // A small window leaves it all but the last rows, for the part it shows and the keys.
    entry: isTiny ? { x: 0, y: 0, columns, rows: Math.max(4, rows - 4) } : { x, y: entryY, columns: wide, rows: pageRow - ACTION_ROWS - entryY },
    actions: { x, y: pageRow - ACTION_ROWS, columns: wide, rows: ACTION_ROWS },
    egg: { x: margin, y: rows - 2, columns: columns - margin * 2, rows: 1 },
    pageRow,
    isTiny,
  }
}

/** Rows from one name to the next: a short list has a blank row between. */
export const pitchOf = (count: number, rows: number) => (count * 2 - 1 <= rows ? 2 : 1)

/** What a kind the person has not met looks like: its outline, shaded inside, without eyes. */
function shadowOf(kind: Kind) {
  const strips = poseStrips(kind, { eye: SOLID, hat: 'none' })

  return strips.map((strip, row) => {
    const glyphs = [...strip.text]
    const isEdge = (glyph: string, i: number) =>
      i === 0 || i === glyphs.length - 1 || ((row === 0 || row === strips.length - 1) && glyph !== SOLID)

    return { ...strip, text: glyphs.map((glyph, i) => (isEdge(glyph, i) ? glyph : '░')).join('') }
  })
}

function drawPet(cells: Cells, view: DexView, kind: Kind, home: number, y: number) {
  const { save, memory, today, step } = view
  const pet = petOf(save, view.cursor)
  const isBirthday = memory !== undefined && birthdayOf(memory.born, today) > 0
  const look = pet && isBirthday ? { ...pet, hat: PARTY_HAT.id } : pet
  if (!look) return drawStrips(cells, shadowOf(kind), { x: home, y }, INK.dim)
  const sky = look.shiny ? skyInDex(view.ms) : undefined
  // The ghost steps out while the sky is lit, and the buddy makes way for it.
  const out = sky ? Math.min(1, sky.age / 500, (sky.total - sky.age) / 500) : 0
  const x = home + Math.round(out * Math.max(0, Math.min(SIDESTEP, cells.columns - home - SPRITE.columns - 1)))
  const style = petStyle(look, frontInDex(view.ms), { x, y })
  const centre = { x: x + (SPRITE.columns - 1) / 2, y: y + 2 }
  if (look.rarity === LEGENDARY) drawHalo(cells, view.ms, centre, false, false, style.sheen)
  const body = poseStrips(kind, look, step)
  if (out > 0) drawCompany(cells, body, { x, y }, { ghost: { strips: body, rest: poseStrips(kind, look), out, count: 1 } }, view.ms)
  drawStrips(cells, body, { x, y }, style)
  if (look.rarity === LEGENDARY) drawHalo(cells, view.ms, centre, true, false, style.sheen)
}

/** Where the pet rests: in the middle of a screen this wide. */
const restingAt = (columns: number) => Math.floor((columns - SPRITE.columns) / 2)

/** How far a move needs the pet to stand aside, since some roam far to the left. */
export function shiftFor(move: Move, { columns }: Area): number {
  const reach = Math.max(0, ...move.steps.map(step => -(step.x ?? 0)))

  return Math.max(0, Math.min(reach, columns - SPRITE.columns - 2) - restingAt(columns))
}

function drawScreen(cells: Cells, { x, y, columns, rows }: Area, view: DexView, kind: Kind) {
  const ground = rows - 1
  const scene = scenery(columns, rows, view.ms, ground, view.south, kind.set)
  const pet = petOf(view.save, view.cursor)
  const sky = pet?.shiny ? skyInDex(view.ms) : undefined
  if (sky) drawAurora(scene, sky.age, sky.total, 0, columns, Math.max(2, ground - SPRITE.rows))
  if (pet?.rarity === LEGENDARY) drawMeteorsInDex(scene, view.ms, ground, pet.shiny)
  drawPet(scene, view, kind, restingAt(columns) + (view.shift ?? 0), ground - SPRITE.rows)
  cells.paste(scene, x, y)
}

/** One page of the list; which one follows from the cursor. */
function drawList(cells: Cells, { x, y, columns, rows }: Area, pageRow: number, view: DexView) {
  const { save, cursor } = view
  const spots = listed(view)
  const page = Math.floor(Math.max(0, spots.indexOf(cursor)) / rows)
  const pitch = pitchOf(spots.length, rows)
  const start = isShort(view) ? 2 : columns >= 26 ? 7 : 6
  // All rows count their stars in the same way: one by one if every name leaves room for five, or else in a number.
  const longest = Math.max(0, ...spots.map(id => widthOf(petOf(save, id)?.name ?? '')))
  const hasRoom = start + longest + 1 + widthOf(spaced('★★★★★')) <= columns
  spots.slice(page * rows, (page + 1) * rows).forEach((id, row) => {
    const i = row * pitch
    const kind = kindOf(id)
    if (!kind) return
    const pet = petOf(save, id)
    const isHere = id === cursor
    if (isHere) cells.put(x, y + i, '>', ACCENT)
    if (!isShort(view)) cells.put(x + 2, y + i, numberOf(kind), isHere ? ACCENT : INK.dim)
    const style = { ...(pet ? petStyle(pet, frontInDex(view.ms), { x, y }) : INK.dim), bold: isHere }
    const stars = pet ? (hasRoom ? spaced(markOf(pet).repeat(pet.rarity + 1)) : `${pet.rarity + 1} ${markOf(pet)}`) : ''
    cells.put(x + start, y + i, pet?.name ?? '???', style, x + columns - widthOf(stars) - 1)
    cells.put(x + columns - widthOf(stars), y + i, stars, style)
  })
  const pages = Math.ceil(spots.length / rows)
  if (pages > 1) cells.put(x + 2, isShort(view) ? y + rows : pageRow, `page ${page + 1} of ${pages}`, INK.dim)
}

function drawMissing(cells: Cells, { x, y, columns, rows }: Area, save: PetSave) {
  if (rows < 5) return
  cells.put(x, y + 1, 'Still to find', INK.plain)
  for (const [i, set] of (['spring', 'winter'] as const).entries()) {
    const left = kinds.filter(kind => kind.set === set && petsOf(save, kind.id).length === 0).length
    cells.put(x + 2, y + 2 + i, SET_NAMES[set], INK.dim)
    cells.put(x + columns - widthOf(`${left}`), y + 2 + i, `${left}`, INK.dim)
  }
}

const shareOf = (save: PetSave) => (save.egg ? (isReady(save) ? 1 : Math.min(1, save.egg.warmth / warmthNeeded(save))) : 0)

/** What twinkles around a galaxy egg, from the middle of its top. */
const STARS = [[-6, 2, '✦'], [6, 3, '·'], [-7, 5, '·'], [6, 6, '✦']] as const

/** The egg as it cracks open, and how far it is, or how far the search for one is. Its buttons stand below. */
function drawNest(cells: Cells, { x, y, columns }: Area, { save }: DexView) {
  const middle = x + Math.floor(columns / 2)
  const centre = (text: string, row: number, style: Style = INK.dim) => cells.put(middle - Math.floor(widthOf(text) / 2), y + row, text, style)
  const { word, style } = EGG_LOOKS[save.egg?.glow ?? 0]
  centre(save.egg ? `${word || 'Your'} egg` : 'Next egg', 0, { ...INK.plain, bold: true })
  if (save.egg) {
    drawShell(cells, crackedShell(PANEL_SIZE, shareOf(save) * 0.6), middle, y + 6, style)
    if (save.egg.glow === 3) for (const [dx, dy, mark] of STARS) cells.put(middle + dx, y + dy, mark, style)
    centre(bar(shareOf(save), columns - 4), 8, INK.plain)
    centre(isReady(save) ? 'Ready to hatch' : `${save.egg.warmth} of ${warmthNeeded(save)} warmth`, 9, INK.plain)
  } else {
    centre('Empty nest', 4)
    centre(bar(save.search / FIND_ENOUGH, columns - 4), 8, INK.plain)
    centre(`${save.search} of ${FIND_ENOUGH} to find`, 9, INK.plain)
  }
  if (save.egg && !isReady(save) && warmthLeft(save) === 0) centre('Full for today', 10)
  else if (luckOf(save) > 1) centre(`Luck x${luckOf(save)}`, 10)
}
const nestButtonRow = (rows: number) => (rows >= 16 ? 12 : 11)

/** The egg in one row, where it has no section. */
function eggWords({ save }: DexView): string {
  const { word } = EGG_LOOKS[save.egg?.glow ?? 0]
  if (isReady(save)) return `${word || 'Your'} egg is ready`
  if (save.egg) return `${word || 'Egg'} ${bar(shareOf(save), 10)} ${save.egg.warmth}/${warmthNeeded(save)}`

  return `Find an egg ${bar(save.search / FIND_ENOUGH, 10)} ${save.search}/${FIND_ENOUGH}`
}

/** The buttons of a gift are a row lower than those of a buddy, where a blank row stays under them. */
const giftButtonsAt = ({ actions, pageRow, egg }: DexLayout) => actions.y + (egg.y - pageRow > 1 ? 1 : 0)
/** Where the gifts stand, above their buttons. */
export const giftsArea = (layout: DexLayout): Area => {
  const { list, actions } = layout

  return { x: list.x, y: list.y, columns: actions.x + actions.columns - list.x, rows: giftButtonsAt(layout) - list.y }
}

/** What a gift can do: something for a buddy, or something for the egg. */
function doesLine(gift: PetGift): string {
  const { stat, raise } = boostOf(gift)
  const tier = rarityOf(tierOf(gift.level)).name

  return `${capital(tier)}: +${raise} ${stat}, or ${gift.level} egg warmth`
}

/** The gifts, the newest first, and more about the picked one above its button. */
function drawGifts(cells: Cells, view: DexView, { x, y, columns, rows }: Area) {
  const { save, gift = 0, giftCount = save.gifts.length } = view
  const gifts = save.gifts.toReversed()
  if (gifts.length === 0) {
    const text = 'Pats, whispers and coding together make a buddy happy. A happy buddy brings you gifts, and each gift raises a stat or warms your egg.'
    ;['No gifts yet', '', ...wrapWords(text, Math.min(50, columns))].forEach((line, i) => cells.put(x, y + i, line, i === 0 ? { ...INK.plain, bold: true } : INK.dim))

    return
  }
  const { cards } = cardsOf({ x, y, columns, rows }, gifts.length, gift)
  for (const { spot, area } of cards) {
    const one = gifts[spot]
    if (one) drawCard(cells, area, one, spot === gift)
  }
  const picked = gifts[gift]
  const last = cards.at(-1)
  if (!picked || !last) return
  const width = Math.min(70, columns)
  const names = wrapWords(capital(picked.text), width).slice(0, 2)
  const foot = last.area.y + last.area.rows
  // With little room the day on the card has to do.
  const isAiry = y + rows - foot >= 7
  const short = wrapWords(`${doesLine(picked)}. From ${picked.from}.`, width)
  const facts = isAiry
    ? [doesLine(picked), `From ${picked.from} on ${picked.on}. Gift ${gift + 1} of ${giftCount}.`]
    : foot + names.length + short.length <= y + rows
      ? short
      : [doesLine(picked)]
  const gap = isAiry ? 1 : 0
  const room = y + rows - foot - gap * 2 - names.length - facts.length
  const about = picked.about ? wrapWords(picked.about, width).slice(0, Math.max(0, room)) : []
  const isLoose = room > about.length
  const under = foot + (isAiry || isLoose ? 1 : 0)
  names.forEach((line, i) => cells.put(x, under + i, line, { ...INK.plain, bold: true }))
  about.forEach((line, i) => cells.put(x, under + names.length + i, line, INK.plain))
  facts.forEach((line, i) => cells.put(x, under + names.length + about.length + gap + i, line, INK.dim))
}

function helpLines(save: PetSave): (readonly [head: string, text: string])[] {
  return [
    ['Eggs', `Work finds an egg at ${FIND_ENOUGH}, then warms it to ${warmthNeeded(save)}: a turn ${warmthOf(save, 'turn')}, a commit ${warmthOf(save, 'commit')}, fixed tests ${warmthOf(save, 'rescue')}. At most ${MOST_WARMTH} a day.`],
    ['Buddies', 'Pick one to have it beside your prompt. Click it there to pat it.'],
    ['Trade', 'Swap a buddy, for good, for warmth, or for an egg that is often special.'],
    ['Prestige', 'At friendship 10, move up a rarity.'],
    ['Merge', 'Two legendaries of one animal make a shiny.'],
    ['Gifts', 'A happy buddy brings them. Each raises a stat for good, or warms your egg.'],
    ['Talk', '/whisper and what you want to say.'],
    ['Keys', 'B, G, ? open tabs, 1 to 4 pages. PgUp, PgDn: list. N: next buddy.'],
  ]
}

function drawHelp(cells: Cells, { x, y, columns, rows }: Area, save: PetSave) {
  const width = Math.min(76, columns)
  const wrapped = helpLines(save).map(([head, text]) => [head, wrapWords(text, width - 10)] as const)
  const isAiry = wrapped.reduce((sum, [, lines]) => sum + lines.length + 1, 0) <= rows
  let row = y
  for (const [head, lines] of wrapped) {
    if (row >= y + rows) break
    cells.put(x, row, head, { ...INK.plain, bold: true })
    lines.slice(0, y + rows - row).forEach((line, i) => cells.put(x + 10, row + i, line, INK.plain))
    row += lines.length + (isAiry ? 1 : 0)
  }
}

/** What the person is asked to confirm, if anything. */
function questionOf({ save, asking }: DexView): string[] | undefined {
  if (!asking) return undefined
  const { id, name, rarity } = asking.pet
  if (asking.do === 'trade') {
    const gain = save.egg ? `${tradeWarmth(save)} warmth` : 'an egg'

    return [`Trade ${name} for ${gain}?`, `${name} leaves for good.`, `Friendship ${levelOf(bondOf(save, id).points)}, diary and`, 'memories go too.']
  }
  if (asking.do === 'prestige') return [`Prestige ${name}?`, `From ${rarityOf(rarity).name} to ${rarityOf(rarity + 1).name}.`, 'Friendship goes back to 1.', 'Diary and memories stay.']
  const twin = twinOf(save, id)

  return twin && [`Merge ${twin.name} into ${name}?`, `${name} turns shiny.`, `${twin.name} leaves for good,`, 'with its diary and memories.']
}

/** What can be done now with the shown buddy, or what a question can be answered with. */
function actionsOf(view: DexView, isWide = true): Action[] {
  const { save, cursor, asking, choosing, tab } = view
  if (asking) return [{ key: 'y', label: capital(asking.do) }, { key: 'n', label: asking.do === 'trade' ? 'Keep' : 'Back' }]
  if (choosing) return [{ key: 'return', label: 'Hatch' }, { key: 'b', label: 'Back' }]
  if (tab === 'help') return []
  if (tab === 'gifts') {
    const picked = save.gifts.toReversed()[view.gift ?? 0]
    const active = petOf(save, save.active)

    return picked
      ? [
          { key: 's', label: active ? `Give to ${active.name}` : 'Give to buddy', isOff: whyNoBoost(save, picked.n) !== undefined },
          { key: 'return', label: 'Warm the egg', isOff: whyNoGift(save, picked.n) !== undefined },
          { key: 'r', label: 'Redraw' },
        ]
      : []
  }
  const pet = petOf(save, cursor)
  if (!pet) return []

  return [
    pet.id === save.active ? { key: 'x', label: 'Send home' } : { key: 'return', label: 'Pick' },
    ...(isStarter(save, pet.id) ? [] : [{ key: 't', label: isWide ? 'Trade it in' : 'Trade', isOff: whyNoTrade(save, pet.id) !== undefined }]),
    ...(whyNoPrestige(save, pet.id) ? [] : [{ key: 'p', label: 'Prestige' }]),
    ...(whyNoMerge(save, pet.id) ? [] : [{ key: 'm', label: 'Merge' }]),
  ]
}

const tabActions = ({ tab = 'buddies', save, giftCount = save.gifts.length }: DexView): Action[] => [
  { key: 'b', label: 'Buddies', isOpen: tab === 'buddies' },
  { key: 'g', label: giftCount > 0 ? `Gifts ${giftCount}` : 'Gifts', isOpen: tab === 'gifts' },
  { key: '?', label: 'Help', isOpen: tab === 'help' },
]

/** Which page of the gifts is open, and the way to the next, where they need more than one. */
function pagerOf({ tab, save, message, gift = 0 }: DexView, layout: DexLayout): { text: string; x: number; y: number; buttons: Button[] } | undefined {
  const area = giftsArea(layout)
  const { page, pages } = cardsOf(area, save.gifts.length, gift)
  const isWide = layout.nest.rows > 0
  // Without a section of its own the egg takes the row, and the pager stands beside the hints, unless a message does.
  if (tab !== 'gifts' || pages < 2 || (!isWide && message)) return undefined
  const text = isWide ? `Page ${page + 1} of ${pages}` : `${page + 1}/${pages}`
  const next: Action = { key: 'n', label: 'Next page' }
  const x = area.x + area.columns - widthOf(text) - widthOf(next.label) - 6
  const y = layout.egg.y + (isWide ? 0 : 1)

  return { text, x, y, buttons: flow([next], { x: x + widthOf(text) + 2, y, columns: layout.egg.columns, rows: 1 }) }
}

/** Everything to press on the screen, for drawing and for the mouse. The tabs come first. */
export function buttonsOf(view: DexView, columns: number, rows: number): { tabs: Button[]; others: Button[] } {
  const layout = layoutOf(columns, rows, view)
  const { nest, missing, actions, entry, egg } = layout
  const { save, choosing, tab = 'buddies', isAll } = view
  if (layout.isTiny) return { tabs: [], others: [] }
  if (choosing) {
    const { spring } = eggAreas(columns, rows)

    return { tabs: [], others: flow(actionsOf(view), { x: Math.max(0, Math.floor((columns - 26) / 2)), y: Math.min(rows - 2, spring.y + 11), columns, rows: 1 }) }
  }
  const isWide = nest.rows > 0
  const tabs = flow(tabActions(view), { ...egg, y: 0 }, false)
  if (tab === 'help') return { tabs, others: [] }
  const isBuddies = tab === 'buddies'
  const area = isBuddies ? actions : { ...giftsArea(layout), y: giftButtonsAt(layout), rows: actions.rows }
  // The answers stand right under the question, away from the button that asked, so a double click cannot confirm.
  if (view.asking) return { tabs, others: flow(actionsOf(view), { ...entry, y: entry.y + QUESTION_ROWS + 1, rows: 1 }) }
  const first = flow(actionsOf(view, isWide), area)
  // One row of buttons keeps a blank row over it.
  const own = first.some(button => button.area.y > area.y) ? first : first.map(button => ({ ...button, area: { ...button.area, y: button.area.y + 1 } }))
  const eggAction: Action | undefined = isReady(save) ? { key: 'h', label: 'Hatch' } : isBuddies && save.egg && save.gifts.length > 0 ? { key: 'g', label: 'Use a gift' } : undefined
  const eggButton = !eggAction
    ? []
    : isWide
      ? centred(eggAction, { ...nest, y: nest.y + nestButtonRow(nest.rows), rows: 1 })
      : flow([eggAction], { ...egg, x: egg.x + widthOf(eggWords(view)) + 3, columns: egg.columns - widthOf(eggWords(view)) - 3 })
  const toggle = isBuddies && save.pets.length > 0 ? flow([{ key: 'a', label: isAll ? 'Only mine' : 'Show all' }], { ...missing, y: missing.y + missing.rows - 1, rows: 1 }) : []

  return { tabs, others: [...own, ...eggButton, ...toggle, ...(pagerOf(view, layout)?.buttons ?? [])] }
}

/** How to move about; what can be done stands on the buttons. */
function hintsOf(view: DexView): string {
  const { save, tab = 'buddies', choosing, cursor } = view
  if (choosing) return '← → choose an egg'
  if (view.asking || tab === 'help') return 'Esc close'
  if (tab === 'gifts') return save.gifts.length > 0 ? '← → choose    Esc close' : 'Esc close'

  return `↑↓ choose    ${petOf(save, cursor) ? '← → pages    ' : ''}Esc close`
}

/** The keys in words, for windows without room for buttons. */
function keysOf(view: DexView, columns: number): string[] {
  if (view.tab === 'help') return ['any key back']
  const all = [...actionsOf(view, false).filter(action => !action.isOff), ...(view.asking || view.choosing ? [] : [...((view.tab ?? 'buddies') === 'buddies' && petOf(view.save, view.cursor) ? [{ key: '← →', label: 'pages' }] : []), ...(isReady(view.save) ? [{ key: 'h', label: 'hatch' }] : []), { key: 'g', label: view.tab === 'gifts' ? 'back' : 'gifts' }, { key: '?', label: 'help' }])]

  const rows: string[] = []
  for (const { key, label } of all) {
    const words = `${key === 'return' ? 'Enter' : key.toUpperCase()} ${label.toLowerCase()}`
    const last = rows.at(-1)
    if (last !== undefined && widthOf(last) + 2 + widthOf(words) <= columns) rows[rows.length - 1] = `${last}  ${words}`
    else rows.push(words)
  }

  return rows
}

function giftLines(view: DexView): string[] {
  const { save, gift = 0, giftCount = save.gifts.length } = view
  const picked = save.gifts.toReversed()[gift]

  return [...(picked ? [`Gift ${gift + 1} of ${giftCount}`, ...wrapWords(capital(picked.text), 34), ...wrapWords(picked.about ?? '', 34).filter(Boolean), `From ${picked.from} on ${picked.on}.`, doesLine(picked)] : ['No gifts yet.']), eggWords(view)]
}

/** What still tells everything where there is no room for the rest. */
function drawTiny(cells: Cells, view: DexView, kind: Kind, entry: Area) {
  const { save, choosing } = view
  const question = questionOf(view)
  const pet = petOf(save, view.cursor)
  const isBuddies = !question && !choosing && (view.tab ?? 'buddies') === 'buddies'
  // The first page keeps the picture and names all keys; the others need the room for their text.
  const isPage = isBuddies && pet !== undefined && view.place.page > 0
  const foot = view.message ? wrapWords(view.message, cells.columns) : isPage ? ['← → pages  ? help'] : keysOf(view, cells.columns)
  const drawFoot = () => {
    cells.fill(0, cells.rows - foot.length, cells.columns, foot.length)
    foot.forEach((line, i) => cells.put(0, cells.rows - foot.length + i, line, INK.dim))
  }
  if (isPage) {
    drawEntry(cells, entry, view, kind)
    drawFoot()

    return
  }
  const lines = question
    ? question
    : choosing
      ? ['Which egg?', SET_NAMES[choosing]]
      : view.tab === 'help'
        ? helpLines(save).toReversed().flatMap(([, text]) => wrapWords(text, cells.columns))
        : view.tab === 'gifts'
          ? giftLines(view)
          : [`${numberOf(kind)} ${pet?.name ?? '???'}`, headOf(save, kind, view.cursor), `${foundCount(save)} of ${kinds.length} found`, eggWords(view)]
  const isRoomy = isBuddies && cells.rows >= SPRITE.rows + lines.length + foot.length
  if (isRoomy) drawPet(cells, view, kind, 0, 0)
  lines.slice(0, Math.max(1, cells.rows - foot.length)).forEach((line, i) => cells.put(0, (isRoomy ? SPRITE.rows : 0) + i, line, INK.plain))
  drawFoot()
}

export function drawDex(view: DexView, columns: number, rows: number): Cells {
  const { save } = view
  const layout = layoutOf(columns, rows, view)
  const { list, nest, missing, screen, entry, egg, pageRow, isTiny } = layout
  const cells = new Cells(columns, rows)
  const kind = kindOf(view.cursor)
  if (!kind) return cells
  if (isTiny) {
    drawTiny(cells, view, kind, entry)

    return cells
  }

  const found = columns < NEST_FROM ? `${foundCount(save)}/${kinds.length}` : `${foundCount(save)} of ${kinds.length} found`
  const { tabs, others } = buttonsOf(view, columns, rows)
  const pager = pagerOf(view, layout)
  const isOver = ({ area }: Button) => view.mouse !== undefined && holds(area, view.mouse.x, view.mouse.y)
  cells.put(egg.x + egg.columns - widthOf(found), 0, found, INK.dim)
  cells.put(egg.x, rows - 1, view.message ?? hintsOf(view), view.message ? { ...INK.plain, bold: true } : INK.dim)
  tabs.forEach(button => drawButton(cells, button, isOver(button), true))
  others.forEach(button => drawButton(cells, button, isOver(button)))
  if (view.choosing) {
    drawChoice(cells, save, view.choosing)

    return cells
  }
  if (view.tab === 'help') {
    drawHelp(cells, { ...egg, y: list.y, rows: rows - 1 - list.y }, save)

    return cells
  }
  if (nest.rows > 0) drawNest(cells, nest, view)
  else cells.put(egg.x, egg.y, eggWords(view), INK.plain)
  if (view.tab === 'gifts') {
    drawGifts(cells, view, giftsArea(layout))
    if (pager) cells.put(pager.x, pager.y, pager.text, INK.dim)

    return cells
  }
  drawList(cells, list, pageRow, view)
  drawMissing(cells, missing, save)
  drawScreen(cells, screen, view, kind)
  const question = questionOf(view)
  if (question) question.forEach((line, i) => cells.put(entry.x, entry.y + i, line, { ...INK.plain, bold: i === 0 }))
  else drawEntry(cells, entry, view, kind, pageRow)

  return cells
}
