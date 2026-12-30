// Adds the hooks to an agent's own settings, and takes them out again.

import { copyFileSync, existsSync, mkdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { folder, home, readText, writeWhole } from './files'

type Agent = { name: string; file: () => string; events: string[]; matcher?: Record<string, string>; isFlat?: boolean; after: string }

export const AGENTS: Record<string, Agent> = {
  codex: {
    name: 'Codex',
    file: () => join(process.env.CODEX_HOME ?? join(home(), '.codex'), 'hooks.json'),
    events: ['UserPromptSubmit', 'PostToolUse', 'Stop'],
    matcher: { PostToolUse: '^Bash$' },
    after: 'Now start Codex, type /hooks and trust the three BuddyDex hooks. Codex skips them until you do.',
  },
  gemini: {
    name: 'Gemini CLI',
    file: () => join(home(), '.gemini', 'settings.json'),
    events: ['BeforeAgent', 'AfterTool', 'AfterAgent'],
    matcher: { AfterTool: 'run_shell_command' },
    after: 'Restart Gemini CLI to load the hooks.',
  },
  cursor: {
    name: 'Cursor',
    file: () => join(home(), '.cursor', 'hooks.json'),
    events: ['beforeSubmitPrompt', 'afterShellExecution', 'stop'],
    isFlat: true,
    after: 'Restart Cursor to load the hooks.',
  },
}

const program = () => join(folder(), 'buddydex.mjs')
const command = () => `node "${program()}" hook`
const isOwn = (one: any) => typeof one?.command === 'string' && one.command.includes('buddydex.mjs')
/** A group without our command; none where nothing else was in it. */
const withoutOwn = (entry: any): unknown[] => {
  if (isOwn(entry)) return []
  if (!Array.isArray(entry?.hooks) || !entry.hooks.some(isOwn)) return [entry]
  const hooks = entry.hooks.filter((one: unknown) => !isOwn(one))

  return hooks.length > 0 ? [{ ...entry, hooks }] : []
}

/** The agent's settings without BuddyDex, and with it again where `isOn`. */
export function withHooks(settings: Record<string, any>, { events, matcher, isFlat }: Agent, isOn: boolean, line = command()) {
  const hooks: Record<string, unknown[]> = {}
  for (const [event, entries] of Object.entries(settings.hooks ?? {})) {
    const kept = Array.isArray(entries) ? entries.flatMap(withoutOwn) : entries
    // A list that was empty before stays; one that only held ours goes.
    if (!Array.isArray(entries) || (kept as unknown[]).length > 0 || entries.length === 0) hooks[event] = kept as unknown[]
  }
  if (isOn) {
    for (const event of events) {
      const entry = isFlat ? { command: line } : { ...(matcher?.[event] && { matcher: matcher[event] }), hooks: [{ type: 'command', command: line }] }
      hooks[event] = [...(hooks[event] ?? []), entry]
    }
  }
  const { hooks: _old, ...rest } = settings

  return { ...(isFlat && { version: 1 }), ...rest, ...(Object.keys(hooks).length > 0 || settings.hooks ? { hooks } : {}) }
}

/** Answers what to tell the person. */
export function setUp(id: string, isOn: boolean, self: string): string {
  const agent = AGENTS[id]
  if (!agent) throw Error(`Name one of these: ${Object.keys(AGENTS).join(', ')}.`)
  // A link, as dotfile managers make them, stays one.
  const file = existsSync(agent.file()) ? realpathSync(agent.file()) : agent.file()
  const before = readText(file)
  if (before === undefined && !isOn) return `${agent.name} has no BuddyDex hooks.`
  let settings: unknown
  try {
    settings = before?.trim() ? JSON.parse(before) : {}
  } catch {
    settings = undefined
  }
  if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) throw Error(`${file} is not plain JSON, so it was left as it is.`)
  if (isOn) {
    // The agent runs this copy, so it does not depend on where the window was started from.
    mkdirSync(folder(), { recursive: true })
    if (self !== program()) copyFileSync(self, program())
  }
  if (before !== undefined && !existsSync(`${file}.before-buddydex`)) writeWhole(`${file}.before-buddydex`, before)
  writeWhole(file, `${JSON.stringify(withHooks(settings as Record<string, any>, agent, isOn), null, 2)}\n`)

  return isOn ? `Added BuddyDex to ${file}.\n${agent.after}\nThen open a second terminal next to ${agent.name} and run: npx github:itznao/buddydex` : `Took BuddyDex out of ${file}.`
}
