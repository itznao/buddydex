import { HATS, KINDS, MOVES } from './art'

type Item = {
  rows: string[]
  side: 'left' | 'right' | 'head'
  x?: number
  y?: number
  color?: string
}

export type Step = {
  ms: number
  rows?: string[]
  pose?: number
  eyes?: string
  x?: number
  y?: number
  headX?: number
  hatOff?: boolean
  item?: Item
}

type Occasion = 'idle' | 'typing' | 'afk' | 'longTool' | 'error' | 'pet' | 'streak' | 'hatch'

export type Move = {
  id: string
  when: Occasion
  odds: number
  restMs: number
  steps: Step[]
  /** Holds its last step until something ends it. */
  stays?: boolean
}

export type Season = 'winter' | 'spring'
/** The sets in the order their eggs stand, with the names people read. */
export const SET_NAMES: Record<Season, string> = { spring: 'Spring 2026', winter: 'Winter 2026' }
export const SETS = Object.keys(SET_NAMES) as Season[]

export type Kind = {
  id: string
  /** Its fixed place in the dex, from 1. */
  no: number
  kind: string
  set: Season
  face: string
  poses: string[][]
  headX?: number
  hatY?: number
  tricks: Move[]
}

export type Hat = { id: string; odd: string; even?: string; color?: string }

// Both sets have a penguin, so the name alone does not identify a kind.
export const kinds: readonly Kind[] = (KINDS as unknown as Kind[]).map((k, i) => ({
  ...k,
  no: i + 1,
  id: `${k.set}/${k.kind}`,
  tricks: k.tricks ?? [],
}))

/** Worn on birthdays in place of any other hat; never rolled. */
export const PARTY_HAT: Hat = { id: 'party', odd: '_/*\\_', even: '_/**\\_', color: 'autoAccept' }

export const moves = MOVES as unknown as readonly Move[]
export const hats = HATS as unknown as Record<Season, readonly Hat[]>

const byId = new Map(kinds.map(k => [k.id, k]))
/** The kind of a pet, by its id; a second pet of a kind has a number after it, as in `winter/yak.2`. */
export const kindOf = (id: string): Kind | undefined => byId.get(id.replace(/\.\d+$/, ''))

export const movesFor = (when: Occasion): Move[] => moves.filter(m => m.when === when)

export const RARITIES = [
  { name: 'common', percent: 60, color: 'inactive' },
  { name: 'uncommon', percent: 25, color: 'success' },
  { name: 'rare', percent: 10, color: 'permission' },
  { name: 'epic', percent: 4, color: 'autoAccept' },
  { name: 'legendary', percent: 1, color: 'warning' },
] as const

type PetType = { name: string; mark: string; voice: string; kinds: readonly string[] }

/** Each kind belongs to one type; a penguin's depends on its set, so it goes by id. */
export const TYPES: readonly PetType[] = [
  { name: 'rock', mark: '◆', voice: 'steady, blunt, of few words, unimpressed', kinds: ['mountain goat', 'pebble', 'mammoth', 'turtle'] },
  { name: 'fire', mark: '▲', voice: 'eager, hot-headed, with big feelings', kinds: ['kettle', 'cuppa', 'dragon'] },
  { name: 'water', mark: '≈', voice: 'easy-going, drifting between thoughts', kinds: ['seal pup', 'otter', 'duck', 'octopus', 'axolotl', 'capybara', 'spring/penguin'] },
  { name: 'ice', mark: '*', voice: 'cool, polite, a little formal', kinds: ['arctic hare', 'arctic fox', 'polar bear', 'winter/penguin', 'snowman', 'snowball', 'igloo'] },
  { name: 'wind', mark: '~', voice: 'restless, gossipy, always just passing', kinds: ['snowy owl', 'robin', 'snow goose', 'goose', 'owl'] },
  { name: 'leaf', mark: '♣', voice: 'gentle, slow, noticing small things', kinds: ['moose', 'squirrel', 'cactus', 'mushroom', 'rabbit', 'snail'] },
  { name: 'spirit', mark: '◌', voice: 'odd, dreamy, hinting at secrets', kinds: ['yeti', 'ghost', 'blob'] },
  { name: 'metal', mark: '■', voice: 'literal, exact, reporting like a machine', kinds: ['radiator', 'snow globe', 'robot'] },
  { name: 'claw', mark: '»', voice: 'bold, playful, a bit of a show-off', kinds: ['stoat', 'lynx', 'husky', 'yak', 'cat', 'chonk'] },
]

export const typeOf = (kind: Kind): PetType | undefined => TYPES.find(type => type.kinds.includes(kind.id) || type.kinds.includes(kind.kind))

export const LEGENDARY = 4
export const rarityOf = (rarity: number) => RARITIES[rarity] ?? RARITIES[0]

export const SPRITE = { columns: 12, rows: 5 } as const
