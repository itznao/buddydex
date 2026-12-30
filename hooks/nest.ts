import type { JsonValue } from 'claude-code'
import type { PetEgg, PetRecord, PetSave } from '../types'
import { EYES, PET_NAMES, STAT_NAMES } from './art'
import { hats, kindOf, LEGENDARY, RARITIES, type Season } from './catalog'
import { boostOf } from './cards'
import { genderOf, rollPet, type Rng } from './dice'
import { bondOf, earn, levelOf, MOST_LEVEL, readBond, shareAurora, type Deed } from './friendship'
import { delight, readGifts, readMood, stir } from './gifts'
import { buddyIn, perkOf } from './perks'
import { asRecord, listOf, textOf } from './read'

const WARM_ENOUGH = 25
/** What finds an egg for an empty nest, counted like warmth. */
export const FIND_ENOUGH = 15
export const MOST_STAT = 100
/** The most warmth a day can give, so that no egg is hatched in one sitting. */
export const MOST_WARMTH = 25

/** How much likelier than a common the better rarities get, by the look of an egg. */
const GLOW_LUCK = [1, 2, 4, 10] as const
const DRY_LUCK = 0.25
const MOST_DRY = 8
/** What the egg and a run of commons do for the odds; 1 is no luck. */
export const luckOf = (save: PetSave) => GLOW_LUCK[save.egg?.glow ?? 0] + save.dry * DRY_LUCK

/** How many of a hundred eggs are a galaxy, glow or are odd. Those from a trade are the better ones, and only they can be a galaxy. */
const GLOWS = { found: [0, 5, 20], traded: [4, 16, 35] } as const
function glowOf(rng: Rng, from: keyof typeof GLOWS): Pick<PetEgg, 'glow'> {
  const roll = rng() * 100
  const [galaxy, glowing, odd] = GLOWS[from]

  return roll < galaxy ? { glow: 3 } : roll < galaxy + glowing ? { glow: 2 } : roll < galaxy + glowing + odd ? { glow: 1 } : {}
}

/** For this long after a commit or fixed tests that counted, the same again is worth nothing. */
const REST_MS = 5 * 60_000
const LAST = { commit: 'commitAt', rescue: 'rescueAt' } as const
const isTooSoon = (last = -Infinity, now: number) => now >= last && now - last < REST_MS

const newEgg = (save: PetSave): PetEgg => ({ warmth: perkOf(save, 'rock'), ready: false })

/** What a deed gives the egg, or the search for one, before the extras of a turn. */
export function warmthOf(save: PetSave, deed: Deed): number {
  if (deed === 'commit') return 5 + perkOf(save, 'water')
  if (deed === 'rescue') return 5 + perkOf(save, 'ice')

  return deed === 'turn' ? 1 : 0
}

function countTurn(save: PetSave, isLong: boolean): { save: PetSave; extra: number } {
  const counted = { ...save, turns: save.turns + 1, turnDay: save.day }
  const extra =
    (counted.turns % 5 === 0 ? perkOf(save, 'fire') : 0) + (save.turnDay !== save.day ? perkOf(save, 'wind') : 0) + (isLong ? perkOf(save, 'metal') : 0)

  return { save: counted, extra }
}

/** Counts what was done, for the friendship and for the egg. */
export function live(save: PetSave, deed: Deed, now: number, rng: Rng, isLong = false): PetSave {
  const gain = (one: PetSave, points: number) => (one.egg ? warm(one, points) : seek(one, points, rng))
  if (deed === 'commit' || deed === 'rescue') {
    if (isTooSoon(save[LAST[deed]], now)) return save
    save = { ...save, [LAST[deed]]: now }
  }
  const closer = stir(earn(save, deed), deed)
  const { save: counted, extra } = deed === 'turn' ? countTurn(closer, isLong) : { save: closer, extra: 0 }

  return gain(counted, warmthOf(counted, deed) + extra)
}

export const isReady = (save: PetSave) => save.egg?.ready === true
/** All pets of a kind. */
export const petsOf = (save: PetSave, kindId: string) => save.pets.filter(pet => kindOf(pet.id)?.id === kindId)
export const petOf = (save: PetSave, id: string | null) => save.pets.find(p => p.id === id)

export function localDay(ms: number): string {
  const d = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')

  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

export function localTime(ms: number): string {
  const d = new Date(ms)

  return [d.getHours(), d.getMinutes()].map(n => String(n).padStart(2, '0')).join(':')
}

/** Turns to a new day. Only the very first egg comes by itself. */
export function settle(save: PetSave, today: string): PetSave {
  const now = save.day === today ? save : { ...save, day: today, warmed: undefined }

  return now.egg || now.pets.length > 0 ? now : { ...now, egg: { warmth: WARM_ENOUGH, ready: true } }
}

/** Looks for an egg for the empty nest. One that is found is cold. */
function seek(save: PetSave, points: number, rng: Rng): PetSave {
  if (save.egg || points <= 0) return save
  const search = save.search + points

  return search < FIND_ENOUGH ? { ...save, search } : { ...save, search: 0, egg: { ...newEgg(save), ...glowOf(rng, 'found') } }
}

/** The warmth an egg needs: less, the better the friend that sits beside it. */
export const warmthNeeded = (save: PetSave) =>
  buddyIn(save) ? WARM_ENOUGH + 1 - levelOf(bondOf(save, save.active).points) : WARM_ENOUGH

/** Marks an egg ready once it has the warmth it needs at this moment. */
function ripen(save: PetSave): PetSave {
  if (!save.egg || save.egg.ready || save.egg.warmth < warmthNeeded(save)) return save

  return { ...save, egg: { ...save.egg, ready: true } }
}

/** The warmth the egg can still get today. */
export const warmthLeft = (save: PetSave) => Math.max(0, MOST_WARMTH - (save.warmed ?? 0))

/** Whether today still has room for all of this warmth that the egg can use. */
const fitsToday = (save: PetSave, points: number) => !save.egg || Math.min(points, warmthNeeded(save) - save.egg.warmth) <= warmthLeft(save)

export function warm(save: PetSave, points: number): PetSave {
  if (!save.egg || isReady(save)) return save
  // Warmth is never taken away, also when a new buddy needs less than there is.
  const warmth = Math.max(save.egg.warmth, Math.min(warmthNeeded(save), save.egg.warmth + Math.min(points, warmthLeft(save))))

  return ripen(warmth === save.egg.warmth ? save : { ...save, warmed: (save.warmed ?? 0) + warmth - save.egg.warmth, egg: { ...save.egg, warmth } })
}

export function hatch(save: PetSave, set: Season, rng: Rng): PetSave {
  if (!save.egg || !isReady(save)) return save
  const pet = rollPet(rng, save.pets, set, luckOf(save))
  const isFirst = save.pets.length === 0
  // An uncommon one neither adds to the luck nor uses it up.
  const dry = pet.rarity === 0 ? Math.min(MOST_DRY, save.dry + 1) : pet.rarity === 1 ? save.dry : 0

  return { ...save, pets: [...save.pets, pet], active: isFirst ? pet.id : save.active, egg: null, dry }
}

/** The first buddy; it can never be traded, so it stays the first in the save. */
export const isStarter = (save: PetSave, id: string) => save.pets[0]?.id === id

/** The collection once a buddy has gone; the last one found takes its place beside the prompt. */
function leftBy(save: PetSave, id: string): PetSave {
  const left = without(save, id)

  return { ...left, active: save.active === id ? (left.pets.at(-1)?.id ?? null) : save.active }
}

/** Why a pet cannot be traded now, or undefined when it can. */
export function whyNoTrade(save: PetSave, id: string): string | undefined {
  if (isReady(save)) return 'Your egg is ready already. Hatch it first.'
  if (!petOf(save, id)) return 'Pick a pet of yours to trade.'
  if (isStarter(save, id)) return 'Your starter stays with you for good.'
  if (!fitsToday(leftBy(save, id), tradeWarmth(save))) return 'Your egg is too warm for a trade today. Try tomorrow.'

  return undefined
}

/** The warmth a trade gives: a third of what an egg needs, and none to an egg it brings. The buddy active at that moment gives its perk, also when it is the one that leaves. */
export const tradeWarmth = (save: PetSave) => (save.egg ? Math.round(warmthNeeded(save) / 3) : 0) + perkOf(save, 'spirit')

/** The collection without a buddy, its friendship and its mood. */
function without(save: PetSave, id: string): PetSave {
  const { [id]: _bond, ...bonds } = save.bonds
  const { [id]: _mood, ...moods } = save.moods

  return { ...save, pets: save.pets.filter(pet => pet.id !== id), bonds, moods }
}

/** Gives a buddy away for good, which warms the egg, or brings one to an empty nest. */
export function trade(save: PetSave, id: string, rng: Rng): PetSave {
  if (whyNoTrade(save, id)) return save

  return warm({ ...leftBy(save, id), search: 0, egg: save.egg ?? { ...newEgg(save), ...glowOf(rng, 'traded') } }, tradeWarmth(save))
}

/** Why a pet cannot prestige now, or undefined when it can. */
export function whyNoPrestige(save: PetSave, id: string): string | undefined {
  const pet = petOf(save, id)
  if (!pet) return 'You have not found this one yet.'
  if (pet.rarity >= LEGENDARY) return `${pet.name} is legendary already, the top rarity.`
  if (levelOf(bondOf(save, id).points) < MOST_LEVEL) return `${pet.name} can prestige at friendship level ${MOST_LEVEL}.`

  return undefined
}

/** Starts the friendship over, for the next rarity. */
export function prestige(save: PetSave, id: string): PetSave {
  if (whyNoPrestige(save, id)) return save
  const pets = save.pets.map(pet => (pet.id === id ? { ...pet, rarity: pet.rarity + 1 } : pet))

  // What was earned today still counts towards the most a day can give.
  return { ...save, pets, bonds: { ...save.bonds, [id]: { ...bondOf(save, id), points: 0 } } }
}

/** The pet that would go into this one: another legendary of its kind, but never the starter or a shiny one. */
export function twinOf(save: PetSave, id: string): PetRecord | undefined {
  return petsOf(save, kindOf(id)?.id ?? '').find(pet => pet.id !== id && pet.rarity >= LEGENDARY && !pet.shiny && !isStarter(save, pet.id))
}

/** Why nothing can be merged into a pet now, or undefined when it can. */
export function whyNoMerge(save: PetSave, id: string): string | undefined {
  const pet = petOf(save, id)
  if (!pet) return 'You have not found this one yet.'
  if (pet.shiny) return `${pet.name} is shiny already.`
  if (pet.rarity < LEGENDARY) return 'Merging takes two legendary buddies of one animal.'
  if (twinOf(save, id)) return undefined

  const others = petsOf(save, kindOf(id)?.id ?? '').filter(one => one.id !== id && one.rarity >= LEGENDARY)
  if (others.some(one => one.shiny)) return 'A shiny buddy is never merged away.'

  return others.length > 0 ? 'Your starter cannot be merged away. Merge from its page.' : 'Merging takes a second legendary of this animal.'
}

/** Puts the twin into a pet, which turns shiny. */
export function merge(save: PetSave, id: string): PetSave {
  const twin = twinOf(save, id)
  if (!twin || whyNoMerge(save, id)) return save
  const left = without(save, twin.id)

  return { ...left, pets: left.pets.map(pet => (pet.id === id ? { ...pet, shiny: true } : pet)), active: save.active === twin.id ? id : save.active }
}

const WISH_WARMTH = 3

/** The first aurora of a day that a shiny buddy catches also warms the egg; without an egg to warm the wish waits. */
export function wish(save: PetSave): PetSave {
  if (!buddyIn(save)?.shiny || !save.egg || isReady(save) || save.wishDay === save.day) return save

  return { ...warm(save, WISH_WARMTH), wishDay: save.day }
}

/** A little less than the time between two auroras, so that one that comes by itself always counts. */
const SKY_REST_MS = 270_000
/** How long until an aurora counts again, for all buddies and windows together. */
export function skyRest(save: PetSave, now: number): number {
  const since = now - (save.skyAt ?? -Infinity)

  // A clock set back must not keep the sky dark until it catches up.
  return since >= 0 && since < SKY_REST_MS ? SKY_REST_MS - since : 0
}

/** What the shiny buddy that is out gets for a caught aurora; nothing too soon after the last one. */
export function catchAurora(save: PetSave, now: number, rng: Rng): PetSave {
  if (!buddyIn(save)?.shiny || skyRest(save, now) > 0) return save

  return { ...wish(delight(shareAurora(save, rng))), skyAt: now }
}

/** Why this gift cannot warm the egg now, if so. */
export function whyNoGift(save: PetSave, n: number): string | undefined {
  const gift = save.gifts.find(one => one.n === n)
  if (!gift) return 'That gift is gone.'
  if (!save.egg) return 'There is no egg to warm. Keep it for the next one.'
  if (isReady(save)) return 'Your egg is warm enough. Hatch it first.'

  return fitsToday(save, gift.level) ? undefined : 'Your egg is too warm for this gift today. Keep it for tomorrow.'
}

/** Warms the egg with a gift, which is used up. */
export function useGift(save: PetSave, n: number): PetSave {
  const gift = save.gifts.find(one => one.n === n)
  if (!gift || whyNoGift(save, n)) return save

  return { ...warm(save, gift.level), gifts: save.gifts.filter(one => one !== gift) }
}

/** Why the buddy that is out cannot have this gift, if so. */
export function whyNoBoost(save: PetSave, n: number): string | undefined {
  const pet = buddyIn(save)
  const gift = save.gifts.find(one => one.n === n)
  if (!gift) return 'That gift is gone.'
  if (!pet) return 'Pick a buddy first, to give it to.'
  const { at, stat } = boostOf(gift)

  return (pet.stats[at] ?? 0) >= MOST_STAT ? `${pet.name} has all the ${stat} there is.` : undefined
}

/** Gives a gift to the buddy that is out: one of its stats rises for good. `shown` is the stat the person saw, which the model may have changed since. */
export function boost(save: PetSave, n: number, shown?: string): PetSave {
  const gift = save.gifts.find(one => one.n === n)
  if (!gift) return save
  const { at, raise } = boostOf(shown ? { ...gift, stat: shown } : gift)
  const value = buddyIn(save)?.stats[at]
  if (value === undefined || value >= MOST_STAT) return save
  const raised = (pet: PetRecord) => ({ ...pet, stats: pet.stats.map((value, i) => (i === at ? Math.min(MOST_STAT, value + raise) : value)) })

  return { ...save, pets: save.pets.map(pet => (pet.id === save.active ? raised(pet) : pet)), gifts: save.gifts.filter(one => one !== gift) }
}

/** The golden find: the egg is ready at once. */
export function gild(save: PetSave): PetSave {
  const egg = save.egg ? { ...save.egg, ready: true } : { warmth: WARM_ENOUGH, ready: true }

  return { ...save, egg, search: 0 }
}

/** Gives a person without buddies those they bring along; the first of them is their starter. */
export function adopt(save: PetSave, pets: readonly PetRecord[]): PetSave {
  const [first] = pets

  return save.pets.length > 0 || !first ? save : { ...save, pets: [...pets], active: first.id }
}

export function choose(save: PetSave, id: string | null): PetSave {
  if (save.active === id || (id !== null && !petOf(save, id))) return save

  return ripen({ ...save, active: id })
}

const whole = (v: unknown, low: number, high: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(high, Math.max(low, Math.round(v))) : fallback

const count = (v: unknown) => whole(v, 0, Number.MAX_SAFE_INTEGER, 0)

function readPet(entry: unknown): PetRecord | undefined {
  const raw = asRecord(entry)
  const kind = kindOf(textOf(raw.id))
  if (!kind) return undefined
  const stats = listOf(raw.stats)
  const name = textOf(raw.name).trim().slice(0, 12) || (PET_NAMES[0] ?? 'Pet')

  return {
    id: textOf(raw.id),
    name,
    rarity: whole(raw.rarity, 0, RARITIES.length - 1, 0),
    shiny: raw.shiny === true,
    eye: EYES[kind.set].find(eye => eye === raw.eye) ?? EYES[kind.set][0] ?? '·',
    hat: hats[kind.set].find(hat => hat.id === raw.hat)?.id ?? 'none',
    gender: raw.gender === 'boy' || raw.gender === 'girl' ? raw.gender : genderOf(textOf(raw.id), name),
    stats: STAT_NAMES.map((_, i) => whole(stats[i], 1, MOST_STAT, 50)),
  }
}

function readEgg(raw: unknown): PetEgg | null {
  if (raw === null || raw === undefined) return null
  const egg = asRecord(raw)
  const warmth = whole(egg.warmth, 0, WARM_ENOUGH, 0)

  return { warmth, ready: egg.ready === true || warmth === WARM_ENOUGH, ...((egg.glow === 1 || egg.glow === 2 || egg.glow === 3) && { glow: egg.glow }) }
}

/**
 * Reads what the store holds, mending what it can. Null means it is not a
 * save this version understands, and must not be written over.
 */
export function readSave(raw: unknown): PetSave | null {
  const held = asRecord(raw)
  if (raw !== undefined && !Array.isArray(held.pets)) return null
  const pets: PetRecord[] = []
  // What came from the store is JSON.
  const strays: JsonValue[] = []
  // An older version may have set aside a pet that this one can read.
  for (const entry of [...((held.pets ?? []) as JsonValue[]), ...(listOf(held.strays) as JsonValue[])]) {
    const pet = readPet(entry)
    if (pet && !pets.some(p => p.id === pet.id)) pets.push(pet)
    else strays.push(entry)
  }
  /** What is kept for each pet, without what belongs to none. */
  const perPet = <T>(kept: unknown, read: (one: unknown) => T): Record<string, T> => {
    const all = asRecord(kept)

    return Object.fromEntries(pets.flatMap(({ id }) => (all[id] ? [[id, read(all[id])]] : [])))
  }
  const times = (['commitAt', 'rescueAt', 'skyAt'] as const).flatMap(name => (count(held[name]) > 0 ? [[name, count(held[name])] as const] : []))
  const active = held.active === null ? null : (pets.find(p => p.id === held.active) ?? pets[0])?.id

  return {
    rev: count(held.rev),
    pets,
    active: active ?? null,
    egg: readEgg(held.egg),
    search: whole(held.search, 0, FIND_ENOUGH - 1, 0),
    dry: whole(held.dry, 0, MOST_DRY, 0),
    ...Object.fromEntries(times),
    ...(count(held.warmed) > 0 && { warmed: count(held.warmed) }),
    bonds: perPet(held.bonds, readBond),
    moods: perPet(held.moods, readMood),
    gifts: readGifts(held.gifts),
    day: textOf(held.day),
    turns: count(held.turns),
    turnDay: textOf(held.turnDay),
    ...(textOf(held.wishDay) && { wishDay: textOf(held.wishDay) }),
    strays,
  }
}
