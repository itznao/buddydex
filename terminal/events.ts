// What other coding agents report through their hooks. Only what happened is kept:
// no command, output, prompt or path is written down.

import { appendFileSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { COMMITTED, deedsOf, type Deed } from '../hooks/work'
import { folder, readText, spool } from './files'

export type Happening = { at: number; did: 'prompt' } | { at: number; did: 'turn' } | { at: number; did: 'shell'; deeds: Deed[]; isError: boolean }
const DEEDS: readonly string[] = ['commit', 'testsPassed', 'testsFailed'] satisfies Deed[]
/** Enough for days of work with no window open. */
const MOST_BYTES = 64 * 1024

const recordOf = (value: unknown) => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {})

/** All text in an answer, whatever its shape. */
const wordsIn = (value: unknown): string =>
  typeof value === 'string' ? value : typeof value === 'object' && value !== null ? Object.entries(value).map(([key, one]) => (typeof one === 'number' && /^exit_?code$/i.test(key) ? `Exit code: ${one}` : wordsIn(one))).join('\n') : ''

const HAS_CODE = /\b(?:exit code|exited with code):? *-?\d/i
const FAILED = /\b(?:exit code|exited with code):? *(?:[1-9]|-)/i
const SAYS_PASSED = /\b[1-9]\d* (?:tests? |specs? )?pass(?:ed|ing|es)?\b|\bpass(?:ed)?:? [1-9]\d*\b|\btest result: ok\b|^ok\s/im

/** Codex and Cursor send no exit code, so there a deed counts only where the output shows it. */
const proven = (deeds: Deed[], output: string): Deed[] =>
  deeds.flatMap(deed => {
    if (deed === 'commit') return COMMITTED.test(output) || !output.trim() ? [deed] : []
    if (deed === 'testsFailed' || SAYS_PASSED.test(output)) return [deed]

    return /\berror\b/i.test(output) ? ['testsFailed'] : []
  })

/** Reads the input of a hook: Codex, Gemini CLI and Cursor each name things their own way. */
export function happeningOf(raw: unknown, at: number): Happening | undefined {
  const input = recordOf(raw)
  const event = String(input.hook_event_name ?? '')
  if (/^(?:UserPromptSubmit|BeforeAgent|beforeSubmitPrompt)$/.test(event)) return { at, did: 'prompt' }
  if (/^(?:Stop|AfterAgent|stop)$/.test(event)) {
    const isFinished = input.stop_hook_active !== true && (input.status === undefined || input.status === 'completed')

    return isFinished ? { at, did: 'turn' } : undefined
  }
  if (!/^(?:PostToolUse|AfterTool|afterShellExecution)$/.test(event)) return undefined
  if (input.tool_name !== undefined && !/^(?:Bash|run_shell_command)$/.test(String(input.tool_name))) return undefined
  const asked = recordOf(input.tool_input).command ?? input.command
  const command = Array.isArray(asked) ? asked.join(' ') : String(asked ?? '')
  const output = wordsIn(input.tool_response ?? input.output)
  const isError = FAILED.test(output)
  const read = deedsOf({ command, isError, output })
  const deeds = HAS_CODE.test(output) ? read : proven(read, output)

  return deeds.length > 0 || isError ? { at, did: 'shell', deeds, isError } : undefined
}

/** For agents without hooks: `buddydex event commit`. */
export const happeningNamed = (name: string, at: number): Happening | undefined =>
  name === 'prompt' || name === 'turn' ? { at, did: name } : DEEDS.includes(name) ? { at, did: 'shell', deeds: [name as Deed], isError: name === 'testsFailed' } : undefined

export function report(happening: Happening) {
  mkdirSync(folder(), { recursive: true })
  try {
    if (statSync(spool()).size > MOST_BYTES) return
  } catch {
    // Nothing waits yet.
  }
  appendFileSync(spool(), `${JSON.stringify(happening)}\n`, { mode: 0o600 })
}

/** Takes what waits, once: a second window finds nothing. */
export function collect(): Happening[] {
  const mine = `${spool()}.${process.pid}`
  try {
    renameSync(spool(), mine)
  } catch {
    return []
  }
  const lines = (readText(mine) ?? '').split('\n')
  rmSync(mine, { force: true })

  return lines.flatMap((line): Happening[] => {
    try {
      const { at, did, deeds, isError } = recordOf(JSON.parse(line))
      if (typeof at !== 'number') return []
      if (did === 'prompt' || did === 'turn') return [{ at, did }]

      return did === 'shell' && Array.isArray(deeds) ? [{ at, did, deeds: deeds.filter((one): one is Deed => DEEDS.includes(one)), isError: isError === true }] : []
    } catch {
      return []
    }
  })
}
