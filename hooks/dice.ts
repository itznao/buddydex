import type { PetRecord } from '../types'
import { EYES, PET_NAMES, STAT_NAMES } from './art'
import { hats, kindOf, kinds, RARITIES, type Season } from './catalog'

/** A number from 0 up to, not including, 1. */
export type Rng = () => number

export const pick = <T>(rng: Rng, from: readonly T[]): T => {
  const chosen = from[Math.floor(rng() * from.length)]
  if (chosen === undefined) throw new Error('nothing to pick from')

  return chosen
}

const GENDERS = ['boy', 'girl'] as const
/** The sign beside a name, and the word for a pet that is not named. */
export const SIGNS = { boy: '♂', girl: '♀' } as const
export const PRONOUNS = { boy: 'he', girl: 'she' } as const

/** For pets hatched before there were genders: always the same one for the same pet. */
export const genderOf = (id: string, name: string): PetRecord['gender'] =>
  [...(id + name)].reduce((sum, letter) => sum + (letter.codePointAt(0) ?? 0), 0) % 2 === 1 ? 'boy' : 'girl'

const between = (rng: Rng, low: number, high: number) => low + Math.floor(rng() * (high - low + 1))

/** With `luck` 2 everything but a common is twice as likely against one, and so on. */
export function rollRarity(rng: Rng, luck = 1): number {
  const shares = RARITIES.map(({ percent }, tier) => (tier === 0 ? percent : percent * luck))
  let left = rng() * shares.reduce((sum, share) => sum + share, 0)
  for (const [tier, share] of shares.entries()) {
    left -= share
    if (left < 0) return tier
  }

  return 0
}

// Three bands around the tier's floor that never touch, so one stat is
// always clearly best and another clearly worst.
function rollStats(rng: Rng, rarity: number): number[] {
  const floor = 8 + rarity * 11
  const order = STAT_NAMES.map((_, i) => i)
  const best = pick(rng, order)
  const worst = pick(rng, order.filter(i => i !== best))

  return order.map(i => {
    if (i === best) return between(rng, floor + 38, floor + 48)
    if (i === worst) return between(rng, floor - 7, floor)

    return between(rng, floor + 8, floor + 28)
  })
}

/** The kinds of the set that are not owned yet. */
export const unmet = (owned: readonly PetRecord[], set: Season) =>
  kinds.filter(k => k.set === set && !owned.some(p => kindOf(p.id) === k))

/** The kind's id, with a number for each further pet of it. */
function freshId(owned: readonly PetRecord[], kindId: string): string {
  let id = kindId
  for (let n = 2; owned.some(pet => pet.id === id); n++) id = `${kindId}.${n}`

  return id
}

/** Rolls a pet of the set; it can be of a kind already owned. */
export function rollPet(rng: Rng, owned: readonly PetRecord[], set: Season, luck = 1): PetRecord {
  const kind = pick(rng, kinds.filter(one => one.set === set))
  const rarity = rollRarity(rng, luck)
  const names = PET_NAMES.filter(name => !owned.some(p => p.name === name))

  return {
    id: freshId(owned, kind.id),
    name: pick(rng, names.length > 0 ? names : PET_NAMES),
    rarity,
    shiny: rng() < 0.01,
    eye: pick(rng, EYES[kind.set]),
    hat: rarity === 0 ? 'none' : pick(rng, hats[kind.set]).id,
    stats: rollStats(rng, rarity),
    gender: pick(rng, GENDERS),
  }
}
