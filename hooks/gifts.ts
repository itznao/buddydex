import type { PetGift, PetMood, PetSave } from '../types'
import { STAT_NAMES } from './art'
import { LEGENDARY } from './catalog'
import { isPicture, type Picture } from './cards'
import type { Rng } from './dice'
import type { Deed } from './friendship'
import { buddyIn } from './perks'
import { asRecord, countOf, listOf, textOf } from './read'

const MOST = 100
/** From here on, in both, a buddy may bring something. */
const CONTENT = 50
/** What bringing a gift takes out of a mood, so that the next one is earned again. */
const SPENT = 35
const MOST_GIFT_LEVEL = 10
export const GIFT_LIMIT = 60

const LIFTS: Record<Deed, { joy: number; craft: number }> = {
  pat: { joy: 1, craft: 0 },
  whisper: { joy: 8, craft: 0 },
  turn: { joy: 0, craft: 4 },
  commit: { joy: 0, craft: 12 },
  rescue: { joy: 0, craft: 12 },
}

const NO_MOOD: PetMood = { joy: 0, craft: 0, day: '' }
const moodOf = (save: PetSave): PetMood => save.moods[save.active ?? ''] ?? NO_MOOD
const withMood = (save: PetSave, mood: PetMood): PetSave => (save.active === null ? save : { ...save, moods: { ...save.moods, [save.active]: mood } })
const clamp = (value: number) => Math.max(0, Math.min(MOST, value))

/** Lifts the active buddy's mood by a deed; a night halves what was left of it. */
export function stir(save: PetSave, deed: Deed): PetSave {
  if (!buddyIn(save)) return save
  const held = moodOf(save)
  const keeps = held.day === save.day ? 1 : 0.5
  const mood = {
    ...held,
    joy: clamp(Math.floor(held.joy * keeps) + LIFTS[deed].joy),
    craft: clamp(Math.floor(held.craft * keeps) + LIFTS[deed].craft),
    day: save.day,
  }
  if (mood.joy === held.joy && mood.craft === held.craft && mood.day === held.day) return save

  return withMood(save, mood)
}

const AURORA_LIFT = { joy: 50, craft: 25 }

/** An aurora that was caught lifts the mood of the shiny buddy under it. */
export function delight(save: PetSave): PetSave {
  if (!buddyIn(save)?.shiny) return save
  const held = moodOf(save)

  return withMood(save, { ...held, joy: clamp(held.joy + AURORA_LIFT.joy), craft: clamp(held.craft + AURORA_LIFT.craft) })
}

const STAR_CHANCE = 1 / 1_000

/** A pat that may bring down a star beside a legendary buddy: the next gift it brings is then a great one. */
export function dropStar(save: PetSave, rng: Rng): PetSave {
  if (buddyIn(save)?.rarity !== LEGENDARY || rng() >= STAR_CHANCE) return save
  const held = moodOf(save)

  return withMood(save, { ...held, northern: (held.northern ?? 0) + 1 })
}

/** The level of a gift: any, the high ones less often, or an epic or legendary one after a star. */
const levelFor = (save: PetSave, rng: Rng) =>
  moodOf(save).northern ? (rng() < 0.25 ? MOST_GIFT_LEVEL : MOST_GIFT_LEVEL - 1) : 1 + Math.floor(rng() ** 2 * MOST_GIFT_LEVEL)

type Found = { isGolden: boolean; level: number }

/** How cheerful the active buddy is, from 0 to 1, or undefined while it has nothing to give. */
function cheerOf(save: PetSave): number | undefined {
  const { joy, craft } = moodOf(save)

  return joy < CONTENT || craft < CONTENT ? undefined : (joy + craft - CONTENT * 2) / (MOST * 2 - CONTENT * 2)
}

export const canGive = (save: PetSave) => cheerOf(save) !== undefined

/** What a gift turns out to be, or undefined when it is not the time for one. */
export function rollFind(save: PetSave, rng: Rng): Found | undefined {
  const cheer = cheerOf(save)

  // As rare as a legendary in a middling mood, and up to five times that. An egg that is ready has no use for one.
  return cheer === undefined ? undefined : { isGolden: save.egg?.ready !== true && rng() < 0.01 + 0.04 * cheer, level: levelFor(save, rng) }
}

/** Whether a buddy without a model to decide for it gives something after a turn. */
export const isGiving = (save: PetSave, rng: Rng) => rng() < 0.1 + 0.2 * (cheerOf(save) ?? -1)

export function spendMood(save: PetSave): PetSave {
  const held = moodOf(save)

  return withMood(save, { ...held, joy: clamp(held.joy - SPENT), craft: clamp(held.craft - SPENT) })
}

/** Takes away the star that made the gift just brought a great one. */
export function spendStar(save: PetSave): PetSave {
  const { northern = 0, ...mood } = moodOf(save)
  if (northern === 0) return save

  return withMood(save, northern > 1 ? { ...mood, northern: northern - 1 } : mood)
}

export function addGift(save: PetSave, gift: Omit<PetGift, 'n'>): PetSave {
  const n = 1 + save.gifts.reduce((most, one) => Math.max(most, one.n), 0)

  return { ...save, gifts: [...save.gifts, { n, ...gift }] }
}

/** Hangs a picture on its gift. The number of a used gift is given again, so the name must fit too. An old picture gives way only to one that was asked for. */
export function addPicture(save: PetSave, { n, text, art }: Pick<PetGift, 'n' | 'text' | 'art'>, picture: Picture): PetSave {
  const isIt = (gift: PetGift) => gift.n === n && gift.text === text && gift.art === art

  return save.gifts.some(isIt) ? { ...save, gifts: save.gifts.map(({ ink, ...gift }) => (isIt(gift) ? { ...gift, ...picture, ...(gift.stat ? { stat: gift.stat } : {}) } : ink ? { ...gift, ink } : gift)) } : save
}

export function readGifts(raw: unknown): PetGift[] {
  const seen = new Set<number>()

  return listOf(raw).flatMap((one): PetGift[] => {
    const { n, text, level, from, on, art, ink, about, stat } = asRecord(one)
    const picture = isPicture(textOf(art), textOf(ink)) ? { art: textOf(art), ...(ink ? { ink: textOf(ink) } : {}), about: textOf(about).slice(0, 110) } : {}
    const raised = STAT_NAMES.find(name => name === stat)
    const gift = { n: countOf(n), text: textOf(text).slice(0, GIFT_LIMIT), level: Math.min(MOST_GIFT_LEVEL, Math.max(1, countOf(level))), from: textOf(from).slice(0, 12), on: textOf(on).slice(0, 10), ...picture, ...(raised ? { stat: raised } : {}) }
    if (!gift.text || seen.has(gift.n)) return []
    seen.add(gift.n)

    return [gift]
  })
}

export function readMood(raw: unknown): PetMood {
  const { joy, craft, day, northern } = asRecord(raw)

  return { joy: clamp(countOf(joy)), craft: clamp(countOf(craft)), day: textOf(day), ...(countOf(northern) > 0 && { northern: countOf(northern) }) }
}

/** For when no model can be asked. */
export const PLAIN_GIFTS = [
  'a very smooth pebble', 'a button with five holes', 'half a biscuit', 'a leaf shaped like a hand', 'a jar of quiet',
  'the lost semicolon', 'a tiny paper boat', 'a key that fits nothing', 'a snowflake in a matchbox', 'some string, slightly magic',
] as const
