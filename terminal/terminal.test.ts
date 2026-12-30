import { afterEach, beforeEach, expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collect, happeningOf, report } from './events'
import { openStore, spool } from './files'
import { startHost } from './host'
import { inputsOf, styled, tailOf } from './screen'
import { AGENTS, setUp, withHooks } from './setup'

let home = ''
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'buddydex-'))
  process.env.BUDDYDEX_HOME = home
  delete process.env.CODEX_HOME
  // Without this the game would look for the person's own /buddy.
  process.env.CLAUDE_CONFIG_DIR = join(home, '.claude')
})
afterEach(() => rmSync(home, { recursive: true, force: true }))

const codex = (command: string, tool_response: unknown) => ({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_response })
const gemini = (command: string, llmContent: string) => ({ hook_event_name: 'AfterTool', tool_name: 'run_shell_command', tool_input: { command }, tool_response: { llmContent } })
const cursor = (command: string, output: string) => ({ hook_event_name: 'afterShellExecution', command, output })

test('reads commits and tests from each agent', () => {
  const made = '[main 1a2b3c4] tidy up\n 1 file changed'
  for (const input of [codex('git commit -m "tidy up"', `Exit code: 0\nOutput:\n${made}`), gemini('git commit -m "tidy up"', made), cursor('git commit -m "tidy up"', made)]) {
    expect(happeningOf(input, 5)).toEqual({ at: 5, did: 'shell', deeds: ['commit'], isError: false })
  }
  for (const output of ['Exit code: 1\nOutput:\nboom', 'Process exited with code 1\nboom', { exit_code: 1, output: 'boom' }]) {
    expect(happeningOf(codex('npm test', output), 5)).toEqual({ at: 5, did: 'shell', deeds: ['testsFailed'], isError: true })
  }
  expect(happeningOf(codex('git commit -m x', 'Exit code: 1\nnothing to commit'), 5)).toMatchObject({ deeds: [] })
  expect(happeningOf(codex('ls', 'Exit code: 0'), 5)).toBeUndefined()
  // As the real Codex sends it: the output alone.
  const deedsIn = (command: string, output: string) => (happeningOf(codex(command, output), 5) as any)?.deeds
  expect(deedsIn('npm test', 'npm error code ENOENT')).toEqual(['testsFailed'])
  expect(deedsIn('npm test', 'Tests:       2 failed, 5 passed, 7 total')).toEqual(['testsFailed'])
  for (const output of ['Tests:       7 passed, 7 total', '===== 3 passed in 0.1s =====', 'test result: ok. 4 passed; 0 failed', 'ok  \tpkg\t0.2s', '# pass 5\n# fail 0']) expect(deedsIn('npm test', output)).toEqual(['testsPassed'])
  expect(deedsIn('npm test', 'no idea')).toBeUndefined()
  expect(deedsIn('git commit -m x', made)).toEqual(['commit'])
  expect(deedsIn('git commit -m x', 'lint: line 3 is too long')).toBeUndefined()
  expect(happeningOf({ ...codex('git commit', made), tool_name: 'apply_patch' }, 5)).toBeUndefined()
})

test('a turn counts when it is finished, once', () => {
  expect(happeningOf({ hook_event_name: 'Stop', stop_hook_active: false }, 1)).toEqual({ at: 1, did: 'turn' })
  expect(happeningOf({ hook_event_name: 'Stop', stop_hook_active: true }, 1)).toBeUndefined()
  expect(happeningOf({ hook_event_name: 'stop', status: 'aborted' }, 1)).toBeUndefined()
  for (const junk of [null, 'x', [], {}, { hook_event_name: 7 }]) expect(happeningOf(junk, 1)).toBeUndefined()
})

test('nothing of the work itself is written down', () => {
  report(happeningOf(codex('git commit -m "secret plan"', '[main 1a2b3c4] secret plan in C:/work'), 5)!)
  const written = readFileSync(spool(), 'utf8')
  expect(written).not.toMatch(/secret|work|git/)
  writeFileSync(spool(), `${written}not json\n{"at":1,"did":"shell","deeds":["golden"],"isError":0}\n`)
  expect(collect()).toEqual([{ at: 5, did: 'shell', deeds: ['commit'], isError: false }, { at: 1, did: 'shell', deeds: [], isError: false }])
  expect(collect()).toEqual([])
})

test('setup keeps other hooks and settings, does not double, and can be undone', () => {
  const theirs = { model: 'x', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'theirs' }] }] } }
  const once = withHooks(theirs, AGENTS.codex!, true)
  expect(once.hooks.Stop).toHaveLength(2)
  expect(withHooks(once, AGENTS.codex!, true)).toEqual(once)
  expect(withHooks(once, AGENTS.codex!, false)).toEqual(theirs)
  const shared = { hooks: { Stop: [{ hooks: [{ command: 'node buddydex.mjs hook' }, { command: 'theirs' }] }] } }
  expect(withHooks(shared, AGENTS.codex!, false)).toEqual({ hooks: { Stop: [{ hooks: [{ command: 'theirs' }] }] } })
  expect(withHooks({}, AGENTS.cursor!, true)).toMatchObject({ version: 1, hooks: { stop: [{ command: expect.stringContaining('buddydex.mjs') }] } })
})

test('setup leaves a settings file alone that it cannot read', () => {
  const file = join(home, '.gemini', 'settings.json')
  mkdirSync(join(home, '.gemini'))
  writeFileSync(file, '{ // a comment\n}')
  expect(() => setUp('gemini', true, import.meta.path)).toThrow('left as it is')
  expect(readFileSync(file, 'utf8')).toBe('{ // a comment\n}')
})

test('the store refuses a write over a newer value, and a broken file', async () => {
  const [one, two] = [openStore(), openStore()]
  expect(await one.set('a', 1, { ifVersion: 0 })).toEqual({ isSet: true, version: 1 })
  expect(await two.set('a', 2, { ifVersion: 0 })).toEqual({ isSet: false, version: 1 })
  const file = join(home, '.buddydex', 'terminal', 'save.json')
  writeFileSync(file, '{"a":')
  expect(two.set('a', 2)).rejects.toThrow()
  expect(readFileSync(file, 'utf8')).toBe('{"a":')
})

test('a hatched buddy: work of another agent warms the egg, and the backups of Claude Code stay', async () => {
  const pet = { id: 'winter/yak', name: 'Crumpet', rarity: 1, shiny: false, eye: '·', hat: 'none', gender: 'boy', stats: [50, 50, 50, 50, 50] }
  const theirs = JSON.stringify({ collection: { rev: 9, pets: [pet], active: pet.id, egg: { warmth: 2, ready: false }, day: '2026-01-01' }, memories: {} })
  for (const day of [0, 1, 2, 3, 4, 5, 6]) {
    mkdirSync(join(home, '.buddydex'), { recursive: true })
    writeFileSync(join(home, '.buddydex', `backup-${day}.json`), theirs)
  }
  const host = startHost({ talk: 'quiet', calm: true, south: false }, () => {})
  await host.start()
  const held = async () => (await openStore().get('collection')) as any
  expect((await held()).pets[0].name).toBe('Crumpet')
  // Claude Code goes on playing: its newer backups are not this window's.
  const newer = theirs.replace('"rev":9', '"rev":900')
  for (const day of [0, 1, 2, 3, 4, 5, 6]) writeFileSync(join(home, '.buddydex', `backup-${day}.json`), newer)
  report({ at: Date.now(), did: 'shell', deeds: ['commit'], isError: false })
  report({ at: Date.now(), did: 'turn' })
  await host.catchUp()
  await Bun.sleep(300)
  expect((await held()).egg.warmth).toBe(8)
  // With no window drawn yet, the answer comes as text.
  expect(await host.whisper('make sure you remember I like tea')).toStartWith('Crumpet: ')
  await Bun.sleep(200)
  expect(((await openStore().get('memory:winter/yak')) as any).forever).toEqual(['I like tea'])
  expect(readFileSync(join(home, '.buddydex', 'backup-0.json'), 'utf8')).toBe(newer)
  expect(existsSync(join(home, '.buddydex', 'terminal', `backup-${new Date().getDay()}.json`))).toBe(true)
})

test('keys, mouse and text on the screen', () => {
  expect(inputsOf('a\u001b[A\r\u0003\u001b[<0;5;3M\u001b[<35;1;1M\u001b')).toEqual([
    { key: 'a' }, { key: 'up' }, { key: 'return' }, { key: 'c', ctrl: true }, { x: 4, y: 2, type: 'down', button: 'left' }, { x: 0, y: 0, type: 'move', button: 'other' }, { key: 'escape' },
  ])
  expect(styled('a\u001b[31mb', { color: '#010203' })).toBe('\u001b[38;2;1;2;3ma[31mb\u001b[0m')
  expect(tailOf('hello', 3)).toBe('llo')
})
