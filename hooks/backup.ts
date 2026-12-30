// Copies of the collection outside Claude Code's own folder, one for each day of the
// week, for when the save itself is lost.

import type { PetMemory, PetSave } from '../types'
import { memoryKey, readMemory, remember } from './memory'
import { change, savedNow, shelfOf, type Dollar } from './mind'
import { readSave } from './nest'
import { asRecord } from './read'

type Backup = { save: PetSave; memories: Record<string, PetMemory> }

const DAYS = [0, 1, 2, 3, 4, 5, 6] as const

export async function homeOf($: Dollar): Promise<string | undefined> {
  return (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
}

const fileOf = (home: string, weekday: number) => `${home}/.buddydex/backup-${weekday}.json`

/** A backup as it was written; undefined when it is missing, cut short or without buddies. */
async function readBackup($: Dollar, path: string): Promise<Backup | undefined> {
  try {
    const held = asRecord(JSON.parse(await $.fs.read(path)))
    const save = readSave(held.collection)
    if (!save || save.pets.length === 0) return undefined
    const memories = asRecord(held.memories)

    return { save, memories: Object.fromEntries(save.pets.map(({ id }) => [id, readMemory(memories[id])])) }
  } catch {
    return undefined
  }
}

/** Writes today's backup. One of a save that was played longer is left alone. */
export async function backUp($: Dollar): Promise<void> {
  const [home, save] = [await homeOf($), await savedNow($)]
  if (!home || !save || save.pets.length === 0) return
  const path = fileOf(home, new Date(await $.clock.now()).getDay())
  const held = await readBackup($, path)
  if (held && held.save.rev > save.rev) return
  const memories: Record<string, PetMemory> = {}
  for (const { id } of save.pets) memories[id] = readMemory(await $.store.get(memoryKey(id)))
  await $.fs.write(path, JSON.stringify({ collection: save, memories }))
}

/** Starts the backups over, so that none still holds what a buddy was asked to forget. */
export async function renewBackups($: Dollar): Promise<void> {
  const home = await homeOf($)
  if (!home) return
  for (const day of DAYS) await $.fs.remove(fileOf(home, day)).catch(() => {})
  await backUp($)
}

/** Fills an empty collection from the backup that was played longest; false when there is none. */
export async function restore($: Dollar): Promise<boolean> {
  const home = await homeOf($)
  if (!home) return false
  let best: Backup | undefined
  for (const day of DAYS) {
    const found = await readBackup($, fileOf(home, day))
    if (found && found.save.rev > (best?.save.rev ?? -1)) best = found
  }
  if (!best) return false
  const { save, memories } = best
  const outcome = await change($, now => (now.pets.length > 0 ? now : save))
  if (outcome.status !== 'ok' || !outcome.changed) return false
  for (const [id, memory] of Object.entries(memories)) {
    // What outlived the loss is newer than the backup.
    if ((await $.store.get(memoryKey(id))) === undefined) await remember(shelfOf($), id, () => memory)
  }

  return true
}
