import type { PetDiaryLine, PetMemory } from '../types'
import { rarityOf } from './catalog'
import { asRecord, listOf } from './read'

export const MOST_LINES = 60
const COMMITS = [1, 10, 50, 100, 500]
const RESCUES = [1, 10, 50]
const DAYS = [7, 30, 100, 365]
const LINE_ID = /^(?:hatched|pat|gift|golden|merged|(?:level|prestige|commits|rescues|days|birthday):\d{1,3})$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** The words of a line, made from its id, so that the store holds no free text. */
export function tellLine(id: string): string {
  const [what, n = ''] = id.split(':')
  const count = Number(n)
  if (what === 'hatched') return 'hatched from an egg'
  if (what === 'pat') return 'got a first pat'
  if (what === 'gift') return 'brought a first gift'
  if (what === 'golden') return 'found something golden'
  if (what === 'merged') return 'merged with a twin and turned shiny'
  if (what === 'level') return `became closer: friendship level ${n}`
  if (what === 'prestige') return `prestiged and became ${rarityOf(count).name}`
  if (what === 'commits') return count === 1 ? 'saw a first commit' : `saw commit number ${n}`
  if (what === 'rescues') return count === 1 ? 'saw failing tests turn green' : `saw test rescue number ${n}`
  if (what === 'days') return `${n} days together`

  return `birthday number ${n}`
}

/** Cuts a full diary: only birthdays can pile up, so the oldest of them go first. */
function trim(lines: PetDiaryLine[]): PetDiaryLine[] {
  let excess = lines.length - MOST_LINES

  const kept = lines.filter(({ id }) => !(excess > 0 && id.startsWith('birthday') && excess--))
  // Only a damaged diary is still too long here.
  return kept.length > MOST_LINES ? [...kept.slice(0, 1), ...kept.slice(1 - MOST_LINES)] : kept
}

/** Reads a stored diary: unknown and repeated lines go, a lost hatching line comes back. */
export function readDiary(raw: unknown, born: string): PetDiaryLine[] {
  const seen = new Set<string>()
  const lines = listOf(raw).flatMap((one): PetDiaryLine[] => {
    const { id, on } = asRecord(one)
    if (typeof id !== 'string' || typeof on !== 'string' || !LINE_ID.test(id) || !DATE.test(on) || seen.has(id)) return []
    seen.add(id)

    return [{ id, on }]
  })
  if (born && !seen.has('hatched')) lines.unshift({ id: 'hatched', on: born })

  return trim(lines)
}

export const hasLine = (memory: PetMemory, id: string) => memory.diary.some(line => line.id === id)

export function write(memory: PetMemory, ids: readonly string[], today: string): PetMemory {
  const fresh = ids.filter(id => !hasLine(memory, id))

  return fresh.length === 0 ? memory : { ...memory, diary: trim([...memory.diary, ...fresh.map(id => ({ id, on: today }))]) }
}

/** Writes every milestone reached and not yet written; what was written stays as it is. */
export function chronicle(memory: PetMemory, level: number, today: string): PetMemory {
  const passed = (name: string, marks: readonly number[], count: number) =>
    marks.filter(mark => count >= mark).map(mark => `${name}:${mark}`)
  const levels = Array.from({ length: level - 1 }, (_, i) => `level:${i + 2}`)
  const ids = [
    ...(memory.pats > 0 ? ['pat'] : []),
    ...passed('commits', COMMITS, memory.commits),
    ...passed('rescues', RESCUES, memory.rescues),
    ...passed('days', DAYS, memory.days),
    ...levels,
  ]

  return write(memory, ids, today)
}

/** Which birthday `today` is for a buddy born on `born`; 0 when it is none. */
export function birthdayOf(born: string, today: string): number {
  if (!DATE.test(born) || !DATE.test(today)) return 0
  const [year = 0, month = 0, day = 0] = today.split('-').map(Number)
  const isLeap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1
  const date = born.slice(5) === '02-29' && !isLeap ? '02-28' : born.slice(5)
  const years = year - Number(born.slice(0, 4))

  return years > 0 && date === `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` ? years : 0
}
