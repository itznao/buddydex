import { expect, mock, test } from 'claude-code/testing'
import type { Mounted } from 'claude-code/testing'
import { kinds, SPRITE } from '../hooks/catalog'
import { layoutOf } from '../hooks/dex'
import { tabsOf } from '../hooks/entry'
import { PLAIN_GIFTS } from '../hooks/gifts'
import { readyLines, type ReadyMoment } from '../hooks/voice'
import type { PetMemory, PetRecord, PetSave } from '../types'

const NOW = new Date(2026, 2, 10, 12).getTime()
const petOfKind = (id: string, more: Partial<PetRecord> = {}): PetRecord => ({
  id, name: 'Paddle', rarity: 0, shiny: false, eye: '·', hat: 'none', gender: 'boy', stats: [50, 60, 40, 30, 20], ...more,
})
const [lynx, cat] = [petOfKind('winter/lynx'), petOfKind('spring/cat', { name: 'Biscuit' })]
const saveWith = (pets: PetRecord[], more: Partial<PetSave> = {}): PetSave => ({
  rev: 1, pets, active: pets[0]?.id ?? null, egg: null, bonds: {}, day: '2026-03-10', turns: 1, turnDay: '2026-03-10', search: 0, dry: 0, strays: [], moods: {}, gifts: [], ...more,
})
const memoryWith = (more: Partial<PetMemory> = {}): PetMemory => ({
  born: '2026-03-01', place: 'garden', pats: 0, commits: 0, rescues: 0, days: 1, lastDay: '2026-03-10', diary: [], notes: [], forever: [], ...more,
})
const cold = { warmth: 0, ready: false }
const warmEgg = { warmth: 25, ready: true }

type Body = Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>
type Kit = Parameters<Body>
type Call = { system?: string; prompt: string }

/** What the plugin last handed the engine's status line. */
let statusText = ''
/** The text in the input. */
let draft = ''

/** Stands in for the engine: a store that a test can read, a clock, and a model that answers `reply`. */
async function begin($: Kit[0], on: Kit[1], entries: Record<string, unknown>, { now = NOW, reply = 'hm, nice.', files = {} }: { now?: number; files?: Record<string, string>; reply?: string | ((call: number) => Promise<string>) } = {}) {
  const clock = mock.clock(on, { now })
  const calls: Call[] = []
  const placed: unknown[] = []
  const held = new Map(Object.entries(entries))
  const versions = new Map<string, number>()
  on('store.get', (_, e) => {
    const { key, isVersioned } = e as { key: string; isVersioned?: boolean }
    const value = held.get(key)

    return (isVersioned ? { value, version: versions.get(key) ?? 0 } : { value }) as never
  })
  const gate: { opens?: Promise<void> } = {}
  on('store.set', async (_, e) => {
    await gate.opens
    const { key, value, ifVersion } = e as { key: string; value: unknown; ifVersion?: number }
    const version = versions.get(key) ?? 0
    if (ifVersion !== undefined && ifVersion !== version) return { value: { isSet: false, version } } as never
    held.set(key, value)
    versions.set(key, version + 1)

    return { value: { isSet: true, version: version + 1 } } as never
  })
  on('store.delete', (_, e) => {
    held.delete((e as { key: string }).key)

    return { value: undefined } as never
  })
  on('command.register', () => ({ value: { command: 'dex' } }) as never)
  on('ui.open', (_, e) => {
    placed.push(e)

    return { value: { isPlaced: true } } as never
  })
  mock.env(on, { HOME: '/home/sam' })
  const opened: string[] = []
  // The host makes a path one of this system: with a drive in front on Windows.
  const pathOf = (e: unknown) => (e as { path: string }).path.replaceAll('\\', '/').replace(/^[A-Z]:/i, '')
  on('fs.read', (_, e) => {
    const path = pathOf(e)
    opened.push(path)

    return (files[path] === undefined ? { deny: 'no such file' } : { value: files[path] }) as never
  })
  on('fs.write', (_, e) => {
    const { text = '' } = e as { text?: string }
    files[pathOf(e)] = text

    return { value: undefined } as never
  })
  on('session.root', () => ({ value: 'C:\\work\\secret-garden' }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', (_, e) => ((e as { command?: string }).command === 'false' ? { result: {}, isError: true, text: 'boom' } : { result: {}, text: '' }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('model.complete', async (_, e) => {
    calls.push(e as unknown as Call)
    const text = typeof reply === 'string' ? reply : await reply(calls.length)

    return { value: { isAnswered: true, text, usage: {} } } as never
  })
  draft = ''
  on('prompt.read', () => ({ value: { text: draft, cursor: 0 } }) as never)
  on('ui.render', { component: 'StatusLine' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    statusText = e.props.text ?? ''

    return <Text>status</Text>
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true } as never)

  return { clock, calls, placed, held, gate, opened, saved: () => held.get('collection') as PetSave, memoryOf: (id: string) => held.get(`memory:${id}`) as PetMemory }
}

const pane = { plugin: 'buddydex', component: 'Pane', requestId: 'dex', surface: 'terminal', props: { title: 'BuddyDex', isFocused: true, bodyColumns: 80, placement: 'full', scroll: { offset: 0, bodyRows: 23 }, view: {} } } as const
const low = { columns: 80, rows: 14 }
const beside = (props: object = {}, viewport?: object) => ({ ...(viewport && { viewport }), ...pane, component: 'BesidePrompt', requestId: undefined, props: { maxColumns: 40, floatColumns: 80, floatRows: 20, ...props } }) as never

type Pane = Mounted<'terminal', 'Pane'>
/** Mounts a drawing; the kit types the acts of a Client only for a literal target. */
const mounted = async ($: Kit[0], target: unknown) => (await $.ui.mount(target as never)) as unknown as Pane
/** What the status line shows: its own text, and what the buddy says. */
const spoken = async ($: Kit[0]) => {
  const status = await mounted($, { ...pane, component: 'StatusLine', requestId: undefined, props: { text: '[OWN]', isManaged: false, isWorking: false, maxRows: 5, columns: 60 } })
  await status.unmount()

  return statusText.replace(/\u001b\[[\d;]*m/g, '')
}

type Ui = { drawn: (scope?: { in?: string }) => Promise<unknown> }
/** All text of a drawing, with its opaque blanks as spaces. */
async function seen(ui: Ui, scope: string): Promise<string> {
  const textOf = (node: unknown): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (typeof node !== 'object' || node === null) return ''
    const { type, children, props } = node as { type?: string; children?: unknown; props?: { children?: unknown } }
    const inner = textOf(children ?? props?.children)

    return type === 'Box' ? `${inner}\n` : inner
  }

  return textOf(await ui.drawn({ in: scope })).replaceAll('\u00a0', ' ')
}
const click = (x: number, y: number) => ({ type: 'down', x, y, button: 'left' }) as const
const key = (name: string) => ({ key: name })
const turn = (more: object = {}) => ({ answer: 'done', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', ...more }) as never
const run = (command: string, args = '') => ({ command, args }) as never

const OFFICIAL = '/home/sam/.claude/cc-plugin-buddy/buddies.json'
const officialFile = (hatches: object, april: object) => ({ [OFFICIAL]: JSON.stringify({ accounts: { '00000000-0000-4000-8000-000000000001': { hatches, april } } }) })

test('a first run brings the buddies of /buddy along, with an egg that is ready', async ($, on) => {
  const { saved, opened, placed } = await begin($, on, {}, { files: officialFile({ 'winter-2026': {} }, { seed: 1234567, hadCompanion: true }) })
  expect(saved().pets.map(pet => pet.id.split('/')[0])).toEqual(['winter', 'spring'])
  expect(saved().pets.every(pet => pet.name && ['boy', 'girl'].includes(pet.gender))).toBe(true)
  expect(saved()).toMatchObject({ active: saved().pets[0]?.id, egg: { ready: true } })
  // Nothing else but the backups is looked for, and no account id is kept.
  expect(opened.filter(path => !path.includes('/.buddydex/'))).toEqual([OFFICIAL])
  expect(JSON.stringify(saved())).not.toContain('00000000')
  await $.command.run(run('dex'))
  expect(placed).toHaveLength(1)
})

test('a person who has buddies already keeps them, and the file stays closed', async ($, on) => {
  const { saved, opened } = await begin($, on, { collection: saveWith([lynx]) }, { files: officialFile({ 'winter-2026': {} }, {}) })
  expect(saved().pets).toEqual([lynx])
  expect(opened).toEqual([])
})

const BACKUP = '/home/sam/.buddydex/backup-2.json'
const backupOf = (save: PetSave) => JSON.stringify({ collection: save, memories: { [lynx.id]: memoryWith({ pats: 7 }) } })

test('a finished turn backs the collection up, but never over one that was played longer', async ($, on) => {
  const files: Record<string, string> = {}
  const { clock, saved } = await begin($, on, { collection: saveWith([lynx]), [`memory:${lynx.id}`]: memoryWith({ pats: 7 }) }, { files })
  await $.turn.complete(turn())
  await clock.settle()
  expect(JSON.parse(files[BACKUP] ?? '')).toMatchObject({ collection: { pets: [lynx], rev: saved().rev }, memories: { [lynx.id]: { pats: 7 } } })
  const longer = backupOf(saveWith([lynx, cat], { rev: 900 }))
  files[BACKUP] = longer
  await $.turn.complete(turn())
  await clock.settle()
  expect(files[BACKUP]).toBe(longer)
  // One that was cut short is no backup.
  files[BACKUP] = longer.slice(0, 50)
  await $.turn.complete(turn())
  await clock.settle()
  expect(files[BACKUP]).toContain(lynx.name)
})

test('a lost collection comes back from the longest played backup, with its memories', async ($, on) => {
  const files = {
    ...officialFile({ 'winter-2026': {} }, {}),
    [BACKUP]: backupOf(saveWith([lynx, cat], { rev: 900 })),
    [BACKUP.replace('2', '1')]: backupOf(saveWith([cat], { rev: 40 })),
    [BACKUP.replace('2', '5')]: 'cut sho',
  }
  const { saved, memoryOf, clock } = await begin($, on, {}, { files })
  expect(saved().pets).toEqual([lynx, cat])
  expect(memoryOf(lynx.id).pats).toBe(7)
  // It counts on from there, so that it can be backed up again.
  expect(saved().rev > 900).toBe(true)
  const before = files[BACKUP]
  await $.turn.complete(turn())
  await clock.settle()
  expect(files[BACKUP]).not.toBe(before)
  expect(JSON.parse(files[BACKUP] ?? '').collection.pets).toHaveLength(2)
})

test('a first run offers an egg, and hatching it brings a buddy', async ($, on) => {
  const { placed, saved, memoryOf, calls } = await begin($, on, {})
  await $.command.run(run('dex'))
  expect(placed).toHaveLength(1)
  const ui = await mounted($, pane)
  expect(await seen(ui, 'dex')).toContain('Which egg will you hatch?')
  await ui.key(key('right'))
  await ui.key(key('left'))
  await ui.key(key('return'))
  const [pet] = saved().pets
  expect(pet?.id).toStartWith('spring/')
  expect(saved()).toMatchObject({ active: pet!.id, egg: null, search: 0 })
  expect(memoryOf(pet!.id)).toMatchObject({ born: '2026-03-10', place: expect.stringMatching(/^secret-garden, at \d\d:\d\d$/), diary: [{ id: 'hatched', on: '2026-03-10' }] })
  await ui.key(key('x'))
  expect(await seen(ui, 'dex')).toContain('press any key')
  await ui.key(key('x'))
  // A long kind takes a row more, which puts the end of the profile on its second part.
  const profile = await seen(ui, 'dex')
  await ui.key(key('right'))
  expect(profile + (await seen(ui, 'dex'))).toMatch(/Found 2026-03-10 in secret-garden,[\s\S]+at \d\d:\d\d/)
  expect(calls).toHaveLength(1)
  expect(JSON.stringify(calls)).not.toContain('secret-garden')
  await ui.unmount()
})

test('backing out of the egg choice changes nothing', async ($, on) => {
  const { saved } = await begin($, on, { collection: saveWith([lynx], { egg: warmEgg }) })
  const ui = await mounted($, pane)
  await ui.key(key('h'))
  expect(await seen(ui, 'dex')).toContain('Which egg')
  await ui.key(key('b'))
  expect(await seen(ui, 'dex')).not.toContain('Which egg')
  expect(saved().pets).toEqual([lynx])
  await ui.unmount()
})

test('a trade asks first, and takes the level, the memory and the diary with it', async ($, on) => {
  const bond = { points: 90, day: '', earned: 0, pats: 0, whispers: 0 }
  const entries = { collection: saveWith([cat, lynx], { active: lynx.id, bonds: { [lynx.id]: bond } }), [`memory:${lynx.id}`]: memoryWith(), [`memory:${cat.id}`]: memoryWith() }
  const { saved, held } = await begin($, on, entries)
  const ui = await mounted($, pane)
  await ui.key(key('t'))
  expect(await seen(ui, 'dex')).toContain('Trade Paddle for an egg?')
  await ui.key(key('n'))
  expect(saved().pets).toHaveLength(2)
  await ui.key(key('t'))
  await ui.key(key('y'))
  expect(saved()).toMatchObject({ pets: [{ id: cat.id }], active: cat.id, bonds: {}, egg: { warmth: 0, ready: false } })
  expect([...held.keys()].filter(name => name.startsWith('memory:'))).toEqual([`memory:${cat.id}`])
  await ui.unmount()
})

test('the dex browses, turns its pages and picks a buddy by key and click', async ($, on) => {
  const notes = [{ text: 'likes tea', score: 4 }]
  const { saved } = await begin($, on, { collection: saveWith([lynx, cat]), [`memory:${cat.id}`]: memoryWith({ notes }), [`memory:${lynx.id}`]: memoryWith() })
  await $.command.run(run('dex'))
  const ui = await mounted($, pane)
  const press = (name: string) => ui.key(key(name))
  await press('n')
  expect(await seen(ui, 'dex')).toContain('Biscuit')
  await press('3')
  expect(await seen(ui, 'dex')).toContain('likes tea')
  await press('right')
  await press('right')
  expect(await seen(ui, 'dex')).toContain('hatched')
  // The page stays open from animal to animal; one not found has none.
  await press('a')
  await press('up')
  await press('1')
  expect(await seen(ui, 'dex')).toContain('Not found yet')
  await press('down')
  expect(await seen(ui, 'dex')).toContain('hatched')
  for (let i = 0; i < 9; i++) await press('left')
  expect(await seen(ui, 'dex')).toContain('Friendship 1 of 10')
  await press('?')
  expect(await seen(ui, 'dex')).toContain('Work finds an egg')
  await press('up')
  expect(await seen(ui, 'dex')).toContain('Friendship 1 of 10')

  const { entry, list } = layoutOf(80, 23)
  const tab = tabsOf(entry)[1]!
  await ui.pointer(click(tab.x + 1, tab.y))
  expect(await seen(ui, 'dex')).toContain('debugging')
  await press('return')
  expect(saved().active).toBe(cat.id)
  await press('x')
  expect(saved().active).toBeNull()
  await press('home')
  await ui.pointer(click(list.x + 5, list.y + 1))
  expect(await seen(ui, 'dex')).toContain(`> ${String(kinds[1]!.no).padStart(3, '0')}`)
  await ui.unmount()
})

test('the list turns whole pages, keeps the row, and stops at both ends', async ($, on) => {
  await begin($, on, { collection: saveWith([lynx]) })
  const ui = await mounted($, pane)
  await ui.key(key('a'))
  const size = layoutOf(80, 23).list.rows
  const pages = Math.ceil(kinds.length / size)
  const row = async (name: string) => {
    await ui.key(key(name))
    const text = await seen(ui, 'dex')
    const [, page] = /page (\d+) of/.exec(text) ?? []
    const [, no] = /> (\d+)/.exec(text) ?? []

    return { page: Number(page), at: kinds.findIndex(kind => kind.no === Number(no)) }
  }
  await ui.key(key('home'))
  expect(await row('down')).toEqual({ page: 1, at: 1 })
  expect(await row('pageup')).toEqual({ page: 1, at: 1 })
  expect(await row('pagedown')).toEqual({ page: 2, at: size + 1 })
  await ui.key(key('up'))
  expect(await row('up')).toEqual({ page: 1, at: size - 1 })
  expect(await row('end')).toEqual({ page: pages, at: kinds.length - 1 })
  expect(await row('down')).toEqual({ page: pages, at: kinds.length - 1 })
  expect(await row('pagedown')).toEqual({ page: pages, at: kinds.length - 1 })
  await ui.unmount()
})

test('a full collection and the largest window stay within what a drawing may hold', { timeoutMs: 20_000 }, async ($, on) => {
  const day = '2026-03-10'
  const pets = kinds.map(({ id }) => petOfKind(id, { name: 'Buttercups', rarity: 4, shiny: true, hat: 'crown' }))
  const memory = memoryWith({
    notes: Array.from({ length: 10 }, (_, i) => ({ text: `${i}`.padEnd(100, 'n'), score: 9 })),
    forever: Array.from({ length: 20 }, (_, i) => `${i}`.padEnd(100, 'f')),
    diary: Array.from({ length: 60 }, (_, i) => ({ id: `birthday:${i + 1}`, on: day })),
  })
  const bonds = Object.fromEntries(pets.map(({ id }) => [id, { points: 9_999, day, earned: 150, pats: 5, whispers: 5 }]))
  const gifts = Array.from({ length: 3_000 }, (_, i) => ({ n: i + 1, text: `a ${'y'.repeat(58)}`, level: 10, from: 'Buttercups', on: day, stat: 'debugging', about: 'z'.repeat(110), art: 'RWBGY'.repeat(45).slice(0, 224) }))
  const strays = Array.from({ length: 50 }, () => 'x'.repeat(5_000))
  const memories = Object.fromEntries(pets.map(({ id }) => [`memory:${id}`, memory]))
  await begin($, on, { collection: saveWith(pets, { bonds, strays, egg: warmEgg, gifts }), ...memories })
  await $.command.run(run('dex'))
  const ui = await mounted($, pane)
  for (let i = 0; i < 5; i++) await ui.key(key('down'))
  expect(JSON.stringify(await ui.drawn()).length).toBeLessThan(60_000)
  await ui.resize({ columns: 400, rows: 120 })
  const most = async () => JSON.stringify(await ui.drawn({ in: 'dex' })).length
  for (const page of ['1', '2', '3', '4']) {
    await ui.key(key(page))
    expect(await most()).toBeLessThan(100_000)
  }
  await ui.key(key('g'))
  expect(await seen(ui, 'dex')).toContain('Gifts 3000')
  expect(await most()).toBeLessThan(100_000)
  await ui.unmount()
})

test('the dex keeps still under reduced motion and still hatches', async ($, on) => {
  const { saved } = await begin($, on, { collection: saveWith([lynx], { egg: warmEgg }) })
  const ui = await mounted($, pane)
  await ui.setMotionReduced(true)
  const before = await seen(ui, 'dex')
  await ui.advance(5_000)
  expect(await seen(ui, 'dex')).toBe(before)
  await ui.key(key('h'))
  await ui.key(key('return'))
  expect(saved().pets).toHaveLength(2)
  expect(await seen(ui, 'dex')).toContain('press any key')
  await ui.unmount()
})

test('a click pats, but not the click that brings the window forward', async ($, on) => {
  const { memoryOf } = await begin($, on, { collection: saveWith([lynx]), [`memory:${lynx.id}`]: memoryWith() })
  const ui = await mounted($, beside())
  const pats = () => memoryOf(lynx.id).pats
  await ui.pointer(click(31, 13))
  expect(pats()).toBe(1)
  await ui.pointer(click(2, 2))
  expect(pats()).toBe(1)
  await ui.setWindowFocused(false)
  await ui.setWindowFocused(true)
  await ui.pointer(click(31, 13))
  expect(pats()).toBe(1)
  await ui.advance(300)
  await ui.pointer(click(31, 13))
  expect(pats()).toBe(2)
  expect(memoryOf(lynx.id).diary.map(line => line.id)).toEqual(['hatched', 'pat'])
  await ui.unmount()
})

test('beside the prompt it shows what fits', async ($, on) => {
  await begin($, on, { collection: saveWith([lynx], { egg: cold }) })
  const wide = await mounted($, beside())
  expect(await seen(wide, 'buddy')).toContain('Paddle')
  await wide.unmount()
  const narrow = await mounted($, beside({ maxColumns: 11, floatRows: 2, floatColumns: 40 }, low))
  expect(await narrow.find({ type: 'Text', text: 'Paddle' })).toBeDefined()
  await narrow.unmount()
})

test('work warms the egg, and only the main loop makes the buddy talk', async ($, on) => {
  const { clock, saved, memoryOf, calls } = await begin($, on, { collection: saveWith([lynx], { egg: cold }), [`memory:${lynx.id}`]: memoryWith() })
  const ui = await mounted($, beside())
  await $.tool.call({ tool: 'Bash', command: 'git commit -m x' })
  await clock.settle()
  expect(saved().egg?.warmth).toBe(5)
  expect(memoryOf(lynx.id).commits).toBe(1)
  const before = calls.length
  await $.tool.call({ tool: 'Bash', command: 'git commit -m x', agentId: 'a1' })
  await clock.settle()
  await $.turn.complete(turn({ agentId: 'a1' }))
  await clock.settle()
  // Right after the last one a commit gives nothing.
  expect(saved().egg?.warmth).toBe(5)
  expect(calls).toHaveLength(before)
  await $.turn.complete(turn())
  await clock.settle()
  expect(saved().egg?.warmth).toBe(6)
  await $.turn.complete(turn({ answer: '', isAborted: true, reason: 'aborted' }))
  await clock.settle()
  expect(saved().egg?.warmth).toBe(6)
  await ui.unmount()
})

test('three failures in a row are a moment to speak, once', async ($, on) => {
  const { clock, calls } = await begin($, on, { collection: saveWith([lynx]) })
  const ui = await mounted($, beside())
  for (let i = 0; i < 3; i++) await $.tool.call({ tool: 'Bash', command: 'false' })
  await clock.settle()
  expect(calls).toHaveLength(1)
  expect(await spoken($)).toContain('hm, nice.')
  await ui.unmount()
})

test('a level-up brings a ready-made line and no model call', async ($, on) => {
  const bond = { points: 9, day: '2026-03-10', earned: 9, pats: 0, whispers: 0 }
  const { saved, calls, memoryOf } = await begin($, on, { collection: saveWith([lynx], { bonds: { [lynx.id]: bond } }), [`memory:${lynx.id}`]: memoryWith() })
  const ui = await mounted($, beside())
  await ui.pointer(click(31, 13))
  expect(saved().bonds[lynx.id]?.points).toBe(10)
  expect(memoryOf(lynx.id).diary.map(line => line.id)).toContain('level:2')
  expect(await spoken($)).toMatch(/closer/)
  expect(calls).toHaveLength(0)
  await ui.unmount()
})

test('a birthday shows the party hat all day, and its line once', async ($, on) => {
  const now = new Date(2027, 2, 1, 9).getTime()
  const { clock, calls, memoryOf } = await begin($, on, { collection: saveWith([lynx]), [`memory:${lynx.id}`]: memoryWith() }, { now })
  const ui = await mounted($, beside())
  expect(await seen(ui, 'buddy')).toMatch(/_\/\*+\\_/)
  const send = async () => {
    await $.prompt.submit({ text: 'hello', origin: { kind: 'composer' } } as never)
    await clock.settle()
  }
  await send()
  expect(memoryOf(lynx.id).diary.map(line => line.id)).toContain('birthday:1')
  expect(await spoken($)).toMatch(/older/)
  await send()
  expect(memoryOf(lynx.id).diary.filter(line => line.id === 'birthday:1')).toHaveLength(1)
  expect(calls).toHaveLength(0)
  await ui.unmount()
})

test('a whisper is answered in the bubble, and hands the main model nothing', async ($, on) => {
  const { clock, calls, memoryOf } = await begin($, on, { collection: saveWith([lynx]), [`memory:${lynx.id}`]: memoryWith() }, { reply: 'soup is good.\nNOTE 6: they like soup' })
  const ui = await mounted($, beside())
  const answer = await $.command.run(run('whisper', 'I like soup'))
  await clock.settle()
  expect(JSON.stringify(answer)).not.toMatch(/soup/)
  expect(answer).not.toHaveProperty('context')
  expect(calls).toHaveLength(1)
  expect(JSON.stringify(calls)).not.toContain('garden')
  expect(await spoken($)).toContain('soup is good.')
  expect(memoryOf(lynx.id).notes).toEqual([{ text: 'they like soup', score: 6 }])
  await ui.unmount()
})

test('with talk off a whisper says so and asks nothing', { options: { talk: 'off' } }, async ($, on) => {
  const { calls } = await begin($, on, { collection: saveWith([lynx]) })
  const ui = await mounted($, beside())
  expect(JSON.stringify(await $.command.run(run('whisper', 'hi')))).toMatch(/talk is off/)
  expect(calls).toHaveLength(0)
  await ui.unmount()
})

test('a save it cannot read is left alone', async ($, on) => {
  const { held } = await begin($, on, { collection: 'from another version' })
  const ui = await mounted($, pane)
  expect((await ui.find({ type: 'Text' }))?.text).toMatch(/could not be read/)
  expect(held.get('collection')).toBe('from another version')
  await ui.unmount()
})

test('the smallest dex does not redraw for nothing', async ($, on) => {
  await begin($, on, { collection: saveWith([lynx]) })
  const ui = await mounted($, { ...pane, props: { ...pane.props, bodyColumns: 36, scroll: { offset: 0, bodyRows: 10 } } })
  const before = await ui.drawn({ in: 'dex' })
  await ui.advance(10_000)
  expect(await ui.drawn({ in: 'dex' })).toEqual(before)
  await ui.unmount()
})

test('a turn does not wait for the store', async ($, on) => {
  const { gate, clock, saved } = await begin($, on, { collection: saveWith([lynx], { egg: cold }) })
  let open = () => {}
  gate.opens = new Promise(resolve => (open = resolve))
  await $.turn.complete(turn())
  expect(saved().egg?.warmth).toBe(0)
  open()
  await clock.settle()
  expect(saved().egg?.warmth).toBe(1)
})

test('without room for a bubble a whisper still keeps and forgets', async ($, on) => {
  const { calls, memoryOf } = await begin($, on, { collection: saveWith([lynx]), [`memory:${lynx.id}`]: memoryWith({ notes: [{ text: 'likes tea', score: 5 }] }) })
  const say = async (words: string) => JSON.stringify(await $.command.run(run('whisper', words)))
  const kept = await say('make sure you remember my cat is Tofu')
  expect(kept).toContain('isTextDisplayOnly')
  expect(memoryOf(lynx.id).forever).toEqual(['my cat is Tofu'])
  expect(await say('forget everything')).toContain('forever ones stay')
  expect(memoryOf(lynx.id)).toMatchObject({ notes: [], forever: ['my cat is Tofu'] })
  expect(calls).toHaveLength(0)
  // No BesidePrompt was ever raised: the answer comes as text for the person alone.
  expect(await $.command.run(run('whisper', 'how are you?'))).toEqual({ text: 'Paddle: hm, nice.', isTextDisplayOnly: true })
  expect(calls).toHaveLength(1)
})

test('a name call takes the turn of a remark on its way', async ($, on) => {
  let release = () => {}
  const slow = new Promise<string>(resolve => (release = () => resolve('too late')))
  const { clock, calls } = await begin($, on, { collection: saveWith([lynx]) }, { reply: call => (call === 1 ? slow : Promise.resolve('you called?')) })
  const ui = await mounted($, beside())
  for (let i = 0; i < 3; i++) await $.tool.call({ tool: 'Bash', command: 'false' })
  await clock.settle()
  expect(calls).toHaveLength(1)
  await $.prompt.submit({ text: 'Paddle, look at this', origin: { kind: 'composer' } } as never)
  await clock.settle()
  expect(calls).toHaveLength(2)
  release()
  await clock.settle()
  expect(await spoken($)).toContain('you called?')
  await ui.unmount()
})

test('what was asked to be remembered is kept, also when the buddy is switched meanwhile', async ($, on) => {
  let release = () => {}
  const slow = new Promise<string>(resolve => (release = () => resolve('noted.\nNOTE 8: they play the cello')))
  const entries = { collection: saveWith([lynx, cat]), [`memory:${lynx.id}`]: memoryWith(), [`memory:${cat.id}`]: memoryWith() }
  const { clock, memoryOf } = await begin($, on, entries, { reply: () => slow })
  const ui = await mounted($, beside())
  await $.command.run(run('whisper', 'remember that I play the cello'))
  await clock.settle()
  const dex = await mounted($, pane)
  await dex.key(key('n'))
  await dex.key(key('return'))
  release()
  await clock.settle()
  expect(memoryOf(lynx.id).notes.map(note => note.text).join()).toContain('cello')
  expect(memoryOf(cat.id).notes).toEqual([])
  await dex.unmount()
  await ui.unmount()
})

test('a birthday drops confetti once a day', async ($, on) => {
  const now = new Date(2027, 2, 1, 9).getTime()
  const nudges: string[] = []
  // Loosely typed: tsc gives up on the type of every plugin's state.
  const listen = on as unknown as (event: string, hook: (_: unknown, e: { key: string; value?: { value?: { when?: string } } }, next: (e: unknown) => unknown) => unknown) => void
  listen('state.set', (_, e, next) => {
    const { key: name, value } = e
    if (name === 'signal' && value?.value?.when) nudges.push(value.value.when)

    return next(e)
  })
  const { clock } = await begin($, on, { collection: saveWith([lynx]), [`memory:${lynx.id}`]: memoryWith() }, { now })
  const send = async () => {
    await $.prompt.submit({ text: 'hello', origin: { kind: 'composer' } } as never)
    await clock.settle()
  }
  await send()
  expect(nudges).toContain('birthday')
  await send()
  await send()
  expect(nudges.filter(when => when === 'birthday')).toHaveLength(1)
})

test('a hatching in the largest window stays within what a drawing may hold', { timeoutMs: 20_000 }, async ($, on) => {
  const { saved } = await begin($, on, { collection: saveWith([lynx], { egg: warmEgg }) })
  const ui = await mounted($, pane)
  await ui.resize({ columns: 400, rows: 120 })
  await ui.key(key('h'))
  await ui.key(key('return'))
  expect(saved().pets).toHaveLength(2)
  for (let ms = 0; ms < 8_000; ms += 400) {
    expect(JSON.stringify(await ui.drawn({ in: 'dex' })).length).toBeLessThan(100_000)
    await ui.advance(400)
  }
  await ui.unmount()
})

test('a whisper during a redraw, or after a dropped one, still gets its bubble', async ($, on) => {
  let isHeld = false
  let isBroken = false
  let slowed = 0
  let release = () => {}
  const wait = new Promise<void>(resolve => (release = resolve))
  const listen = on as unknown as (event: string, hook: (_: unknown, e: { key: string }, next: (e: unknown) => unknown) => unknown) => void
  listen('state.get', async (_, e, next) => {
    if (isBroken && e.key === 'signal') throw new Error('dropped')
    if (isHeld && e.key === 'signal') {
      slowed++
      await wait
    }

    return next(e)
  })
  const { clock } = await begin($, on, { collection: saveWith([lynx]) })
  const ui = await mounted($, beside())
  const bubbled = { isTextDisplayOnly: true }
  isHeld = true
  const redrawn = ui.redraw(beside()['props'] as never)
  await clock.settle()
  expect(await $.command.run(run('whisper', 'hello'))).toEqual(bubbled as never)
  isHeld = false
  release()
  await redrawn
  expect(slowed).toBeGreaterThan(0)
  isBroken = true
  await ui.redraw(beside()['props'] as never).catch(() => {})
  expect(await $.command.run(run('whisper', 'hello'))).toEqual(bubbled as never)
  isBroken = false
  await ui.unmount()
})

test('the buddy keeps three columns from the text box, where there is room', async ($, on) => {
  await begin($, on, { collection: saveWith([lynx]) })
  for (const [maxColumns, width] of [[40, SPRITE.columns + 3], [SPRITE.columns + 1, SPRITE.columns + 1]]) {
    const ui = await mounted($, beside({ maxColumns }))
    expect(JSON.stringify(await ui.drawn())).toContain(`"width":${width},"height":1`)
    await ui.unmount()
  }
})

test('a shiny buddy rests where any other does, and stays there when its ghost comes out', async ($, on) => {
  await begin($, on, { collection: saveWith([{ ...lynx, shiny: true }]) })
  const tight = await mounted($, beside({ maxColumns: SPRITE.columns + 1 }))
  expect(JSON.stringify(await tight.drawn())).toContain(`"width":${SPRITE.columns + 1},"height":1`)
  await tight.unmount()
  const ui = await mounted($, beside({ maxColumns: 40 }))
  expect(JSON.stringify(await ui.drawn())).toContain(`"width":${SPRITE.columns + 3},"height":1`)
  const nameAt = async () => (await seen(ui, 'buddy')).split('\n').map(row => row.indexOf(lynx.name)).find(at => at >= 0)
  const home = await nameAt()
  expect(home).toBeDefined()
  await ui.pointer(click(31, 13))
  for (let i = 0; i < 10; i++) await ui.advance(100)
  expect(await nameAt()).toBe(home)
  for (let i = 0; i < 40; i++) await ui.advance(100)
  expect(await nameAt()).toBe(home)
  await ui.unmount()
})

test('a line stands under the input for a while, then the own hint is back', async ($, on) => {
  const { clock } = await begin($, on, { collection: saveWith([lynx]) })
  const ui = await mounted($, beside())
  expect(await spoken($)).not.toContain('hm, nice.')
  await $.command.run(run('whisper', 'hi'))
  await clock.settle()
  expect(await spoken($)).toMatch(/^\[OWN\] +\S+hm, nice\.\S+$/u)
  await clock.advance(11_000)
  expect(await spoken($)).not.toContain('hm, nice.')
  await ui.unmount()
})

test('in a small window the buddy says a long line in parts that fit', async ($, on) => {
  const long = 'the river keeps a list of every stone that ever skipped it.'
  const { clock } = await begin($, on, { collection: saveWith([lynx]) }, { reply: long })
  const small = beside({ maxColumns: 0, floatRows: 2, floatColumns: 40 }, low)
  const first = await mounted($, small)
  await $.command.run(run('whisper', 'hi'))
  await clock.settle()
  const said = new Set<string>()
  for (let second = 0; second < 9; second++) {
    const text = (await first.findAll({ type: 'Text' })).map(one => /ˬ(.+)˜/u.exec(one.text)?.[1]).find(one => one && long.includes(one))
    if (text) said.add(text)
    await clock.advance(1_000)
  }
  expect([...said].join(' ')).toBe(long)
  for (const part of said) expect(part.length).toBeLessThanOrEqual(32)
  await first.unmount()
})

test('the one-line buddy stands higher when the input holds more lines', async ($, on) => {
  await begin($, on, { collection: saveWith([lynx]) })
  const small = beside({ maxColumns: 0, floatRows: 8, floatColumns: 40 }, low)
  const bottom = async () => {
    const ui = await mounted($, small)
    const drawn = JSON.stringify(await ui.findAll({ type: 'Box' }))
    await ui.unmount()

    return Number(/"bottom":(\d+)/.exec(drawn)?.[1])
  }
  const one = await bottom()
  draft = 'one\ntwo\nthree'
  expect(await bottom()).toBe(one + 2)
})

test('in a small window a click pats the buddy, on a row of its own, and opens nothing', async ($, on) => {
  const { clock, placed, memoryOf } = await begin($, on, { collection: saveWith([lynx]), [`memory:${lynx.id}`]: memoryWith() })
  const viewport = { columns: 80, rows: 24 }
  await $.ui.mount(beside({ maxColumns: 0, floatRows: 8, floatColumns: 40 }, viewport)).then(ui => ui.unmount(), () => undefined)
  const band = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 6, bodyColumns: 80, scroll: { offset: 0, bodyRows: 6 }, view: {} }
  const ui = await mounted($, { ...pane, component: 'AbovePrompt', requestId: undefined, viewport, props: band })
  expect(await ui.find({ type: 'Text', text: 'Paddle' })).toBeDefined()
  const before = memoryOf(lynx.id).pats
  await ui.pointer({ in: 'buddy', type: 'down', button: 'left', x: 1, y: 0 } as never)
  await clock.settle()
  expect(memoryOf(lynx.id).pats).toBe(before + 1)
  expect(placed).toHaveLength(0)
  await ui.unmount()
})

test('a prestige asks first, keeps the memory, and writes it in the diary', async ($, on) => {
  const bond = { points: 900, day: '', earned: 0, pats: 0, whispers: 0 }
  const { saved, memoryOf } = await begin($, on, { collection: saveWith([lynx], { bonds: { [lynx.id]: bond } }), [`memory:${lynx.id}`]: memoryWith({ notes: [{ text: 'likes tea', score: 4 }] }) })
  const ui = await mounted($, pane)
  await ui.key(key('p'))
  expect(await seen(ui, 'dex')).toContain('Prestige Paddle?')
  await ui.key(key('n'))
  expect(saved().pets[0]?.rarity).toBe(lynx.rarity)
  await ui.key(key('p'))
  await ui.key(key('y'))
  expect(saved().pets[0]?.rarity).toBe(lynx.rarity + 1)
  expect(saved().bonds[lynx.id]?.points).toBe(0)
  expect(memoryOf(lynx.id).notes).toHaveLength(1)
  expect(memoryOf(lynx.id).diary.map(line => line.id)).toContain(`prestige:${lynx.rarity + 1}`)
  await ui.unmount()
})

test('no part of a long line is wider than the status line', async ($, on) => {
  const long = 'the river keeps a list of every stone that ever skipped it, and reads it out on quiet nights.'
  const { clock } = await begin($, on, { collection: saveWith([lynx]) }, { reply: long })
  await $.ui.mount(beside()).then(ui => ui.unmount())
  await $.command.run(run('whisper', 'hi'))
  await clock.settle()
  const said = new Set<string>()
  for (let i = 0; i < 40; i++) {
    const text = await spoken($)
    expect([...text].length).toBeLessThanOrEqual(60)
    const part = long.split(' ').filter(word => text.includes(word))
    part.forEach(word => said.add(word))
    await clock.advance(250)
  }
  expect(said.size).toBe(new Set(long.split(' ')).size)
})

const glad = (id: string) => ({ [id]: { joy: 100, craft: 100, day: '2026-03-10' } })
const EVERY = 6 * 60_000

test('a happy buddy gives what it thinks of when it likes, says so, and it warms the egg', async ($, on) => {
  const world = await begin($, on, { collection: saveWith([lynx], { egg: cold, moods: glad(lynx.id) }), [`memory:${lynx.id}`]: memoryWith() }, { reply: 'Look what I found.\nGIFT: A pocket thunderstorm.' })
  const { clock, held, saved, memoryOf, calls } = world
  const beside_ = await mounted($, beside())
  const start = saved()
  // One gift in 20 is golden at the most.
  for (let i = 0; i < 20 && saved().gifts.length === 0; i++) {
    held.set('collection', { ...start, rev: saved().rev })
    await $.prompt.submit({ text: 'go on', origin: { kind: 'composer' } } as never)
  await $.turn.complete(turn())
    await clock.advance(EVERY)
  }
  const { level } = saved().gifts[0]!
  expect(saved().gifts).toEqual([{ n: 1, text: 'a pocket thunderstorm', level, from: 'Paddle', on: '2026-03-10' }])
  expect(saved().moods[lynx.id]?.joy).toBeLessThan(100)
  expect(calls[0]?.prompt).toContain('You have a small gift')
  expect(memoryOf(lynx.id).diary.map(line => line.id)).toContain('gift')
  const warmth = saved().egg!.warmth
  const ui = await mounted($, pane)
  await ui.key(key('g'))
  expect(await seen(ui, 'dex')).toContain('A pocket thunderstorm')
  await ui.key(key('return'))
  expect(saved().gifts).toEqual([])
  expect(saved().egg?.warmth).toBe(warmth + level)
  await ui.unmount()
  await beside_.unmount()
})

test('without a model it gives something ready-made by chance, and a golden find readies the egg', { options: { talk: 'quiet' }, timeoutMs: 60_000 }, async ($, on) => {
  const { clock, held, saved, calls } = await begin($, on, { collection: saveWith([lynx], { egg: cold, moods: glad(lynx.id) }) })
  const start = saved()
  const found = { gift: '', golden: false }
  for (let i = 0; i < 2_000 && !(found.gift && found.golden); i++) {
    held.set('collection', { ...start, rev: saved().rev })
    await $.turn.complete(turn({ answer: '' }))
    await clock.settle()
    found.gift ||= saved().gifts[0]?.text ?? ''
    if (!saved().egg?.ready) continue
    found.golden = true
    expect(saved()).toMatchObject({ egg: { ready: true }, gifts: [] })
    expect(await spoken($)).toContain('golden')
  }
  expect(PLAIN_GIFTS.some(gift => gift === found.gift)).toBe(true)
  expect(found.golden).toBe(true)
  expect(calls).toHaveLength(0)
})

test('the buddy tells that the egg is ready, in its bubble', async ($, on) => {
  const { clock } = await begin($, on, { collection: saveWith([lynx], { egg: { warmth: 21, ready: false } }) })
  expect(await spoken($)).not.toContain('egg')
  await $.tool.call({ tool: 'Bash', command: 'git commit -m x' })
  await clock.settle()
  expect(await spoken($)).toMatch(/egg/)
})

test('with talk off the buddy tells nothing of the egg', { options: { talk: 'off' } }, async ($, on) => {
  await begin($, on, { collection: saveWith([lynx], { egg: warmEgg }) })
  expect(await spoken($)).not.toContain('egg')
})

test('a merge asks first, and the twin takes its memory with it', async ($, on) => {
  const [big, twin] = [{ ...lynx, rarity: 4 }, petOfKind('winter/lynx.2', { name: 'Biscuit', rarity: 4 })]
  const { saved, held, memoryOf } = await begin($, on, { collection: saveWith([big, twin]), [`memory:${big.id}`]: memoryWith(), [`memory:${twin.id}`]: memoryWith() })
  const ui = await mounted($, pane)
  await ui.key(key('m'))
  expect(await seen(ui, 'dex')).toContain('Merge Biscuit into Paddle?')
  await ui.key(key('n'))
  expect(saved().pets).toHaveLength(2)
  await ui.key(key('m'))
  await ui.key(key('y'))
  expect(saved().pets).toEqual([{ ...big, shiny: true }])
  expect(held.has(`memory:${twin.id}`)).toBe(false)
  expect(memoryOf(big.id).diary.map(line => line.id)).toContain('merged')
  // Its own scene: any key goes to the card, and the next one leaves it.
  await ui.key(key('z'))
  expect(await seen(ui, 'dex')).toContain('now shiny')
  await ui.key(key('z'))
  expect(await seen(ui, 'dex')).toContain('shiny legendary lynx')
  await ui.unmount()
})

test('now and then a friend comes out to play without a word or a request, and goes back to bed', async ($, on) => {
  const { clock, calls } = await begin($, on, { collection: saveWith([lynx, cat]) })
  const target = beside()
  const ui = await mounted($, target)
  let friend: string | undefined
  // By chance, about every tenth minute.
  for (let minute = 0; minute < 200 && !friend; minute++) {
    await $.prompt.submit({ text: 'go on', origin: { kind: 'composer' } } as never)
    const before = calls.length
    await clock.advance(60_000)
    const drawn = JSON.stringify(await ui.drawn())
    if (!drawn.includes('"when":"play"')) continue
    friend = /"friend":\{"id":"([^"]+)"/.exec(drawn)?.[1]
    expect(calls.length).toBe(before)
  }
  expect(friend).toBe(cat.id)
  for (let i = 0; i < 10; i++) await ui.advance(100)
  expect(await seen(ui, 'buddy')).toMatch(/Biscuit +Paddle/)
  // In steps finer than its timers, which would run late otherwise.
  let more = 0
  while (more < 20_000 && (await seen(ui, 'buddy')).includes('Biscuit')) for (let i = 0; i < 25; i++, more += 10) await ui.advance(10)
  expect(more).toBeGreaterThan(12_500)
  expect(more).toBeLessThan(16_000)
  expect(await seen(ui, 'buddy')).not.toContain('Biscuit')
  await ui.unmount()
})

test('beside the prompt a line about rainbows is a rainbow and the others have the colour of their topic, in every window', async ($, on) => {
  let reply = ''
  const { clock } = await begin($, on, { collection: saveWith([lynx]) }, { reply: async () => reply })
  for (const [line, least, ansi, color] of [['what a rainbow!', 8, '\u001b[38;2;', '#ee6352'], ['i hear the egg.', 1, '\u001b[32m', 'success'], ['how legendary.', 1, '\u001b[38;5;220m', 'warning'], ['a gift, for you.', 1, '\u001b[36m', 'cyan']] as const) {
    reply = line
    const big = await mounted($, beside())
    await $.command.run(run('whisper', 'hi'))
    await clock.settle()
    expect(await spoken($)).toContain(line)
    expect(statusText.split(ansi).length - 1).toBeGreaterThanOrEqual(least)
    await big.unmount()
    const small = await mounted($, beside({ maxColumns: 0, floatRows: 2, floatColumns: 60 }, low))
    expect(JSON.stringify(await small.drawn())).toContain(`"color":"${color}"`)
    await small.unmount()
    await clock.advance(20_000)
  }
})

test('another buddy speaks in blue after its name, and the one that is here before and after it in grey', async ($, on) => {
  const reply = (call: number) => Promise.resolve(['Let me ask.\nVISIT Biscuit: comfy in there?', 'Very comfy.', 'Told you so.'][call - 1] ?? '')
  const { clock } = await begin($, on, { collection: saveWith([lynx, cat], { egg: cold }), [`memory:${lynx.id}`]: memoryWith(), [`memory:${cat.id}`]: memoryWith() }, { reply })
  const ui = await mounted($, beside())
  await $.command.run(run('whisper', 'is Biscuit comfy in bed?'))
  await clock.settle()
  const heard: string[] = []
  for (let i = 0; i < 40; i++) {
    await spoken($)
    const words = statusText.slice('[OWN]'.length).trim()
    if (words && heard.at(-1) !== words) heard.push(words)
    await clock.advance(250)
  }
  const voices = heard.map(words => [words.includes('\u001b[38;2;95;175;255m') ? 'blue' : 'grey', words.replace(/\u001b\[[\d;]*m/g, '')])
  expect(voices.map(([color]) => color)).toEqual(['grey', 'blue', 'grey'])
  expect(voices.map(([, words]) => words)).toEqual([expect.stringContaining('Let me ask.'), expect.stringContaining('Biscuit: Very comfy.'), expect.stringContaining('Told you so.')])
  await ui.unmount()
})

/** Clicks the middle of a button by its label, as the drawing sets it. */
const presser = (ui: Awaited<ReturnType<typeof mounted>>, columns = 80) => async (label: string) => {
  const rows = (await seen(ui, 'dex')).match(new RegExp(`[\\s\\S]{1,${columns}}`, 'g')) ?? []
  const y = rows.findIndex(row => row.includes(` ${label} `))
  expect(y, label).toBeGreaterThanOrEqual(0)
  await ui.pointer(click((rows[y] ?? '').indexOf(` ${label} `) + 2, y))
}

test('the mouse opens tabs and presses buttons, and one that cannot work says why', async ($, on) => {
  const gifts = ['a red hat', 'a blue hat'].map((text, i) => ({ n: i + 1, text, level: 3, from: 'Paddle', on: '2026-03-10' }))
  const { saved } = await begin($, on, { collection: saveWith([lynx, cat], { egg: cold, gifts }), [`memory:${lynx.id}`]: memoryWith(), [`memory:${cat.id}`]: memoryWith() })
  const ui = await mounted($, pane)
  const pressed = presser(ui)
  await pressed('Gifts 2')
  expect(await seen(ui, 'dex')).toContain('A blue hat')
  // A click on the second card picks it; the button uses it.
  await ui.pointer(click(24, 5))
  expect(await seen(ui, 'dex')).toContain('A red hat')
  await pressed('Warm the egg')
  expect(saved().egg?.warmth).toBe(3)
  expect(saved().gifts.map(gift => gift.text)).toEqual(['a blue hat'])
  await pressed('Help')
  expect(await seen(ui, 'dex')).toContain('Work finds an egg')
  await pressed('Buddies')
  await ui.key(key('n'))
  await pressed('Trade it in')
  expect(await seen(ui, 'dex')).toContain('for 8 warmth?')
  await pressed('Keep')
  await pressed('Pick')
  expect(saved().active).toBe(cat.id)
  await pressed('Send home')
  expect(saved().active).toBe(null)
  await ui.unmount()
})

test('a tab opens at once while a question stands open, and nothing is traded', async ($, on) => {
  const { saved } = await begin($, on, { collection: saveWith([lynx, cat], { egg: null }), [`memory:${lynx.id}`]: memoryWith(), [`memory:${cat.id}`]: memoryWith() })
  const ui = await mounted($, pane)
  const pressed = presser(ui)
  await ui.key(key('n'))
  await pressed('Trade it in')
  expect(await seen(ui, 'dex')).toContain('for an egg?')
  await pressed('Help')
  expect(await seen(ui, 'dex')).toContain('Work finds an egg')
  await pressed('Buddies')
  expect(await seen(ui, 'dex')).not.toContain('for an egg?')
  expect(saved().pets).toHaveLength(2)
  await ui.unmount()
})

const LID = '.----------.'
const DRAWN = ['DESCRIPTION: It hums when rain is near.', 'STAT: wisdom', 'ART:', LID, '|          |', "'----------'", 'COLOURS:', 'RRRRRRRRRRRR', 'R..........R', 'RRRRRRRRRRRR'].join('\n')

test('opening the gifts has the model draw those without a picture, once, and one given to a buddy raises its stat', async ($, on) => {
  const gifts = [{ n: 1, text: 'a tiny whistle', level: 7, from: 'Paddle', on: '2026-03-10' }]
  const { saved, held, calls, clock } = await begin($, on, { collection: saveWith([lynx], { egg: cold, gifts }), [`memory:${lynx.id}`]: memoryWith() }, { reply: DRAWN })
  const ui = await mounted($, pane)
  await ui.key(key('g'))
  await clock.advance(1_000)
  expect(saved().gifts[0]).toMatchObject({ stat: 'wisdom', about: 'It hums when rain is near.', art: expect.stringContaining(LID) })
  expect(calls.filter(call => call.prompt.includes('a tiny whistle'))).toHaveLength(1)
  const shown = await seen(ui, 'dex')
  for (const words of ['It hums when rain is near.', '2026-03-10', 'Rare: +3 wisdom, or 7 egg warmth']) expect(shown).toContain(words)
  // Drawn again on request, it keeps the stat it had.
  held.set('collection', { ...saved(), gifts: saved().gifts.map(gift => ({ ...gift, art: `<<<<>>>>${' '.repeat(52)}`, ink: '.'.repeat(60), stat: 'wisdom' })) })
  await $.turn.complete(turn())
  await ui.key(key('r'))
  await clock.advance(1_000)
  expect(saved().gifts[0]).toMatchObject({ stat: 'wisdom', art: expect.stringContaining(LID) })
  expect(await seen(ui, 'dex')).not.toContain('Drawing it again')
  await ui.key(key('s'))
  expect(saved().pets[0]?.stats).toEqual([50, 60, 40, 33, 20])
  expect(saved().gifts).toEqual([])
  // Only the turn above warmed the egg.
  expect(saved().egg?.warmth).toBe(1)
  await ui.unmount()
})

test('pressing twice before the save is written uses one gift, and a gift that comes while another is drawn is drawn too', async ($, on) => {
  const gifts = ['a red hat', 'a blue hat'].map((text, i) => ({ n: i + 1, text, level: 1, stat: 'chaos', from: 'Paddle', on: '2026-03-10' }))
  let opens = () => {}
  const waiting = new Promise<void>(resolve => (opens = resolve))
  const { saved, held, calls, clock, gate } = await begin(
    $, on, { collection: saveWith([lynx], { egg: cold, gifts }), [`memory:${lynx.id}`]: memoryWith() },
    { reply: async call => (call <= 2 ? (await waiting, DRAWN) : DRAWN) },
  )
  const ui = await mounted($, pane)
  await ui.key(key('g'))
  await ui.key(key('end'))
  let write = () => {}
  gate.opens = new Promise<void>(resolve => (write = resolve))
  await ui.key(key('s'))
  await ui.key(key('s'))
  await ui.key(key('return'))
  write()
  gate.opens = undefined
  await clock.advance(1_000)
  expect(saved().gifts.map(gift => gift.text)).toEqual(['a blue hat'])
  expect(saved().pets[0]?.stats[2]).toBe(41)
  held.set('collection', { ...saved(), gifts: [...saved().gifts, { n: 3, text: 'a green hat', level: 1, from: 'Paddle', on: '2026-03-10' }] })
  await $.turn.complete(turn())
  opens()
  await clock.advance(5_000)
  expect(calls.some(call => call.prompt.includes('a green hat'))).toBe(true)
  expect(saved().gifts.every(gift => gift.art)).toBe(true)
  await ui.unmount()
})

test('a drawing that does not fit is tried once more, and then says so and keeps the old one', async ($, on) => {
  const old = { art: `<<<<>>>>${' '.repeat(52)}`, ink: '.'.repeat(60), stat: 'wisdom' }
  const gifts = [{ n: 1, text: 'a tiny whistle', level: 1, from: 'Paddle', on: '2026-03-10', ...old }]
  const { saved, calls, clock } = await begin(
    $, on, { collection: saveWith([lynx], { egg: cold, gifts }), [`memory:${lynx.id}`]: memoryWith() },
    { reply: async call => (call === 4 ? DRAWN : DRAWN.replace(LID, `${LID}-----`)) },
  )
  const ui = await mounted($, pane)
  await ui.key(key('g'))
  await ui.key(key('r'))
  await clock.advance(1_000)
  expect(calls).toHaveLength(2)
  expect(saved().gifts[0]?.art).toBe(old.art)
  expect(await seen(ui, 'dex')).toContain('did not work out')
  await ui.key(key('r'))
  await clock.advance(1_000)
  expect(calls).toHaveLength(4)
  expect(saved().gifts[0]?.art).toContain(LID)
  expect(await seen(ui, 'dex')).not.toContain('did not work out')
  await ui.unmount()
})

test('gifts turn page by page, by key and by button, and start again after the last', async ($, on) => {
  const art = { art: '\\/'.repeat(56), ink: 'RW'.repeat(56), stat: 'chaos', about: 'Nice.' }
  const gifts = Array.from({ length: 8 }, (_, i) => ({ n: i + 1, text: `gift number ${i + 1}`, level: 1, from: 'Paddle', on: '2026-03-10', ...art }))
  await begin($, on, { collection: saveWith([lynx], { egg: cold, gifts }), [`memory:${lynx.id}`]: memoryWith() })
  const ui = await mounted($, pane)
  await ui.resize({ columns: 96, rows: 30 })
  await ui.key(key('g'))
  const shown = async () => (await seen(ui, 'dex')).match(/Page \d of \d|Gift number \d/g)
  expect(await shown()).toEqual(['Gift number 8', 'Page 1 of 2'])
  await presser(ui, 96)('Next page')
  expect(await shown()).toEqual(['Gift number 2', 'Page 2 of 2'])
  await ui.key(key('n'))
  expect(await shown()).toEqual(['Gift number 8', 'Page 1 of 2'])
  await ui.unmount()
})

test('an aurora is announced, and caught by a click on it, and another buddy grows a point closer', async ($, on) => {
  const gem = { ...lynx, shiny: true }
  const { saved, clock } = await begin($, on, { collection: saveWith([gem, cat]), [`memory:${gem.id}`]: memoryWith() })
  const ui = await mounted($, beside())
  const sky = click(20, 6)
  // Before the aurora is there, that spot is empty air.
  await ui.pointer(sky)
  expect(saved().bonds).toEqual({})
  for (let i = 0; i < 270; i++) await ui.advance(100)
  expect(await seen(ui, 'buddy')).toMatch(/┃/)
  // A line can be shown in parts, so its first words have to do.
  const says = async (moment: ReadyMoment) => {
    await clock.settle()
    const words = await spoken($)

    return readyLines(gem, moment).some(line => words.includes(line.slice(0, 12)))
  }
  expect(await says('aurora')).toBe(true)
  await ui.pointer(sky)
  expect(saved().bonds[cat.id]?.points).toBe(1)
  expect(saved().bonds[gem.id]).toMatchObject({ pats: 1, points: 4 })
  // One joy for the pat, the rest for the light.
  expect(saved().moods[gem.id]).toMatchObject({ joy: 51, craft: 25 })
  expect(await says('caught')).toBe(true)
  await ui.pointer(click(31, 13))
  expect(saved().bonds[cat.id]?.points).toBe(1)
  expect(saved().bonds[gem.id]).toMatchObject({ pats: 2 })
  await ui.unmount()
})

for (const rarity of [3, 4]) {
  test(`a commit sends sparks out of a buddy only when it is legendary: ${rarity}`, async ($, on) => {
    const { clock } = await begin($, on, { collection: saveWith([{ ...lynx, rarity }]), [`memory:${lynx.id}`]: memoryWith() })
    const ui = await mounted($, beside())
    await $.tool.call({ tool: 'Bash', command: 'git commit -m x' })
    await clock.settle()
    await ui.redraw(beside()['props'] as never)
    for (let i = 0; i < 4; i++) await ui.advance(100)
    expect(((await seen(ui, 'buddy')).match(/✦/g) ?? []).length > 3).toBe(rarity === 4)
    await ui.unmount()
  })
}

test('after a catch another shiny buddy, or another window, has to wait for its aurora', async ($, on) => {
  const [gem, other] = [{ ...lynx, shiny: true }, { ...cat, shiny: true }]
  await begin($, on, { collection: saveWith([other, gem], { skyAt: NOW - 100_000 }), [`memory:${other.id}`]: memoryWith() })
  const ui = await mounted($, beside())
  for (let i = 0; i < 1_650; i++) await ui.advance(100)
  expect(await seen(ui, 'buddy')).not.toMatch(/┃/)
  // It comes after that, give or take what the ticks round up.
  let isLit = false
  for (let i = 0; i < 20 && !isLit; i++) {
    for (let k = 0; k < 30; k++) await ui.advance(100)
    isLit = (await seen(ui, 'buddy')).includes('┃')
  }
  expect(isLit).toBe(true)
  await ui.unmount()
})

test('with talk off an aurora comes and is caught without a word', { options: { talk: 'off' } }, async ($, on) => {
  const { saved, clock } = await begin($, on, { collection: saveWith([{ ...lynx, shiny: true }, cat]), [`memory:${lynx.id}`]: memoryWith() })
  const ui = await mounted($, beside())
  for (let i = 0; i < 270; i++) await ui.advance(100)
  await ui.pointer(click(31, 13))
  await clock.settle()
  expect(saved().bonds[cat.id]?.points).toBe(1)
  expect((await spoken($)).trim()).toBe('[OWN]')
  await ui.unmount()
})
