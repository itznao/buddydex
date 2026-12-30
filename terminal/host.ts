// Runs the plugin's own hooks without Claude Code: what they ask of `$` is answered here.

import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { whenChanged, type Node } from './engine'
import { collect, type Happening } from './events'
import { folder, home, openStore, writeWhole } from './files'
import { register } from '../hooks/register'
import type { Deed } from '../hooks/work'

export type Options = { talk: 'quiet' | 'off'; calm: boolean; south: boolean }
type Hook = ($: unknown, e: any, next: any) => unknown
type Matcher = Record<string, unknown>

export const elements = { Box: (props: object): Node => ({ type: elements.Box, props, children: [] }), Text: () => {}, Client: () => {} }

const COMMANDS: Record<Deed, { command: string; isError: boolean }> = {
  commit: { command: 'git commit', isError: false },
  testsPassed: { command: 'npm test', isError: false },
  testsFailed: { command: 'npm test', isError: true },
}

export function startHost(options: Options, redraw: () => void) {
  const hooks: { event: string; matcher: Matcher; hook: Hook }[] = []
  let isDexOpen = false
  /** Only an empty window may take over what Claude Code backed up; later those would pass for its own. */
  let canBorrow = true
  const timer = (start: typeof setInterval | typeof setTimeout, stop: (id: any) => void) => (ms: number, fn: () => unknown) => {
    const id = start(() => void Promise.resolve(fn()).catch(() => {}), ms)

    return { cancel: () => stop(id) }
  }
  // Claude Code writes backups to the same folder: this window reads those, but writes its own.
  const ownPath = (path: string) => path.replace(/[\\/]\.buddydex[\\/](?=backup-)/, '/.buddydex/terminal/')
  const $ = {
    clock: { now: async () => Date.now(), after: timer(setTimeout, clearTimeout), every: timer(setInterval, clearInterval) },
    store: openStore(),
    env: { get: async (name: string) => (name === 'USERPROFILE' || name === 'HOME' ? home() : process.env[name]) },
    fs: {
      read: async (path: string) => {
        try {
          return readFileSync(ownPath(path), 'utf8')
        } catch (error) {
          if (!canBorrow) throw error

          return readFileSync(path, 'utf8')
        }
      },
      write: async (path: string, text: string) => writeWhole(ownPath(path), text),
      remove: async (path: string) => rmSync(ownPath(path), { force: true }),
    },
    model: { complete: async () => ({ isAnswered: false }) },
    session: { root: async () => process.cwd() },
    command: { register: async () => {} },
    prompt: { read: async () => ({ text: '' }) },
    ui: {
      resolve: () => elements,
      invalidate: redraw,
      open: async () => {
        isDexOpen = true
        redraw()

        return { isPlaced: true }
      },
    },
  }

  /** Runs the hook for an event, with `base` as what the engine itself would answer. */
  async function run(event: string, e: Matcher, base: (e: any) => unknown = () => ({})): Promise<any> {
    const own = (e.component ? { component: e.component, ...(e.requestId ? { requestId: e.requestId } : {}) } : e) as Matcher
    const found = hooks.find(one => one.event === event && Object.entries(one.matcher).every(([key, value]) => own[key] === value))
    const next = Object.assign(async (changed: unknown) => base(changed), { signal: { aborted: false } })

    return found ? found.hook($, e, next) : base(e)
  }

  register(((event: string, ...rest: [Hook] | [Matcher, Hook]) => {
    const [matcher, hook] = rest.length === 2 ? rest : [{}, rest[0]]
    hooks.push({ event, matcher, hook })
  }) as never, options as never)
  whenChanged(redraw)

  let promptAt: number | undefined
  async function live(one: Happening) {
    if (one.did === 'prompt') {
      promptAt = one.at
      await run('prompt.submit', { origin: { kind: 'composer' }, text: '' })
    } else if (one.did === 'turn') {
      const durationMs = promptAt === undefined ? 0 : one.at - promptAt
      promptAt = undefined
      await run('turn.complete', { reason: 'answer', answer: 'Done.', durationMs })
    } else {
      const calls = one.deeds.length > 0 ? one.deeds.map(deed => COMMANDS[deed]) : [{ command: '', isError: one.isError }]
      for (const { command, isError } of calls) await run('tool.call', { tool: 'Bash', command }, () => ({ isError, text: '' }))
    }
  }

  return {
    run,
    start: async () => {
      await run('session.start', { cwd: process.cwd() })
      canBorrow = false
    },
    /** Lets the buddy live through what the agents reported. */
    catchUp: async () => {
      for (const one of collect()) await live(one)
    },
    openDex: () => run('command.run', { command: 'dex' }),
    closeDex: () => {
      isDexOpen = false
      redraw()
    },
    isDexOpen: () => isDexOpen,
    whisper: async (args: string): Promise<string | undefined> => (await run('command.run', { command: 'whisper', args }))?.text,
    logFile: join(folder(), 'terminal', 'error.log'),
  }
}
export type Host = ReturnType<typeof startHost>
