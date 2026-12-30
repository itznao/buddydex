import type { PetMemory, PetNote } from '../types'
import { readDiary } from './diary'
import { asRecord, countOf, listOf, textOf } from './read'
import { plain } from './voice'
import { rewrite, type Shelf } from './vault'

const MOST_NOTES = 10
const NOTE_LIMIT = 80
const MOST_FOREVER = 20
const FOREVER_LIMIT = 160
const PLAIN_SCORE = 3
/** The least a note counts when the person asked for it. */
export const ASKED_SCORE = 7

/** Folders of the person's own that everyone has, told in words. */
const KNOWN_PLACES: Record<string, string> = {
  desktop: 'on the desktop',
  documents: 'among the documents',
  downloads: 'under a pile of downloads',
  pictures: 'behind a picture',
  music: 'humming along to the music',
  videos: 'on a film set',
  movies: 'on a film set',
}

/** Where an egg hatched, in words, or else the name of the folder. */
export function placeOf(root: string): string {
  const parts = root.split(/[\\/]/).filter(Boolean)
  if (parts.length === 0) return ''
  if (parts.length === 1 && /^[a-z]:$/i.test(parts[0] ?? '')) return `at the root of drive ${parts[0]?.[0]?.toUpperCase()}`
  const home = parts.findIndex(part => /^(?:users|home)$/i.test(part))
  const isOwn = home === 0 || (home === 1 && /^[a-z]:$/i.test(parts[0] ?? ''))
  const inside = isOwn ? parts.slice(home + 2).filter(part => !/^onedrive/i.test(part)) : undefined
  if (inside?.length === 0 && parts.length > home + 1) return 'at home'
  const known = inside?.length === 1 ? KNOWN_PLACES[inside[0]?.toLowerCase() ?? ''] : undefined

  return known ?? parts.at(-1) ?? ''
}

/** The place and the local time; a long folder name is cut, so that the time stays. */
export const placeAndTime = (root: string, time: string) =>
  [[...placeOf(root)].slice(0, 45).join(''), `at ${time}`].filter(Boolean).join(', ')

/** Whether a place is told in words, and needs no "in" before it. */
export const isTold = (place: string) => /^(?:at|while) /.test(place) || Object.values(KNOWN_PLACES).some(known => place.startsWith(known))

export const blankMemory = (born = '', place = ''): PetMemory => ({
  born,
  place,
  pats: 0,
  commits: 0,
  rescues: 0,
  days: 0,
  lastDay: '',
  diary: born ? [{ id: 'hatched', on: born }] : [],
  notes: [],
  forever: [],
})
export const memoryKey = (petId: string) => `memory:${petId}`

/** Reads an importance from what a model wrote or a store held. */
export function scoreOf(raw: unknown): number {
  const written = typeof raw === 'number' ? raw : Number(/-?\d+(?:\.\d+)?/.exec(String(raw))?.[0] ?? NaN)

  return Number.isFinite(written) ? Math.min(10, Math.max(1, Math.round(written))) : PLAIN_SCORE
}

/** Reads one buddy's memory, keeping whatever part of it is sound. */
export function readMemory(raw: unknown): PetMemory {
  const held = asRecord(raw)
  const notes = listOf(held.notes).flatMap((raw): PetNote[] => {
    const { text = raw, score } = asRecord(raw)
    const words = textOf(text).slice(0, NOTE_LIMIT)

    return words ? [{ text: words, score: scoreOf(score) }] : []
  })

  const born = textOf(held.born)

  return {
    born,
    place: textOf(held.place).slice(0, 60),
    diary: readDiary(held.diary, born),
    pats: countOf(held.pats),
    commits: countOf(held.commits),
    rescues: countOf(held.rescues),
    days: countOf(held.days),
    lastDay: textOf(held.lastDay),
    notes: notes.slice(-MOST_NOTES),
    // Never cut to a number: only the person takes one of these out. Some were saved as `{ text }`.
    forever: listOf(held.forever).map(one => textOf(typeof one === 'string' ? one : asRecord(one).text)).filter(Boolean),
  }
}

/** Changes the newest copy of a buddy's memory; undefined when the store is out of reach. */
export const remember = (shelf: Shelf, petId: string, change: (memory: PetMemory) => PetMemory) =>
  rewrite<PetMemory>(shelf, memoryKey(petId), raw => {
    const memory = change(readMemory(raw))

    return { answer: memory, write: memory }
  })

/** Counts today among the days together, once. */
export const spendDay = (memory: PetMemory, today: string): PetMemory =>
  memory.lastDay === today ? memory : { ...memory, days: memory.days + 1, lastDay: today }

const SECRET: readonly RegExp[] = [
  // Keys: long runs, or shorter ones that mix letters and digits.
  /[\w+/=-]{24,}|\b(?=\w*\d)(?=\w*[a-z])\w{12,}\b|\b(?:sk|pk|ghp|gho|xox[a-z]|akia)[-_]?\w{6,}/i,
  /\b(?:pass(?:word|code|phrase)|secret|token|api[ -]?key|credentials?|pin(?: code| number)|ssn|passport|iban)\b/i,
]

const PRIVATE: readonly RegExp[] = [
  ...SECRET,
  /\S+@\S+/,
  /\bhttps?:|\bwww\.|\b[\w-]+\.(?:com|net|org|io|dev|app|co|ai)\b/i,
  // Paths: C:\x, ~/x, /x/y, a/b/c, a/b.c; "and/or" is none.
  /\b[a-z]:[\\/]|(?:^|\s)(?:~|\.{1,2})?\/[\w.]|\w\/[\w-]+\/|\w\/[\w-]*\.\w|\w\\\w/i,
  // Phone, card and account numbers.
  /(?:\d[\s().-]*){7,}/,
  /\b\d+\w?\s+(?:\w+\s+){1,2}(?:street|st|road|rd|avenue|ave|lane|drive|boulevard)\b|\blives? (?:at|on)\b|\bhome address\b/i,
  /\b(?:diagnos\w*|medication|medicine|therap(?:y|ist)|depress\w*|anxiety|cancer|pregnan\w*|disorder|disease|illness|surgery|hiv|adhd|autis\w*)\b/i,
  /\b(?:salary|debt|mortgage|loan|bank|income|bankrupt\w*|credit card)\b|[$€£]\s?\d/i,
  /\b(?:religio\w*|politic\w*|sexual\w*|immigration|criminal|arrest\w*)\b/i,
]

/** A note fit to keep, or nothing. The prompt asks for no private notes; this makes sure. */
export function cleanNote(text: string): string | undefined {
  const note = plain(text)
  const isFit = note !== '' && [...note].length <= NOTE_LIMIT && !PRIVATE.some(pattern => pattern.test(note))

  return isFit ? note : undefined
}

/** A note in the person's own words, cut to size; nothing when it looks private. */
export function askedNote(words: string): PetNote | undefined {
  const text = plain(words)
  if (!text || PRIVATE.some(pattern => pattern.test(text))) return undefined
  const isLong = [...text].length > NOTE_LIMIT

  return { text: isLong ? [...text].slice(0, NOTE_LIMIT).join('').replace(/\s+\S*$/, '') : text, score: ASKED_SCORE }
}

const FILLER = new Set(
  'a an the is are was to of and or in on at for it its that this they their them person very really i im me my you your we our about can could would please like likes love loves have has do does not dont forget remember remembering stop anymore again forever'.split(' '),
)

/** The words of a text that say what it is about, plurals taken off. */
const topicsOf = (text: string) => {
  const words = text.toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) ?? []

  return new Set(words.filter(word => !FILLER.has(word)).map(word => (word.length > 3 ? word.replace(/s$/, '') : word)))
}

function overlap(a: string, b: string): { shared: number; all: number } {
  const [one, two] = [topicsOf(a), topicsOf(b)]
  const shared = [...one].filter(word => two.has(word)).length

  return { shared, all: one.size + two.size - shared }
}

function isAlike(a: string, b: string): boolean {
  const { shared, all } = overlap(a, b)

  return all === 0 ? a === b : shared / all >= 0.6
}

/**
 * Keeps a note by its score. One like an old note updates it and keeps the
 * higher score; into a full list it goes only in place of the lowest score,
 * the oldest of those, and only if it is no lower itself or was asked for.
 */
export function addNote(memory: PetMemory, note: PetNote, isAsked = false): PetMemory {
  if (memory.forever.some(text => isAlike(text, note.text))) return memory
  const twin = memory.notes.find(old => isAlike(old.text, note.text))
  if (twin) {
    const merged = { text: note.text, score: Math.max(twin.score, note.score) }

    return { ...memory, notes: memory.notes.map(old => (old === twin ? merged : old)) }
  }
  if (memory.notes.length < MOST_NOTES) return { ...memory, notes: [...memory.notes, note] }
  const lowest = Math.min(...memory.notes.map(old => old.score))
  if (note.score < lowest && !isAsked) return memory
  const out = memory.notes.findIndex(old => old.score === lowest)

  return { ...memory, notes: [...memory.notes.filter((_, i) => i !== out), note] }
}

/** Why these words cannot be kept for good, or undefined when they can. */
export function whyNotForever(memory: PetMemory, text: string): string | undefined {
  if (!text) return 'Tell me what to remember forever, all in one whisper.'
  if (SECRET.some(pattern => pattern.test(text))) return 'That looks like a password or key, so I did not keep it.'
  if ([...text].length > FOREVER_LIMIT) return `That is too long to keep. Say it in ${FOREVER_LIMIT} characters.`
  if (memory.forever.includes(text) || memory.forever.length < MOST_FOREVER) return undefined

  return `I hold ${MOST_FOREVER} forever memories, and that is the most. Ask me to forget one first.`
}

export const keepForever = (memory: PetMemory, text: string): PetMemory =>
  memory.forever.includes(text) || whyNotForever(memory, text)
    ? memory
    // A note that says the same has done its work.
    : { ...memory, notes: memory.notes.filter(note => !isAlike(note.text, text)), forever: [...memory.forever, text] }

export type Entry = { text: string; isForever: boolean }

/** Everything a person may name to be forgotten: the forever ones first, then the notes. */
export const entriesOf = ({ forever, notes }: PetMemory): Entry[] => [
  ...forever.map(text => ({ text, isForever: true })),
  ...notes.map(({ text }) => ({ text, isForever: false })),
]

export type Removed = Pick<PetMemory, 'notes' | 'forever'>

/** Takes out these entries, and answers what went, for an undo. */
export function takeOut(memory: PetMemory, entries: readonly Entry[]): { memory: PetMemory; removed: Removed } {
  const isGone = (text: string, isForever: boolean) => entries.some(entry => entry.text === text && entry.isForever === isForever)
  const notes = memory.notes.filter(note => !isGone(note.text, false))
  const forever = memory.forever.filter(text => !isGone(text, true))
  const removed = {
    notes: memory.notes.filter(note => isGone(note.text, false)),
    forever: memory.forever.filter(text => isGone(text, true)),
  }

  return { memory: { ...memory, notes, forever }, removed }
}

export const putBack = (memory: PetMemory, { notes, forever }: Removed): PetMemory => {
  const lost = forever.filter(text => !memory.forever.includes(text))

  return { ...notes.reduce((held, note) => addNote(held, note, true), memory), forever: [...memory.forever, ...lost] }
}

/** The entries that share a telling word with what was said. */
export const matching = (memory: PetMemory, said: string) => entriesOf(memory).filter(({ text }) => overlap(text, said).shared > 0)

/** The counts in words, for the dex and the prompt. */
export const tallyOf = ({ born, days, pats, commits, rescues }: PetMemory): string[] => [
  ...(born ? [`hatched ${born}`] : []),
  `${days} ${days === 1 ? 'day' : 'days'} together`,
  `${pats} ${pats === 1 ? 'pat' : 'pats'}`,
  `${commits} ${commits === 1 ? 'commit' : 'commits'} seen`,
  `${rescues} test ${rescues === 1 ? 'rescue' : 'rescues'}`,
]
