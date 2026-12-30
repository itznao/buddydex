import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const home = () => process.env.BUDDYDEX_HOME ?? homedir()
export const folder = () => join(home(), '.buddydex')
export const spool = () => join(folder(), 'events.jsonl')

export const readText = (path: string) => {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

/** Writes a file whole or not at all. */
export function writeWhole(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true })
  const part = `${path}.${process.pid}.part`
  writeFileSync(part, text, { mode: 0o600 })
  renameSync(part, path)
}

const STALE_MS = 5_000

type Entry = { value: unknown; version: number }

/** The save of the companion window: one file, which a second window may use too. */
export function openStore(path = join(folder(), 'terminal', 'save.json')) {
  const load = (): Record<string, Entry> => {
    const text = readText(path)

    // A file that cannot be read throws here, so that it is never written over.
    return text === undefined ? {} : JSON.parse(text)
  }
  const locked = <T>(work: () => T): T => {
    const lock = `${path}.lock`
    mkdirSync(dirname(path), { recursive: true })
    try {
      if (Date.now() - statSync(lock).mtimeMs > STALE_MS) rmSync(lock)
    } catch {
      // There is no lock.
    }
    closeSync(openSync(lock, 'wx'))
    try {
      return work()
    } finally {
      rmSync(lock, { force: true })
    }
  }

  return {
    get: async (key: string, options?: { isVersioned?: boolean }) => {
      const { value, version } = load()[key] ?? { value: undefined, version: 0 }

      return options?.isVersioned ? { value, version } : value
    },
    set: async (key: string, value: unknown, { ifVersion }: { ifVersion?: number } = {}) =>
      locked(() => {
        const all = load()
        const version = all[key]?.version ?? 0
        if (ifVersion !== undefined && ifVersion !== version) return { isSet: false, version }
        all[key] = { value, version: version + 1 }
        writeWhole(path, JSON.stringify(all))

        return { isSet: true, version: version + 1 }
      }),
    delete: async (key: string) =>
      locked(() => {
        const all = load()
        delete all[key]
        writeWhole(path, JSON.stringify(all))
      }),
  }
}
