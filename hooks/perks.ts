import type { PetRecord, PetSave } from '../types'
import { kindOf, typeOf } from './catalog'

/** What each type adds, in warmth, friendship or pats. */
const EXTRA = { rock: 3, fire: 1, water: 2, ice: 2, wind: 3, leaf: 2, spirit: 5, metal: 2, claw: 5 } as const
type Type = keyof typeof EXTRA

/** The extra of a type; that of a shiny buddy is half as much again, rounded up. */
const extraOf = (type: Type, isShiny: boolean) => (isShiny ? Math.ceil(EXTRA[type] * 1.5) : EXTRA[type])

const TELLS: Record<Type, (extra: number) => string> = {
  rock: extra => `New eggs start with ${extra} warmth.`,
  fire: extra => `Every fifth turn warms the egg ${extra} more.`,
  water: extra => `A commit warms the egg ${extra} more.`,
  ice: extra => `Fixed tests warm the egg ${extra} more.`,
  wind: extra => `The first turn of a day warms the egg ${extra} more.`,
  leaf: extra => `The first act of a day gives ${extra} more friendship.`,
  spirit: extra => `A trade gives ${extra} warmth more.`,
  metal: extra => `A turn over 5 minutes warms the egg ${extra} more.`,
  claw: extra => `${extra} more pats a day count.`,
}

/** What a type is good for, as the dex tells it. */
export const perkLine = (type: string, isShiny: boolean): string | undefined =>
  type in TELLS ? TELLS[type as Type](extraOf(type as Type, isShiny)) + (isShiny ? ' Shiny makes that stronger.' : '') : undefined

/** What a shiny buddy can do besides. */
export const SHINY_PERK = 'Shiny: pat it under an aurora. It gets happier, and another buddy grows 1 friendship closer. The first of a day warms the egg 3.'
/** What a legendary buddy can do besides. */
export const LEGENDARY_PERK = 'Legendary: very rarely a pat brings down a star, and its next gift is epic or legendary.'

/** The buddy beside the prompt, if one is. */
export const buddyIn = (save: PetSave): PetRecord | undefined => save.pets.find(pet => pet.id === save.active)

/** What the buddy beside the prompt adds, if it is of this type; only its perk counts. */
export function perkOf(save: PetSave, type: Type): number {
  const pet = buddyIn(save)
  const kind = pet && kindOf(pet.id)

  return kind && typeOf(kind)?.name === type ? extraOf(type, pet.shiny) : 0
}
