import type { PetMemory, PetRecord, PetSave } from '../types'
import { STAT_NAMES } from './art'
import { wrapWords } from './bubble'
import { LEGENDARY, rarityOf, SET_NAMES, typeOf, type Kind } from './catalog'
import type { Cells, Style } from './cells'
import { birthdayOf, tellLine } from './diary'
import { SIGNS } from './dice'
import { bondOf, FRIEND_WORDS, levelOf, MOST_LEVEL, pointsFor } from './friendship'
import { entriesOf, isTold, tallyOf } from './memory'
import { isStarter, petOf } from './nest'
import { bar, INK, widthOf, type Area } from './panel'
import { petStyle } from './pose'
import { frontInDex } from './shine'
import { LEGENDARY_PERK, perkLine, SHINY_PERK } from './perks'

export const PAGES = ['Profile', 'Stats', 'Memory', 'Diary'] as const

/** The open page of an entry, and which part of it where it is too long for one. */
export type Place = { page: number; part: number }
type Line = readonly (readonly [text: string, style: Style])[]

export const numberOf = (kind: Kind) => String(kind.no).padStart(3, '0')

const line = (text: string, style: Style = INK.plain): Line => [[text, style]]
/** Wraps a text; `mark` stands before its first row, and the rows line up behind it. */
const folded = (text: string, columns: number, style: Style = INK.plain, mark = ''): Line[] =>
  wrapWords(text, Math.max(4, columns - widthOf(mark))).map((row, i) => [
    [i === 0 ? mark : ' '.repeat(widthOf(mark)), INK.dim],
    [row, style],
  ])

/** One line that says what an animal is. */
export function headOf(save: PetSave, kind: Kind, id: string): string {
  const pet = petOf(save, id)

  return pet ? `${pet.shiny ? 'shiny ' : ''}${rarityOf(pet.rarity).name} ${kind.kind}, ${typeOf(kind)?.name}` : 'Not found yet'
}

/** Pages are made of paragraphs, which stay whole where a page is cut into parts. */
function profileOf(kind: Kind, { save, cursor, memory, today }: EntryView, columns: number): Line[][] {
  const { points } = bondOf(save, cursor)
  const level = levelOf(points)
  // A place is a folder's name, or a story that brings its own first word.
  const place = memory?.place ? `${isTold(memory.place) ? '' : ' in'} ${memory.place}` : ''

  return [
    ...(setFits(headOf(save, kind, cursor), columns) ? [] : [[line(SET_NAMES[kind.set])]]),
    ...(memory && birthdayOf(memory.born, today) > 0 ? [[line('Birthday today!', { ...INK.plain, bold: true })]] : []),
    folded(`Friendship ${level} of ${MOST_LEVEL}, ${FRIEND_WORDS[level - 1]}`, columns),
    ...(level < MOST_LEVEL ? [folded(`${pointsFor(level + 1) - points} points to the next level`, columns, INK.dim)] : []),
    ...(memory?.born ? [folded(`Found ${memory.born}${place}`, columns, INK.dim)] : []),
  ]
}

function statsOf(kind: Kind, pet: PetRecord, { memory }: EntryView, columns: number): Line[][] {
  const best = Math.max(...pet.stats)
  const length = Math.max(3, Math.min(20, columns - 14))
  const rows = STAT_NAMES.map((stat, i): Line => {
    const value = pet.stats[i] ?? 0
    const ink: Style = value === best ? { ...INK.plain, bold: true } : INK.dim

    return [[stat.padEnd(10), ink], [bar(value / 100, length), ink], [String(value).padStart(4), ink]]
  })
  const perk = perkLine(typeOf(kind)?.name ?? '', pet.shiny)
  const counts = memory ? tallyOf({ ...memory, born: '' }).join(', ') : ''

  return [
    rows,
    ...(perk ? [folded(perk, columns)] : []),
    ...(pet.rarity === LEGENDARY ? [folded(LEGENDARY_PERK, columns)] : []),
    ...(pet.shiny ? [folded(SHINY_PERK, columns)] : []),
    ...(counts ? [folded(counts, columns, INK.dim)] : []),
  ]
}

function memoryOf({ memory }: EntryView, columns: number): Line[][] {
  const kept = (memory ? entriesOf(memory) : []).map(({ text, isForever }) =>
    isForever ? folded(`Forever: ${text}`, columns, INK.plain, '· ') : folded(text, columns, INK.plain, '· '),
  )
  const hint = folded('Use /whisper to tell it more, or to forget.', columns, INK.dim)

  return [...(kept.length > 0 ? kept : [[line('Nothing you told it yet.')]]), hint]
}

const diaryOf = ({ memory }: EntryView, columns: number): Line[][] =>
  memory && memory.diary.length > 0
    ? memory.diary.map(({ id, on }) => folded(`${on} ${tellLine(id)}`, columns, INK.plain, '· '))
    : [[line('Nothing written yet.')]]

/** `cursor` is the pet that is shown, or the kind where none was found. */
export type EntryView = { save: PetSave; cursor: string; today: string; memory?: PetMemory; place: Place; ms?: number }

/** Rows from the name to the first line of a page; blank rows stand around the page names where there is room. */
const headRows = (rows: number) => (rows >= 8 ? 5 : 3)
/** Whether the season still fits behind the line that says what an animal is. */
const setFits = (head: string, columns: number) => widthOf(head) + 2 + 11 <= columns

/** Where the page names stand, for drawing and clicks. */
export function tabsOf({ x, y, columns, rows }: Area): Area[] {
  const gap = columns < 32 ? 1 : 3
  let at = x

  return PAGES.map(name => {
    const tab = { x: at, y: y + headRows(rows) - (rows >= 8 ? 2 : 1), columns: name.length, rows: 1 }
    at += name.length + gap

    return tab
  })
}

/** The open page, cut into parts that fit. */
function partsOf({ columns, rows }: Area, view: EntryView, kind: Kind): Line[][] {
  const pet = petOf(view.save, view.cursor)
  if (!pet) return [folded(`Look for it in a ${SET_NAMES[kind.set]} egg.`, columns)]
  const pages = [() => profileOf(kind, view, columns), () => statsOf(kind, pet, view, columns), () => memoryOf(view, columns), () => diaryOf(view, columns)]
  const room = Math.max(1, rows - headRows(rows))
  let part: Line[] = []
  const parts = [part]
  const turn = () => parts.push((part = []))
  for (const paragraph of pages[view.place.page]?.() ?? []) {
    if (part.length > 0 && paragraph.length <= room && part.length + paragraph.length > room) turn()
    for (const one of paragraph) {
      if (part.length === room) turn()
      part.push(one)
    }
  }

  return parts
}

export const countParts = (area: Area, view: EntryView, kind: Kind) => partsOf(area, view, kind).length

export function drawEntry(cells: Cells, area: Area, view: EntryView, kind: Kind, partRow = area.y + area.rows): void {
  const { x, y, columns } = area
  const { save, place, cursor } = view
  const pet = petOf(save, cursor)
  const parts = partsOf(area, view, kind)
  const part = Math.min(place.part, parts.length - 1)
  const write = (segments: Line, row: number) => {
    let at = x
    for (const [text, style] of segments) {
      cells.put(at, y + row, text, style, x + columns)
      at += widthOf(text)
    }
  }
  const badges = [...(save.active === cursor ? ['with you'] : []), ...(isStarter(save, cursor) ? ['starter'] : [])].join(', ')
  const head = headOf(save, kind, cursor)
  write([[pet ? `${pet.name} ${SIGNS[pet.gender]}` : '???', { ...(pet ? petStyle(pet, frontInDex(view.ms ?? 0), { x, y }) : INK.plain), bold: true }], [badges && `  ${badges}`, INK.dim]], 0)
  write([[head, INK.plain], [pet && setFits(head, columns) ? `  ${SET_NAMES[kind.set]}` : '', INK.dim]], 1)
  if (pet) {
    tabsOf(area).forEach((tab, i) => {
      const isOpen = i === place.page
      cells.put(tab.x, tab.y, PAGES[i] ?? '', isOpen ? { ...INK.plain, bold: true, underline: true } : INK.dim)
    })
  }
  parts[part]?.forEach((segments, row) => write(segments, (pet ? headRows(area.rows) : 3) + row))
  if (parts.length > 1) cells.put(x, partRow, `part ${part + 1} of ${parts.length}, → for more`, INK.dim, x + columns)
}
