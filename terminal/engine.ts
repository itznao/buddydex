// Stands in for the 'claude-code' module where the game runs without Claude Code.

type Atom<T> = { key: string; initial: T }

const held = new Map<string, unknown>()
let changed = () => {}
export const whenChanged = (fn: () => void) => { changed = fn }

export const atom = <T>(ref: { key: string }, initial: T): Atom<T> => ({ key: ref.key, initial })
const now = <T>({ key, initial }: Atom<T>) => (held.has(key) ? (held.get(key) as T) : initial)
export const read = async <T>(_: unknown, one: Atom<T>) => now(one)
export async function update<T>(_: unknown, one: Atom<T>, alter: (value: T) => T) {
  held.set(one.key, alter(now(one)))
  changed()
}

export type Node = { type: unknown; props: Record<string, any>; children: unknown[] }
/** What JSX compiles to. */
export const h = (type: unknown, props: Record<string, any> | null, ...children: unknown[]): Node => ({ type, props: props ?? {}, children })
Object.assign(globalThis, { h })
