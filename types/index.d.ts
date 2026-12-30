/** Kept as it is when this version cannot read it. */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue }

/** One hatched pet. `id` names its kind, which nobody owns twice. */
export type PetRecord = {
  id: string
  name: string
  /** 0 common to 4 legendary. */
  rarity: number
  shiny: boolean
  eye: string
  hat: string
  gender: 'boy' | 'girl'
  stats: number[]
}

/** `ready` is kept, so that an egg stays ready beside a buddy it needs more warmth for. `glow` hints at better odds: 1 is odd, 2 glows, 3 is a galaxy. */
export type PetEgg = { warmth: number; ready: boolean; glow?: 1 | 2 | 3 }

/** Friendship with one buddy; `earned`, `pats` and `whispers` count for `day` only. */
export type PetBond = { points: number; day: string; earned: number; pats: number; whispers: number }

/** Something a buddy brought. `n` tells it apart; `level` is the warmth it can give the egg. */
export type PetGift = {
  n: number
  text: string
  level: number
  from: string
  /** The day it was given. */
  on: string
  /** The stat it raises, as the model chose; `art` is its picture, `ink` a letter for the colour of each mark, and `about` a line on it. An older picture made of pixels has no `ink`: its `art` holds the letters. Missing until they are made. */
  stat?: string
  art?: string
  ink?: string
  about?: string
}

/** How happy a buddy is and how much it coded along, from 0 to 100. Never shown; only gifts depend on it. `northern` counts the fallen stars that wait to better a gift. */
export type PetMood = { joy: number; craft: number; day: string; northern?: number }

export type PetSave = {
  /** Counts writes, so a session can tell a newer copy from an older one. */
  rev: number
  pets: PetRecord[]
  /** The pet beside the prompt, or null to show none. */
  active: string | null
  egg: PetEgg | null
  /** How far the next egg is from being found, while there is none. */
  search: number
  /** Common buddies hatched since the last rare one, up to a few; each betters the next odds. */
  dry: number
  /** When a commit last counted in full, in ms. */
  commitAt?: number
  /** The same for fixed tests. */
  rescueAt?: number
  bonds: Record<string, PetBond>
  moods: Record<string, PetMood>
  gifts: PetGift[]
  /** The local date of the last change. */
  day: string
  /** The warmth the egg got on `day`, of the most a day can give. */
  warmed?: number
  /** Finished turns, and the local date of the last one. */
  turns: number
  turnDay: string
  /** The local date on which a caught aurora last warmed the egg. */
  wishDay?: string
  /** When an aurora was last caught, by any buddy, in ms. */
  skyAt?: number
  /** Entries this version cannot read, kept so that no write drops them. */
  strays: JsonValue[]
}

/** Something that happened, told apart from the last one by its number. `friend` is the pet that comes out to play. */
export type PetSignal = { n: number; when: 'typing' | 'error' | 'longTool' | 'levelUp' | 'birthday' | 'success' | 'star' | 'play'; friend?: string }

export type PetNews = { n: number; hatched?: string; merged?: string; trouble?: string }

/**
 * A line the buddy `petId` says, told apart from the last one by its number.
 * Without text it is still thinking of an answer. `turns` splits the text
 * where another buddy has a say in it.
 */
export type PetSpeech = { n: number; petId: string; text?: string; turns?: PetTurn[] }

/** Part of a line; `by` names another buddy whose words these are. */
export type PetTurn = { text: string; by?: string }

/** `score` runs from 1, a passing remark, to 10, central to the person. */
export type PetNote = { text: string; score: number }

/** A milestone, by its id, and the local date it was reached. */
export type PetDiaryLine = { id: string; on: string }

/** What one buddy remembers: counts the code keeps, and what whispers left. */
export type PetMemory = {
  /** The local date it hatched, or empty when that is not known. */
  born: string
  /** The name of the project folder it hatched in; for the dex only, never for the model. */
  place: string
  pats: number
  commits: number
  rescues: number
  days: number
  lastDay: string
  diary: PetDiaryLine[]
  /** What the model found worth keeping, a few at most. */
  notes: PetNote[]
  /** What the person asked to have kept for good, in their own words. */
  forever: string[]
}

declare module 'claude-code' {
  interface PluginState {
    buddydex: {
      save: Shaped<PetSave | null>
      signal: Shaped<PetSignal>
      news: Shaped<PetNews>
      speech: Shaped<PetSpeech | null>
      memories: Shaped<Record<string, PetMemory>>
      /** The pet whose entry the dex shows. */
      looking: string | null
      lastTestFailed: boolean
    }
  }
}
