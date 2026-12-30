import { atom, read, update } from 'claude-code'
import type { EngineInterface, JsonValue } from 'claude-code'
import type { PetMemory, PetNews, PetRecord, PetSave, PetSignal, PetTurn } from '../types'
import { memoryKey, readMemory, remember } from './memory'
import { birthdayOf, chronicle, hasLine, write } from './diary'
import type { Rng } from './dice'
import { bondOf, levelOf, type Deed } from './friendship'
import { live, localDay, petOf } from './nest'
import type { Mind } from './talk'
import { amend, type Shelf } from './vault'

export type Dollar = EngineInterface

// Functions that take $ are declarations: the engine follows $ into nothing else.
export function shelfOf($: Dollar): Shelf {
  return {
    get: (key, options) => $.store.get(key, options),
    set: (key, value, options) => $.store.set(key, value as JsonValue, options),
  }
}

const saved = atom({ plugin: 'buddydex', key: 'save' } as const, null, { shape: 'save-1' })
const signal = atom({ plugin: 'buddydex', key: 'signal' } as const, { n: 0, when: 'typing' }, { shape: 'signal-1' })
const news = atom({ plugin: 'buddydex', key: 'news' } as const, { n: 0 }, { shape: 'news-1' })
const speech = atom({ plugin: 'buddydex', key: 'speech' } as const, null, { shape: 'speech-1' })
const memories = atom({ plugin: 'buddydex', key: 'memories' } as const, {}, { shape: 'memories-1' })
const looking = atom({ plugin: 'buddydex', key: 'looking' } as const, null)
const lastTestFailed = atom({ plugin: 'buddydex', key: 'lastTestFailed' } as const, false)

// The engine lets a file read only atoms of its own, so others ask here.
export async function savedNow($: Dollar): Promise<PetSave | null> {
  return read($, saved)
}

/** Turns the dex to a pet, and brings its memory. */
export async function lookAt($: Dollar, petId: string): Promise<void> {
  const save = await read($, saved)
  if (!save || !petOf(save, petId)) return
  await recall($, petId)
  await update($, looking, () => petId)
}

/** The memory of the pet that the dex shows. */
export async function pastShown($: Dollar): Promise<{ id: string; memory: PetMemory } | null> {
  const id = await read($, looking)
  const memory = id === null ? undefined : (await read($, memories))[id]

  return id !== null && memory ? { id, memory } : null
}

export async function shown($: Dollar) {
  return { signal: await read($, signal), speech: await read($, speech), news: await read($, news), memories: await read($, memories) }
}

/** Notes how the last test run went, and answers whether the one before had failed. */
export async function noteTests($: Dollar, hasFailed: boolean): Promise<boolean> {
  const before = await read($, lastTestFailed)
  await update($, lastTestFailed, () => hasFailed)

  return before
}

export async function today($: Dollar): Promise<string> {
  return localDay(await $.clock.now())
}

/** Applies a change to the collection and shows this session the result. */
export async function change($: Dollar, alter?: (save: PetSave) => PetSave) {
  const outcome = await amend(shelfOf($), await today($), alter)
  if (outcome.status === 'ok') {
    // Two changes can finish out of order; the older must not win.
    await update($, saved, held => (held && held.rev > outcome.save.rev ? held : outcome.save))
  }

  return outcome
}

/** Reads a buddy's memory from the store and shows it to this session. */
export async function recall($: Dollar, petId: string): Promise<PetMemory> {
  const memory = readMemory(await $.store.get(memoryKey(petId)))
  await update($, memories, held => ({ ...held, [petId]: memory }))

  return memory
}

async function levelWith($: Dollar, petId: string): Promise<number> {
  const save = await read($, saved)

  return save ? levelOf(bondOf(save, petId).points) : 1
}

export async function mindOf($: Dollar, pet: PetRecord): Promise<Mind> {
  return { pet, memory: await recall($, pet.id), level: await levelWith($, pet.id) }
}

/**
 * Counts what the person and the active buddy did together. Answers the buddy if that made them closer friends.
 */
export async function befriend(
  $: Dollar,
  deeds: readonly Deed[],
  rng: Rng,
  isLong = false,
): Promise<PetRecord | undefined> {
  let closer: PetRecord | undefined
  const now = await $.clock.now()
  const outcome = await change($, save => {
    const after = deeds.reduce((held, deed) => live(held, deed, now, rng, isLong), save)
    const levelIn = (one: PetSave) => levelOf(bondOf(one, one.active).points)
    closer = levelIn(after) > levelIn(save) ? petOf(after, after.active) : undefined

    return after
  })
  if (outcome.status !== 'ok' || !closer) return undefined
  await nudge($, 'levelUp')
  await impress($, closer.id)

  return closer
}

export async function dropMemory($: Dollar, petId: string): Promise<void> {
  await $.store.delete(memoryKey(petId))
  await update($, memories, ({ [petId]: _gone, ...kept }) => kept)
}

/** Changes a buddy's memory and writes what that makes a milestone; false when it could not be saved. */
export async function impress(
  $: Dollar,
  petId: string,
  alter: (memory: PetMemory) => PetMemory = memory => memory,
): Promise<boolean> {
  const save = await read($, saved)
  // A buddy traded away meanwhile must not get a memory again.
  if (!save || !petOf(save, petId)) return false
  const [day, level] = [await today($), await levelWith($, petId)]
  const memory = await remember(shelfOf($), petId, held => chronicle(alter(held), level, day))
  if (memory) await update($, memories, held => ({ ...held, [petId]: memory }))

  return memory !== undefined
}

export async function announce($: Dollar, fact: Omit<PetNews, 'n'>): Promise<void> {
  await update($, news, held => ({ n: held.n + 1, ...fact }))
}

export async function nudge($: Dollar, when: PetSignal['when'], friend?: string): Promise<void> {
  await update($, signal, held => ({ n: held.n + 1, when, ...(friend !== undefined && { friend }) }))
}

/** Puts a line in the bubble; without text, the dots of a buddy that thinks. */
export async function say($: Dollar, petId: string, text?: string, turns?: PetTurn[]): Promise<void> {
  await update($, speech, held => ({ n: (held?.n ?? 0) + 1, petId, ...(text === undefined ? {} : { text }), ...(turns && { turns }) }))
}

export async function buddyOf($: Dollar): Promise<PetRecord | undefined> {
  const save = await read($, saved)

  return save ? petOf(save, save.active) : undefined
}

/** Keeps a buddy's birthday, once for all sessions; false when there is none to keep. */
export async function celebrate($: Dollar, pet: PetRecord): Promise<boolean> {
  const day = await today($)
  const { born } = await recall($, pet.id)
  const years = birthdayOf(born, day)
  if (years === 0) return false
  const id = `birthday:${years}`
  let isOurs = false
  const isSaved = await impress($, pet.id, held => {
    isOurs = !hasLine(held, id)

    return write(held, [id], day)
  })
  if (!isSaved || !isOurs) return false
  await nudge($, 'birthday')

  return true
}
