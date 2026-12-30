import type { PetBond, PetSave } from '../types'
import { pick, type Rng } from './dice'
import { buddyIn, perkOf } from './perks'
import { asRecord, countOf, textOf } from './read'

export const MOST_LEVEL = 10
const MOST_A_DAY = 150
/** Pats and whispers that count in a day. */
const MOST_REPEATS = 5

export type Deed = 'turn' | 'commit' | 'rescue' | 'pat' | 'whisper'
const POINTS: Record<Deed, number> = { turn: 1, commit: 3, rescue: 3, pat: 1, whisper: 1 }
const FIRST_OF_DAY = 3

export const FRIEND_WORDS = [
  'new face',
  'familiar',
  'companion',
  'pal',
  'good pal',
  'friend',
  'good friend',
  'close friend',
  'best friend',
  'old friend',
]

/** The points at which a level begins. */
export const pointsFor = (level: number) => 10 * (level - 1) ** 2
export const levelOf = (points: number) => Math.min(MOST_LEVEL, 1 + Math.floor(Math.sqrt(points / 10)))

const NO_BOND: PetBond = { points: 0, day: '', earned: 0, pats: 0, whispers: 0 }
export const bondOf = (save: PetSave, petId: string | null): PetBond => save.bonds[petId ?? ''] ?? NO_BOND

export function readBond(raw: unknown): PetBond {
  const held = asRecord(raw)

  return {
    points: countOf(held.points),
    day: textOf(held.day),
    earned: countOf(held.earned),
    pats: countOf(held.pats),
    whispers: countOf(held.whispers),
  }
}

/** Counts one deed for the active buddy, on the day the save has been settled to. */
export function earn(save: PetSave, deed: Deed): PetSave {
  const id = buddyIn(save)?.id
  if (id === undefined) return save
  const held = bondOf(save, id)
  const isNewDay = held.day !== save.day
  const today = isNewDay ? { ...NO_BOND, points: held.points, day: save.day } : held
  const repeats = deed === 'pat' ? today.pats : deed === 'whisper' ? today.whispers : 0
  const most = MOST_REPEATS + (deed === 'pat' ? perkOf(save, 'claw') : 0)
  const first = FIRST_OF_DAY + perkOf(save, 'leaf')
  const worth = (isNewDay ? first : 0) + (repeats < most ? POINTS[deed] : 0)
  const points = Math.min(worth, MOST_A_DAY - today.earned)
  if (points <= 0) return save
  const bond = {
    ...today,
    points: today.points + points,
    earned: today.earned + points,
    pats: today.pats + (deed === 'pat' ? 1 : 0),
    whispers: today.whispers + (deed === 'whisper' ? 1 : 0),
  }

  return { ...save, bonds: { ...save.bonds, [id]: bond } }
}

/** An aurora that the shiny buddy with you caught: one other buddy, picked by chance, grows a point closer. */
export function shareAurora(save: PetSave, rng: Rng): PetSave {
  if (!buddyIn(save)?.shiny) return save
  // The closest friends have nothing left to gain.
  const others = save.pets.filter(({ id }) => id !== save.active && levelOf(bondOf(save, id).points) < MOST_LEVEL)
  if (others.length === 0) return save
  const { id } = pick(rng, others)
  const held = bondOf(save, id)

  // Its day stays as it is, so that it keeps the points for its own first act of it.
  return { ...save, bonds: { ...save.bonds, [id]: { ...held, points: held.points + 1 } } }
}
