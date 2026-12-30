// Brings along the buddies a person already hatched with Claude Code's own /buddy.
// Claude Code keeps no looks: each buddy is rolled anew from a seed, always in the
// same order. So the same rolls here give the same buddy.

import type { PetRecord } from '../types'
import { EYES, PET_NAMES, STAT_NAMES } from './art'
import { hats, kinds, type Season } from './catalog'
import { genderOf, pick, rollRarity, type Rng } from './dice'
import { asRecord } from './read'

/** Where Claude Code keeps its own buddies, in its config folder. It holds account ids, but no login. */
export const OFFICIAL_FILE = 'cc-plugin-buddy/buddies.json'
const WINTER_SALT = 'friend-2026-1201-11294'
/** The lowest value of an ordinary stat, by rarity. */
const STAT_FLOORS = [5, 15, 25, 35, 50] as const

/** mulberry32 */
export function seeded(seed: number): Rng {
  let state = seed | 0

  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 32-bit FNV-1a */
const hashOf = (text: string) => [...text].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619), 2166136261) >>> 0

/** The buddy of a seed. The order of the rolls is Claude Code's and must stay. */
export function officialPet(seed: number, set: Season): PetRecord {
  const rng = seeded(seed)
  const rarity = rollRarity(rng)
  const { id } = pick(rng, kinds.filter(kind => kind.set === set))
  const eye = pick(rng, EYES[set])
  const hat = rarity === 0 ? 'none' : pick(rng, hats[set]).id
  const shiny = rng() < 0.01
  const best = pick(rng, STAT_NAMES)
  let worst = pick(rng, STAT_NAMES)
  while (worst === best) worst = pick(rng, STAT_NAMES)
  const floor = STAT_FLOORS[rarity] ?? STAT_FLOORS[0]
  const upTo = (most: number) => Math.floor(rng() * most)
  const stats = STAT_NAMES.map(stat =>
    stat === best ? Math.min(100, floor + 50 + upTo(30)) : stat === worst ? Math.max(1, floor - 10 + upTo(15)) : floor + upTo(40),
  )
  // A spring buddy was named by a model, and that name is not in the file: it gets one of ours.
  const name = pick(rng, PET_NAMES)

  return { id, name, rarity, shiny, eye, hat, gender: genderOf(id, name), stats }
}

/** The buddies in Claude Code's file that were really hatched, the newest set first. Anything unreadable is none. */
export function officialPets(file: string): PetRecord[] {
  let accounts: Record<string, unknown>
  try {
    accounts = asRecord(asRecord(JSON.parse(file)).accounts)
  } catch {
    return []
  }
  const held = Object.entries(accounts).map(([account, raw]) => ({ account, hatches: asRecord(asRecord(raw).hatches), april: asRecord(asRecord(raw).april) }))
  const winter = held.filter(({ hatches }) => hatches['winter-2026']).map(({ account }) => officialPet(hashOf(account + WINTER_SALT), 'winter'))
  const spring = held.flatMap(({ hatches, april }) =>
    (april.hadCompanion === true || hatches['april-2026']) && typeof april.seed === 'number' ? [officialPet(april.seed, 'spring')] : [],
  )
  const all = [...winter, ...spring]

  return all.filter((pet, i) => all.findIndex(one => one.id === pet.id) === i)
}
