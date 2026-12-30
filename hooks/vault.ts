import type { PetSave } from '../types'
import { readSave, settle } from './nest'

const TRIES = 12

/** The part of `$.store` this needs. */
export type Shelf = {
  get: (key: string, options: { isVersioned: true }) => Promise<{ value: unknown; version: number }>
  set: (key: string, value: unknown, options: { ifVersion: number }) => Promise<{ isSet: boolean }>
}

/** What to answer, and the value to write first, if any. */
type Verdict<T> = { answer: T; write?: unknown }

/**
 * Judges the newest value and writes only if no other session wrote in
 * between; otherwise it judges the newer value afresh. Undefined when the
 * store stayed out of reach.
 */
export async function rewrite<T>(shelf: Shelf, key: string, judge: (held: unknown) => Verdict<T>): Promise<T | undefined> {
  for (let attempt = 0; attempt < TRIES; attempt++) {
    try {
      const { value, version } = await shelf.get(key, { isVersioned: true })
      const { answer, write } = judge(value)
      if (write === undefined || (await shelf.set(key, write, { ifVersion: version })).isSet) return answer
    } catch {
      // The store rejects when another session holds its lock: try again.
    }
  }

  return undefined
}

type Outcome =
  | { status: 'ok'; save: PetSave; changed: boolean }
  | { status: 'unreadable' | 'busy' }

/** Brings the collection up to today and applies `change` to it. */
export async function amend(
  shelf: Shelf,
  today: string,
  change: (save: PetSave) => PetSave = save => save,
): Promise<Outcome> {
  const outcome = await rewrite<Outcome>(shelf, 'collection', raw => {
    const held = readSave(raw)
    // Not ours to understand, so not ours to write over.
    if (!held) return { answer: { status: 'unreadable' } }
    const due = settle(held, today)
    const next = change(due)
    if (next === held) return { answer: { status: 'ok', save: held, changed: false } }
    // One that came from a backup keeps its higher count.
    const save = { ...next, rev: Math.max(held.rev, next.rev) + 1 }

    return { answer: { status: 'ok', save, changed: next !== due }, write: save }
  })

  return outcome ?? { status: 'busy' }
}
