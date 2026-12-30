import { expect, test } from 'claude-code/testing'
import { drawBubble } from '../hooks/bubble'
import { ROAM, SPARE } from '../hooks/companion'
import { hats, kinds, moves, PARTY_HAT, SPRITE, type Step } from '../hooks/catalog'
import { Cells, DARK_RAINBOW, SHEEN } from '../hooks/cells'
import { buttonsOf, drawDex, layoutOf, shiftFor, type DexView } from '../hooks/dex'
import { tabsOf } from '../hooks/entry'
import { drawHatch, hatchLength, OUT_AT } from '../hooks/hatching'
import { Mood, PLAY_MS } from '../hooks/motion'
import { starsOf } from '../hooks/panel'
import { drawCompany, drawGhost, drawStrips, petStyle, poseStrips, withEyes } from '../hooks/pose'
import { drawAurora, drawHalo, drawMeteors, drawMeteorsInDex, drawNova, drawTrail, skyInDex } from '../hooks/shine'
import { drawMotes } from '../hooks/weather'
import type { PetMemory, PetRecord, PetSave } from '../types'

const SIZES = [[80, 24], [120, 40], [50, 20]] as const

const petOfKind = (id: string, more: Partial<PetRecord> = {}): PetRecord => ({
  id, name: 'Paddle', rarity: 2, shiny: false, eye: '·', hat: 'none', gender: 'boy', stats: [50, 60, 40, 30, 20], ...more,
})
const memory: PetMemory = {
  born: '2026-03-01', place: 'garden', pats: 3, commits: 0, rescues: 0, days: 2, lastDay: '', notes: [{ text: 'likes tea', score: 5 }],
  forever: ['my cat is Tofu'], diary: [{ id: 'hatched', on: '2026-03-01' }],
}
const [moose, cat] = [petOfKind('winter/moose'), petOfKind('spring/cat', { name: 'Biscuit' })]
const save: PetSave = {
  rev: 1, pets: [moose, cat], active: moose.id, egg: { warmth: 12, ready: false }, bonds: {}, day: '2026-03-10', turns: 0, turnDay: '', search: 0, dry: 0, strays: [], moods: {}, gifts: [],
}
const viewOf = (more: Partial<DexView> = {}): DexView => ({ save, south: false, cursor: moose.id, ms: 3_000, place: { page: 0, part: 0 }, today: '2026-03-10', memory, ...more })
const rowsOf = (cells: Cells) => cells.runs().map(line => line.map(run => run.text).join('').replaceAll('\u00a0', ' '))

type Strips = ReturnType<typeof poseStrips>
const stepsOf = (kind: (typeof kinds)[number]): Step[] => [
  ...kind.poses.map((_, pose) => ({ ms: 1, pose })),
  ...[...moves, ...kind.tricks].flatMap(move => move.steps),
]

test('every animal draws every step in every hat, on the floor or above it', { timeoutMs: 30_000 }, () => {
  // One list of complaints: an expect for each of so many steps would take a minute.
  const wrong: string[] = []
  for (const kind of kinds) {
    const [plainHat] = hats[kind.set].filter(hat => hat.id !== 'none')
    for (const step of stepsOf(kind)) {
      const [bare, worn, party] = ['none', plainHat!.id, PARTY_HAT.id].map(hat => poseStrips(kind, { eye: '·', hat }, step)) as [Strips, Strips, Strips]
      const name = `${kind.id} ${JSON.stringify(step)}`
      // Some steps show nothing: the animal is out of sight, or has sunk below the floor.
      const isMeantEmpty = step.rows?.every(row => !row.trim()) || (step.y ?? 0) > 0
      if (!isMeantEmpty && bare.length === 0) wrong.push(`${name} is empty`)
      const hatOf = (strips: Strips) => strips.filter(strip => strip.part === 'hat').map(({ y }) => y)
      if (String(hatOf(party)) !== String(hatOf(worn))) wrong.push(`${name} loses the party hat`)
      for (const { x, y, text } of [...bare, ...worn, ...party]) {
        if (y >= SPRITE.rows) wrong.push(`${name} sinks`)
        if (y < -12 || x < -30 || x + [...text].length > SPRITE.columns + 24) wrong.push(`${name} strays to ${x},${y}`)
        if (text.includes('¤')) wrong.push(`${name} lost its eyes`)
      }
    }
  }
  expect(wrong.slice(0, 5)).toEqual([])
})

test('hats sit on the head, and the party hat takes the place of any other', () => {
  for (const kind of kinds) {
    for (const hat of [...hats[kind.set].filter(one => one.id !== 'none'), PARTY_HAT]) {
      const strips = poseStrips(kind, { eye: '·', hat: hat.id })
      const worn = strips.filter(strip => strip.part === 'hat')
      const row = kind.hatY ?? 0
      if (kind.poses[0]?.[row]?.trim()) {
        expect(worn, kind.id).toHaveLength(0)
        continue
      }
      expect(worn, `${kind.id} ${hat.id}`).toHaveLength(1)
      expect(worn[0]!.y).toBe(row)
      const under = strips.find(strip => strip.part === 'body' && strip.y === row + 1)!
      const middle = worn[0]!.x + [...worn[0]!.text].length / 2
      expect(middle > under.x - 2 && middle < under.x + [...under.text].length + 2, `${kind.id} ${hat.id} is off its head`).toBe(true)
    }
  }
})

test('eyes change, and squeezed ones give way where they would not read', () => {
  expect(withEyes(['(¤ ¤)'], '^')).toEqual(['(^ ^)'])
  expect(withEyes(['(¤ ¤)'], '><')).toEqual(['(> <)'])
  expect(withEyes(['<(¤ ¤)>'], '><')).toEqual(['<(- -)>'])
})

test('the dex fits each window and keeps its keys in sight', () => {
  const ready: PetSave = { ...save, egg: { warmth: 25, ready: true } }
  const [big, twin] = [{ ...moose, rarity: 4 }, petOfKind('winter/moose.2', { name: 'Biscuit', rarity: 4 })]
  const views: Record<string, Partial<DexView>> = {
    found: {}, spring: { cursor: cat.id }, help: { tab: 'help' as const }, gifts: { tab: 'gifts', gift: 0, save: { ...save, gifts: [{ n: 1, text: 'a jar of quiet', level: 7, from: 'Paddle', on: '2026-03-09' }] } }, merge: { asking: { do: 'merge' as const, pet: big }, save: { ...save, pets: [big, twin] } }, beach: { south: true }, unfound: { cursor: 'winter/yak' }, 'egg ready': { save: ready }, 'no egg': { save: { ...save, egg: null, dry: 8 } }, glowing: { save: { ...save, dry: 3, egg: { warmth: 12, ready: false, glow: 2 } } }, galaxy: { save: { ...save, dry: 8, egg: { warmth: 12, ready: false, glow: 3 } } },
    trade: { asking: { do: 'trade' as const, pet: moose } }, prestige: { asking: { do: 'prestige' as const, pet: moose } }, stats: { place: { page: 1, part: 0 } }, memory: { place: { page: 2, part: 0 } }, diary: { place: { page: 3, part: 0 } }, birthday: { today: '2027-03-01' }, choice: { save: ready, choosing: 'spring' }, message: { message: 'The egg is not warm enough yet.' },
  }
  for (const [columns, rows] of [...SIZES, [36, 12], [250, 80], [20, 5]] as const) {
    for (const [name, view] of Object.entries(views)) {
      const drawn = rowsOf(drawDex(viewOf(view), columns, rows))
      expect(drawn.length <= rows && drawn.every(row => [...row].length <= columns), `${name} at ${columns}x${rows}`).toBe(true)
      if (columns < 48) continue
      const text = drawn.join('\n')
      const expected = { stats: 'debugging', gifts: 'A jar of quiet', merge: 'Merge Biscuit into Paddle?', trade: 'Trade Paddle for 8 warmth?', prestige: 'Prestige Paddle?', help: 'Work finds an egg', memory: 'my cat is', diary: '2026-03-01', birthday: 'Birthday today!', choice: '> Spring 2026 <', message: 'not warm enough', unfound: 'Not found yet' }[name] ?? (name === 'spring' ? 'Spring 2026' : 'Winter 2026')
      expect(text.includes(expected), `${name} at ${columns}x${rows} lacks "${expected}"`).toBe(true)
    }
  }
  const small = rowsOf(drawDex(viewOf(), 80, 24)).join('\n')
  const long = { ...save, gifts: [{ n: 1, text: `a ${'very '.repeat(10)}long hat`, level: 7, from: 'Buttercups', on: '2026-03-09' }] }
  expect(rowsOf(drawDex(viewOf({ tab: 'gifts', gift: 0, save: long }), 50, 20)).join('\n')).toMatch(/ hat [\s\S]*From\s+Buttercups/)
  expect(rowsOf(drawDex(viewOf({ tab: 'gifts', gift: 0, save: long }), 36, 12)).join('\n')).toContain('Gift 1 of 1')
  // The egg has its own section on the right, from top to bottom.
  const { nest, entry } = layoutOf(80, 24)
  expect(nest.x).toBeGreaterThan(entry.x + entry.columns)
  const section = small.split('\n').map(row => [...row].slice(nest.x).join('').trim()).filter(Boolean).join('|')
  expect(section).toMatch(/Your egg.*█{6,7}░{6,7}\|12 of 25 warmth/)
  expect(rowsOf(drawDex(viewOf(), 50, 20)).join('\n')).toContain('Egg █████░░░░░ 12/25')
  for (const words of ['Paddle ♂  with you', 'rare moose, ', 'Friendship 1 of 10', 'Still to find']) expect(small).toContain(words)
  const warm = rowsOf(drawDex(viewOf({ save: ready }), 80, 24)).join('\n')
  expect(warm).toContain('Ready to hatch')
})

test('no text of a gift runs into its buttons, whatever the window', () => {
  for (const columns of [48, 50, 56, 60, 68, 77, 78, 80, 91, 92, 96]) {
    for (let rows = 18; rows <= 30; rows++) {
      const view = viewOf({ tab: 'gifts', gift: 7, save: { ...save, gifts: Array.from({ length: 8 }, (_, i) => ({ text: `a ${'very '.repeat(10)}long hat`, level: 7, from: 'Buttercups', on: '2026-03-09', n: i + 1, about: 'so '.repeat(36) })) } })
      const drawn = rowsOf(drawDex(view, columns, rows))
      for (const { label, area } of buttonsOf(view, columns, rows).others) expect([...(drawn[area.y] ?? '')].slice(area.x, area.x + area.columns).join(''), `${columns}x${rows}`).toBe(` ${label} `)
      expect(buttonsOf(view, columns, rows).others.map(button => button.key), `${columns}x${rows}`).toContain('n')
      expect(drawn.join('\n'), `${columns}x${rows}`).toMatch(/Esc close/)
      const first = Math.min(...buttonsOf(view, columns, rows).others.map(button => button.area.y))
      expect((drawn[first] ?? '').trim(), `${columns}x${rows}`).toMatch(/^Give to/)
      expect(drawn[first] ?? '', `${columns}x${rows}`).not.toMatch(/so so|egg warmth|From|hat/)
    }
  }
})

test('the dex paints no background but in pixels, and uses red only for what is chosen', () => {
  for (const [columns, rows] of SIZES) {
    for (const view of [{}, { choosing: 'spring' as const }, { tab: 'help' as const }, { asking: { do: 'trade' as const, pet: moose } }, { cursor: 'winter/yak' }]) {
      const runs = drawDex(viewOf(view), columns, rows).runs().flat()
      expect(runs.filter(run => run.back !== undefined && !/^▀+$/.test(run.text))).toEqual([])
      expect(runs.filter(run => run.color === 'error').length).toBeLessThanOrEqual(3)
    }
  }
})

test('no page of an entry loses a word, at any size', () => {
  const held: PetSave = { ...save, pets: [{ ...moose, name: 'Buttercups', rarity: 4, shiny: true }] }
  for (const [columns, rows] of SIZES) {
    const { entry } = layoutOf(columns, rows)
    const read = (page: number) => {
      let all = ''
      for (let part = 0; part < 9; part++) {
        const drawn = rowsOf(drawDex(viewOf({ save: held, place: { page, part } }), columns, rows))
        all += `${drawn.map(row => [...row].slice(entry.x).join('').trim()).join(' ')} `
      }

      return all.replace(/ +/g, ' ')
    }
    for (const words of ['Buttercups ♂ with you', 'shiny legendary moose', 'Friendship 1 of 10', 'garden']) expect(read(0).includes(words), `${words} at ${columns}`).toBe(true)
    for (const words of ['debugging', 'snark', '3 pats']) expect(read(1).includes(words), `${words} at ${columns}`).toBe(true)
    expect(read(2)).toContain('Tofu')
    expect(read(2)).toContain('likes tea')
  }
})

test('the buttons show what can be done now, and none stands on another', () => {
  const labels = (view: Partial<DexView>, columns = 80, rows = 24) => buttonsOf(viewOf(view), columns, rows).others.map(({ label, isOff }) => (isOff ? `(${label})` : label))
  const ready: PetSave = { ...save, egg: { warmth: 25, ready: true } }
  const gifted: PetSave = { ...save, gifts: [{ n: 1, text: 'a hat', level: 1, from: 'Paddle', on: '' }] }
  expect(labels({})).toEqual(['Send home', 'Show all'])
  expect(labels({ cursor: cat.id })).toEqual(['Pick', 'Trade it in', 'Show all'])
  expect(labels({ cursor: cat.id, save: ready })).toContain('(Trade it in)')
  expect(labels({ cursor: 'winter/yak', isAll: true, save: ready })).toEqual(['Hatch', 'Only mine'])
  expect(labels({ save: gifted })).toEqual(['Send home', 'Use a gift', 'Show all'])
  expect(labels({ tab: 'gifts', save: gifted })).toEqual(['Give to Paddle', 'Warm the egg', 'Redraw'])
  expect(labels({ asking: { do: 'trade' as const, pet: moose } })).toEqual(['Trade', 'Keep'])
  const [one, two] = [{ ...cat, rarity: 4 }, { ...cat, id: 'spring/cat.2', rarity: 4 }]
  const all: PetSave = { ...ready, pets: [moose, one, two], bonds: { [one.id]: { points: 9_999, day: '', earned: 0, pats: 0, whispers: 0 } } }
  for (const [columns, rows] of [...SIZES, [78, 18], [250, 80]] as const) {
    const { tabs, others } = buttonsOf(viewOf({ save: all, cursor: one.id }), columns, rows)
    const drawn = rowsOf(drawDex(viewOf({ save: all, cursor: one.id }), columns, rows))
    expect(tabs).toHaveLength(3)
    for (const { label, area } of [...tabs, ...others]) {
      expect([...(drawn[area.y] ?? '')].slice(area.x, area.x + area.columns).join(''), `${label} at ${columns}`).toBe(` ${label} `)
    }
    for (const label of ['Merge', 'Hatch']) expect(others.map(button => button.label), `${label} at ${columns}`).toContain(label)
  }
})

test('the underline of the open page ends with its name', () => {
  for (const page of [0, 1, 2, 3]) {
    const lined = drawDex(viewOf({ place: { page, part: 0 } }), 80, 24).runs().flat().filter(run => run.underline)
    expect(lined.map(run => run.text)).toEqual([['Profile', 'Stats', 'Memory', 'Diary'][page]!])
  }
})

test('only a button that works now is solid, and the one under the mouse lights up', () => {
  const look = (view: Partial<DexView>, text: string) => drawDex(viewOf(view), 80, 24).runs().flat().find(run => run.text.replaceAll('\u00a0', ' ').startsWith(` ${text} `))
  const over = (label: string) => {
    const { x = 0, y = 0 } = buttonsOf(viewOf({ cursor: cat.id }), 80, 24).others.find(button => button.label === label)?.area ?? {}

    return { x, y }
  }
  expect(look({ cursor: cat.id }, 'Pick')).toMatchObject({ inverse: true, color: 'text' })
  expect(look({ cursor: cat.id, mouse: over('Pick') }, 'Pick')).toMatchObject({ inverse: true, color: 'error' })
  expect(look({ cursor: cat.id, save: { ...save, egg: { warmth: 25, ready: true } }, mouse: over('Trade it in') }, 'Trade it in')?.inverse).toBeFalsy()
  expect(look({}, 'Buddies')?.inverse).toBe(true)
  expect(look({}, 'Help')?.inverse).toBeFalsy()
})

test('the pet rests in the middle and steps aside no further than a move needs', () => {
  for (const [columns, rows] of SIZES) {
    const { screen } = layoutOf(columns, rows)
    for (const move of [...moves, ...kinds.flatMap(kind => kind.tricks)]) {
      const shift = shiftFor(move, screen)
      expect(shift >= 0 && Math.floor((screen.columns - SPRITE.columns) / 2) + shift + SPRITE.columns <= screen.columns, move.id).toBe(true)
    }
  }
})

test('the areas of the dex never overlap', () => {
  for (const [columns, rows] of SIZES) {
    const { screen, egg, list, missing, actions, entry, pageRow } = layoutOf(columns, rows)
    expect(screen.y + screen.rows).toBeLessThanOrEqual(entry.y)
    expect(entry.y + entry.rows).toBe(actions.y)
    expect(actions.y + actions.rows).toBe(pageRow)
    expect(list.y + list.rows).toBe(missing.y)
    expect(missing.y + missing.rows).toBe(pageRow)
    expect(egg.y > pageRow && egg.y < rows - 1).toBe(true)
    expect(list.x + list.columns + 1 < screen.x && entry.x + entry.columns <= columns).toBe(true)
    expect(tabsOf(entry).every(tab => tab.x + tab.columns <= entry.x + entry.columns)).toBe(true)
  }
})

test('a hatching draws at every moment, size, set and rarity, and ends on its card', () => {
  for (const [columns, rows] of [...SIZES, [36, 12]] as const) {
    for (const id of [moose.id, cat.id]) {
      for (let rarity = 0; rarity <= 4; rarity++) {
        const pet = petOfKind(id, { rarity })
        for (let ms = 0; ms <= hatchLength(rarity); ms += 170) {
          const drawn = rowsOf(drawHatch(pet, false, ms, columns, rows))
          expect(drawn.length <= rows && drawn.every(row => [...row].length <= columns)).toBe(true)
        }
        expect(rowsOf(drawHatch(pet, false, OUT_AT - 1, columns, rows)).join('')).not.toContain('Paddle')
        if (rows >= 20) expect(rowsOf(drawHatch(pet, false, 60_000, columns, rows)).join('')).toContain('Paddle')
      }
    }
  }
})

test('a bubble stays inside its cells and holds the whole line', () => {
  for (const text of ['ok', 'commas and semicolons '.repeat(6).slice(0, 120).trim(), 'a line of some length that has to wrap around', 'word '.repeat(32).trim(), 'x'.repeat(160)]) {
    const cells = new Cells(38, 16)
    const area = drawBubble(cells, text, { right: 38, foot: 10, tail: 31 })
    expect(area.x >= 0 && area.y >= 0 && area.x + area.columns <= 38, text).toBe(true)
    const said = rowsOf(cells).join('').replace(/[^a-z]/g, '')
    expect(said, text).toContain(text.replace(/ /g, ''))
  }
})

test('a mood rests, dozes, wakes and never moves when still', () => {
  const kind = kinds[0]!
  const mood = new Mood(kind, { falls: 'flake' }, Math.random)
  for (let i = 0; i < 4_000; i++) {
    const due = mood.nextDue()
    if (due === undefined) break
    expect(due).toBeGreaterThan(mood.now)
    mood.advance(due)
  }
  expect(mood.now).toBeGreaterThan(120_000)
  mood.nudge('typing')
  expect(mood.isDozing).toBe(false)
  mood.pat()
  expect(mood.motes.some(mote => mote.kind === 'heart')).toBe(true)
  mood.nudge('birthday')
  expect(mood.motes.some(mote => mote.kind === 'confetti')).toBe(true)
  drawMotes(new Cells(30, 12), mood.motes, mood.now + 500, 15, 8)

  const still = new Mood(kind, {}, Math.random, true)
  expect(still.nextDue()).toBeUndefined()
  for (const when of ['typing', 'error', 'longTool', 'levelUp', 'birthday'] as const) still.nudge(when)
  still.pat()
  expect(still.motes).toHaveLength(0)
  expect(still.view()).toEqual({ step: undefined, eyes: '^' })
})

test('the short list names only the buddies found, and counts the rest', () => {
  const mine = rowsOf(drawDex(viewOf(), 80, 24)).join('\n')
  expect(mine).not.toContain('???')
  expect(mine).toMatch(/Spring 2026 +\d+/)
  const all = rowsOf(drawDex(viewOf({ isAll: true }), 80, 24)).join('\n')
  expect(all).toContain('???')
  expect(all).not.toContain('Still to find')
  // Before the first buddy there is nothing to list but what can be found.
  expect(rowsOf(drawDex(viewOf({ save: { ...save, pets: [], active: null } }), 80, 24)).join('\n')).toContain('???')
})

test('an inverted name does not colour the blanks after it', () => {
  const cells = new Cells(8, 1)
  cells.put(0, 0, 'Moss', { inverse: true })
  expect(cells.runs()[0]!.map(({ text, inverse }) => [text, !!inverse])).toEqual([['Moss', true], ['    ', false]])
})

test('the profile tells where a buddy was found, in a folder or in a story', () => {
  const told = (place: string) => rowsOf(drawDex(viewOf({ memory: { ...memory, place } }), 119, 30)).join('\n')
  expect(told('secret-garden')).toMatch(/Found \S+ in secret-garden/)
  expect(told('while building a safe haven')).toMatch(/Found \S+ while building a safe haven/)
})

test('no answer stands where the button that asks for it was, and help fits the smallest window', () => {
  const [one, two] = [{ ...cat, rarity: 4 }, { ...cat, id: 'spring/cat.2', rarity: 4 }]
  const all: PetSave = { ...save, egg: null, pets: [moose, one, two] }
  for (let columns = 48; columns <= 130; columns++) {
    for (const rows of [18, 22, 24, 30]) {
      const asking = buttonsOf(viewOf({ save: all, cursor: one.id }), columns, rows).others.map(button => button.area.y)
      for (const question of [{ asking: { do: 'trade' as const, pet: one } }, { asking: { do: 'prestige' as const, pet: moose } }, { asking: { do: 'merge' as const, pet: one } }]) {
        const answers = buttonsOf(viewOf({ save: all, cursor: one.id, ...question }), columns, rows).others
        expect(answers).toHaveLength(2)
        for (const { area, key } of answers) {
          expect(asking, `${key} at ${columns}x${rows}`).not.toContain(area.y)
        }
      }
    }
  }
  const asked = rowsOf(drawDex(viewOf({ save: all, cursor: one.id, asking: { do: 'prestige' as const, pet: moose } }), 48, 18)).join('\n')
  expect(asked).toMatch(/Diary and memories stay\.[\s\S]* Prestige  Y\s+Back  N/)
  const help = rowsOf(drawDex(viewOf({ tab: 'help' }), 48, 18))
  expect(help.at(-1)?.trim()).toBe('Esc close')
  expect(help.join(' ')).toMatch(/next\s+buddy/)
  expect(rowsOf(drawDex(viewOf(), 80, 24)).join(' ')).not.toContain('BuddyDex')
  expect(rowsOf(drawDex(viewOf({ cursor: cat.id }), 36, 12)).join(' ')).toContain('? help')
})

/** Runs the mood of a special buddy and gives what `watch` sees at each step. */
function watchMood(isStill: boolean, untilMs: number, watch: (mood: Mood) => void, special: 'isShiny' | 'isLegendary' = 'isShiny'): Mood {
  const mood = new Mood(kinds[0]!, {}, Math.random, isStill)
  mood[special] = true
  while (mood.now < untilMs) {
    const due = mood.nextDue()
    if (due === undefined || due > untilMs) break
    expect(due).toBeGreaterThan(mood.now)
    mood.advance(due)
    watch(mood)
  }

  return mood
}

test('a shiny buddy shines and sees an aurora about every five minutes, and is not redrawn all the time', () => {
  const [bands, skies] = [new Set<number>(), new Set<number>()]
  let draws = 0
  watchMood(false, 1_800_000, mood => {
    draws++
    if (mood.shineAge !== undefined) bands.add(Math.round(mood.now - mood.shineAge))
    if (mood.auroraAge !== undefined) skies.add(Math.round(mood.now - mood.auroraAge))
  })
  expect(bands.size).toBeGreaterThan(170)
  expect(bands.size).toBeLessThan(300)
  const starts = [...skies]
  expect(starts.length).toBeGreaterThan(4)
  for (const [i, start] of starts.slice(1).entries()) expect(Math.abs(start - starts[i]! - 307_000)).toBeLessThan(31_000)
  expect(draws).toBeLessThan(12_000)
})

test('an aurora is caught once, by a pat while it is there', () => {
  for (const isStill of [false, true]) {
    let caught = 0
    watchMood(isStill, 40_000, one => {
      if (one.auroraAge === undefined) return
      if (one.pat()) caught++
      expect(one.pat()).toBe(false)
    })
    expect(caught, `still: ${isStill}`).toBe(1)
  }
})

test('the ghost of a shiny buddy steps out for an aurora, a pat, good work and a nap, and home when the light is caught', () => {
  const outs = new Set<number>()
  const mood = watchMood(false, 27_000, one => {
    if (one.auroraAge !== undefined) outs.add(one.mirage?.out ?? 0)
  })
  expect(Math.max(...outs)).toBe(1)
  expect(mood.pat()).toBe(true)
  mood.advance(mood.now + 750)
  expect([mood.auroraAge, mood.mirage?.out ?? 0]).toEqual([undefined, 0])
  mood.pat()
  mood.advance(mood.now + 1_000)
  expect(mood.mirage).toMatchObject({ out: 1, isDouble: false })
  mood.nudge('success')
  expect(mood.mirage).toMatchObject({ out: 1, isDouble: true })
  // Good work alone brings out both, also from a buddy at rest.
  for (let n = 0; n < 30; n++) {
    const resting = watchMood(false, 9_000, () => {})
    resting.nudge('success')
    const end = resting.now + 1_000
    for (let due = resting.nextDue()!; due <= end; due = resting.nextDue()!) resting.advance(due)
    expect(resting.mirage).toMatchObject({ out: 1, isDouble: true })
  }
  // A pat wakes a dozing one, and its ghost stays where it is.
  const dozing = watchMood(false, 400_000, () => {})
  while (!dozing.isDozing || dozing.mirage?.out !== 1 || dozing.auroraAge !== undefined) dozing.advance(dozing.nextDue()!)
  dozing.pat()
  expect(dozing.mirage?.out).toBe(1)
  let hasWatched = false
  watchMood(false, 400_000, one => {
    if (one.isDozing) hasWatched ||= one.mirage?.isAwake === true && one.mirage.out === 1
  })
  expect(hasWatched).toBe(true)
})

test('the ghost is a shiny thing and the sparks are a legendary one, and with reduced motion neither moves', () => {
  for (const isStill of [false, true]) {
    for (const special of ['isShiny', 'isLegendary', undefined] as const) {
      const mood = new Mood(kinds[0]!, {}, Math.random, isStill)
      if (special) mood[special] = true
      mood.pat()
      mood.nudge('success')
      const isGold = special === 'isLegendary' && !isStill
      expect([mood.isOrbited, mood.nova !== undefined]).toEqual([isGold, isGold])
      if (!isGold) expect(mood.trail).toEqual([])
      mood.advance(1_000)
      expect(mood.mirage !== undefined).toBe(special === 'isShiny' && !isStill)
      mood.advance(3_100)
      expect(mood.shineAge !== undefined).toBe(special === 'isShiny' && !isStill)
    }
  }
})

test('ghosts never overlap the buddy or each other, and stand whole beside it once they are out', { timeoutMs: 30_000 }, () => {
  const wrong: string[] = []
  for (const kind of kinds) {
    const rest = poseStrips(kind, { eye: '·', hat: PARTY_HAT.id })
    const inkOf = (cells: Cells) => rowsOf(cells).flatMap((row, line) => [...row].flatMap((glyph, x) => (glyph === ' ' ? [] : [`${x},${line}`])))
    const drawn = (body: Strips, out: number, count: number, left: number) => {
      const cells = new Cells(ROAM + SPRITE.columns + SPARE, SPRITE.rows)
      drawCompany(cells, body, { x: left, y: 0 }, { ghost: { strips: rest, rest, out, count } }, 0)

      return inkOf(cells)
    }
    const alone = drawn([], 0, 1, ROAM).length
    if (drawn(rest, 1, 1, ROAM).length !== alone || drawn(rest, 1, 2, ROAM).length !== alone * 2) wrong.push(`${kind.id} is not whole`)
    // Side by side: no blank column between the ghosts and the buddy, and none shared.
    const columnsOf = (spots: string[]) => spots.map(spot => Number(spot.split(',')[0]))
    const [ink, ghosts] = [rest.flatMap(({ x, text }) => [ROAM + x, ROAM + x + [...text].length - 1]), columnsOf(drawn(rest, 1, 2, ROAM))]
    const width = Math.max(...ink) - Math.min(...ink) + 1
    if (Math.max(...ghosts) !== Math.min(...ink) - 1 || Math.min(...ghosts) !== Math.min(...ink) - 2 * width) wrong.push(`${kind.id} has a gap`)
    // Only the columns a step takes matter here, so each set of them is drawn once.
    const bodies = new Map(stepsOf(kind).map(step => {
      const body = poseStrips(kind, { eye: '·', hat: 'none' }, step)

      return [String([...new Set(body.flatMap(({ x, text }) => [x, x + [...text].length]))].sort((a, b) => a - b)), body]
    }))
    for (const body of bodies.values()) {
      for (const [out, left] of [[0, ROAM], [0.5, ROAM], [1, ROAM], [1, 5]] as const) {
        const columns = new Set(drawn(body, out, 2, left).map(spot => Number(spot.split(',')[0])))
        const isHit = body.some(({ x, text }) => [...text].some((_, i) => columns.has(left + x + i)))
        if (isHit) wrong.push(`${kind.id} at ${out} with room ${left}`)
      }
    }
  }
  expect(wrong.slice(0, 5)).toEqual([])
})

test('a friend stands between the buddy and its ghost, and nobody overlaps on the way', () => {
  const [me, friend] = [poseStrips(kinds[1]!, { eye: '·', hat: 'none' }), poseStrips(kinds[11]!, { eye: '·', hat: 'none' })]
  const draw = (out: number, away: number, who: 'both' | 'friend' | 'ghost') => {
    const cells = new Cells(ROAM + SPRITE.columns + SPARE, SPRITE.rows)
    drawCompany(cells, me, { x: ROAM, y: 0 }, {
      friend: { strips: who === 'ghost' ? [] : friend, rest: friend, out, style: { color: 'success' } },
      ...(who !== 'friend' && { ghost: { strips: me, rest: me, out: away, count: 2 } }),
    }, 0)
    const at = { friend: [] as number[], ghost: [] as number[] }
    for (const line of cells.runs()) {
      let x = 0
      for (const { text, color } of line) for (const glyph of text) {
        if (glyph.trim()) (color === 'success' ? at.friend : at.ghost).push(x)
        x++
      }
    }

    return at
  }
  for (let out = 0; out <= 1; out += 0.1) {
    for (const away of [0, 0.5, 1]) {
      const { friend: middle, ghost } = draw(out, away, 'both')
      expect(Math.max(...middle, ...ghost)).toBeLessThan(ROAM)
      if (middle.length && ghost.length) expect(Math.max(...ghost)).toBeLessThan(Math.min(...middle))
    }
  }
  const { friend: middle, ghost } = draw(1, 1, 'both')
  expect(Math.min(...middle)).toBeGreaterThanOrEqual(ROAM / 2)
  expect(ghost.length).toBeGreaterThan(10)
  expect(Math.max(...ghost)).toBe(Math.min(...middle) - 1)
})

test('a friend plays for 15 seconds, gets sleepy and is gone, also with reduced motion', () => {
  for (const isStill of [false, true]) {
    const mood = new Mood(kinds[0]!, {}, Math.random, isStill)
    mood.nudge('play')
    const [steps, eyes] = [new Set<unknown>(), new Set<unknown>()]
    let last = 0
    for (let due = mood.nextDue(); due !== undefined && due <= PLAY_MS; due = mood.nextDue()) {
      mood.advance(due)
      if (!mood.playmate) continue
      last = mood.now
      steps.add(mood.playmate.step)
      eyes.add(mood.playmate.eyes)
      if (mood.now > 1_000 && mood.now < 14_000) expect(mood.playmate.out).toBe(1)
    }
    expect(mood.now, `still: ${isStill}`).toBe(PLAY_MS)
    expect(mood.playmate).toBeUndefined()
    expect(last).toBeGreaterThan(13_000)
    expect(eyes.has('-')).toBe(true)
    if (isStill) expect(steps.size).toBe(1)
    else expect(steps.size).toBeGreaterThan(5)
  }
})

test('the ghost is a dark rainbow, and nothing that shines is dimmed, which a terminal may draw grey', () => {
  const ghost = new Cells(20, 9)
  drawGhost(ghost, poseStrips(kinds[0]!, { eye: '·', hat: 'none' }), { x: 2, y: 2 }, 0)
  const inks = new Set(ghost.runs().flat().map(run => run.color).filter(color => color !== undefined))
  expect(inks.size).toBeGreaterThan(8)
  expect([...inks].every(ink => DARK_RAINBOW.includes(ink))).toBe(true)

  const gold = new Cells(40, 12)
  const centre = { x: 20, y: 6 }
  for (let ms = 0; ms < 9_000; ms += 100) {
    for (const isFront of [false, true]) drawHalo(gold, ms, centre, isFront, true)
    drawMeteors(gold, ms, 10)
    drawNova(gold, (ms % 900) / 900, centre)
  }
  drawTrail(gold, [{ x: -1, y: 0, dx: 1 }, { x: -2, y: 0, dx: 2 }, { x: -3, y: 0, dx: 3 }], { x: 10, y: 2 })
  const sky = new Cells(40, 6)
  drawAurora(sky, 3_000, 7_000, 0, 40, 6)
  const runs = [ghost, gold, sky].flatMap(cells => cells.runs().flat())
  expect(runs.filter(run => run.dim)).toEqual([])
  expect(new Set(gold.runs().flat().flatMap(run => run.color ?? []))).toEqual(new Set(['warning', '#b8860b', '#fff0a8']))
})

test('one star always circles a legendary buddy, three after a pat, always gold and never past the spare column', () => {
  const starsAt = (ms: number, isFull: boolean) => {
    const cells = new Cells(20, 9)
    for (const isFront of [false, true]) drawHalo(cells, ms, { x: 10, y: 4 }, isFront, isFull)

    return cells.runs().flat().filter(run => run.bold && !run.dim).map(run => run.text.trim()).join('').length
  }
  for (let ms = 0; ms < 8_000; ms += 200) expect(starsAt(ms, false)).toBe(1)
  expect(starsAt(500, true)).toBe(3)
  // On a sheet as wide as the one beside the prompt, the star is there at every moment.
  for (let ms = 0; ms < 8_000; ms += 50) {
    const cells = new Cells(4 + SPRITE.columns + SPARE, 9)
    for (const isFront of [false, true]) drawHalo(cells, ms, { x: 4 + (SPRITE.columns - 1) / 2, y: 4 }, isFront)
    expect(cells.runs().flat().filter(run => run.bold && run.color === 'warning').map(run => run.text.trim()).join('')).toHaveLength(1)
  }
})

test('the band turns the star and sparks of a shiny legendary into a dark rainbow, and the cells beside the star match it, also once pasted', () => {
  const at = { x: 6, y: 1 }
  const centre = { x: at.x + (SPRITE.columns - 1) / 2, y: at.y + 2 }
  const starInks = new Set<string | undefined>()
  const sparkInks = new Set<string | undefined>()
  for (const id of ['spring/octopus', 'spring/cat', 'winter/moose']) {
    const pet = petOfKind(id, { rarity: 4, shiny: true })
    const strips = poseStrips(kinds.find(kind => kind.id === id)!, pet)
    for (let ms = 0; ms < 3_800; ms += 100) {
      for (let front = 0; front < 30; front += 2) {
        const cells = new Cells(24, 8)
        const style = petStyle(pet, front, at)
        drawHalo(cells, ms, centre, false, false, style.sheen)
        cells.runs().flat().filter(run => run.text.includes('+')).forEach(run => sparkInks.add(run.color))
        drawStrips(cells, strips, at, style)
        drawHalo(cells, ms, centre, true, false, style.sheen)
        const sheet = new Cells(30, 10)
        sheet.paste(cells, 3, 1)
        for (const line of [...cells.runs(), ...sheet.runs()]) {
          const inks = line.flatMap(({ text, color }) => [...text].map(glyph => ({ glyph, color })))
          inks.forEach(({ glyph, color }, i) => {
            if (glyph !== '✦') return
            starInks.add(color)
            expect([inks[i - 1]?.color, inks[i + 1]?.color]).toEqual([color, color])
          })
        }
      }
    }
  }
  for (const [inks, gold] of [[starInks, 'warning'], [sparkInks, '#b8860b']] as const) {
    expect(inks.has(gold)).toBe(true)
    expect(inks.size).toBeGreaterThan(5)
    expect([...inks].every(ink => ink === gold || DARK_RAINBOW.includes(ink ?? ''))).toBe(true)
  }
})

test('the band passes over body, name and marks, and leaves the rarity colour and the text', () => {
  // At all these times there is no aurora.
  const at = (shiny: boolean, ms: number) => drawDex(viewOf({ ms, save: { ...save, pets: [{ ...moose, rarity: 3, shiny }] } }), 80, 24)
  const hues = (cells: Cells) => new Set(cells.runs().flat().map(run => run.color).filter(color => color && SHEEN.includes(color)))
  const colours = (cells: Cells) => cells.runs().flat().filter(run => run.color === 'autoAccept').length
  expect(hues(at(true, 10_600)).size).toBeGreaterThan(5)
  expect(hues(at(false, 10_600)).size).toBe(0)
  // Between two bands, and with reduced motion, it has the colour of its rarity.
  for (const ms of [0, 9_000]) {
    expect(hues(at(true, ms)).size).toBe(0)
    expect(colours(at(true, ms))).toBe(colours(at(false, ms)))
  }
  expect(rowsOf(at(true, 10_600)).join('\n')).toContain('✦ ✦ ✦ ✦')
  expect(rowsOf(at(true, 10_600)).join('\n')).not.toContain('★')
})

test('a shiny common has one ✦, and the others keep their five stars', () => {
  expect([0, 3, 4].map(rarity => starsOf({ rarity, shiny: true }))).toEqual(['✦', '✦ ✦ ✦ ✦', '✦ ✦ ✦ ✦ ✦'])
  expect(starsOf({ rarity: 1, shiny: false })).toBe('★ ★ ☆ ☆ ☆')
})

test('a shiny one shows itself after a dark moment, hatched or merged, at every size', () => {
  for (const [columns, rows] of [...SIZES, [36, 12]] as const) {
    for (const isMerged of [false, true]) {
      const pet = petOfKind(moose.id, { rarity: 0, shiny: true })
      for (let ms = isMerged ? OUT_AT : 0; ms <= hatchLength(0, true); ms += 100) {
        const drawn = rowsOf(drawHatch(pet, false, ms, columns, rows, { isMerged }))
        expect(drawn.length <= rows && drawn.every(row => [...row].length <= columns)).toBe(true)
      }
      const hush = rowsOf(drawHatch(pet, false, OUT_AT + 650, columns, rows, { isMerged })).join('')
      expect(hush).toContain('✦')
      expect(hush).not.toMatch(/[❅▂]|Paddle/)
      const end = rowsOf(drawHatch(pet, false, hatchLength(0, true), columns, rows, { isMerged })).join('')
      if (rows >= 20) expect(end).toContain(isMerged ? 'now shiny' : 'hatched')
    }
  }
})

test('gold shooting stars fall over the sky, without gaps in the tail and never below the ground, and none stand still', () => {
  const at = (ms: number) => {
    const cells = new Cells(46, 11)
    drawMeteors(cells, ms, 8)

    return cells
  }
  const colours = new Set<string>()
  let drawn = 0
  for (let ms = 0; ms < 30_000; ms += 100) {
    if (rowsOf(at(ms)).join('').trim()) drawn++
    expect(rowsOf(at(ms)).slice(8).join('').trim()).toBe('')
    for (const { color } of at(ms).runs().flat()) if (color) colours.add(color)
  }
  expect(drawn).toBeGreaterThan(150)
  expect([...colours].sort()).toEqual(['#b8860b', 'warning'])
  expect(rowsOf(at(0)).join('').trim()).toBe('')
})

test('in the dex an aurora is over a shiny one, and shooting stars are over a legendary one', () => {
  const seen = (more: Partial<PetRecord>) => {
    const all = Array.from({ length: 60 }, (_, i) => rowsOf(drawDex(viewOf({ ms: i * 100, save: { ...save, pets: [{ ...moose, ...more }] } }), 96, 30)).join('')).join('')

    return [all.includes('┃'), all.includes('¯-_')]
  }
  expect(seen({ rarity: 2 })).toEqual([false, false])
  expect(seen({ rarity: 2, shiny: true })).toEqual([true, false])
  expect(seen({ rarity: 4 })).toEqual([false, true])
  expect(seen({ rarity: 4, shiny: true })).toEqual([true, false])
  // One that is both has them in turn.
  for (let ms = 0; ms < 26_000; ms += 100) {
    const cells = new Cells(46, 11)
    drawMeteorsInDex(cells, ms, 8, true)
    if (skyInDex(ms)) expect(rowsOf(cells).join('').trim()).toBe('')
  }
})

test('every row of the list counts its stars in the same way, and a name never touches them', () => {
  const pets = [petOfKind(kinds[0]!.id, { rarity: 4, shiny: true }), petOfKind(kinds[1]!.id, { name: 'Buttercupsie', rarity: 1 })]
  for (const [columns, isAll] of [[96, false], [96, true], [80, false], [60, false]] as const) {
    const rows = rowsOf(drawDex(viewOf({ isAll, save: { ...save, pets } }), columns, 30)).map(row => row.slice(0, 26))
    const marks = pets.map(({ name }) => rows.find(row => row.includes(name.slice(0, 6)))?.match(/ ((?:\d )?[✦★](?: [✦★])*)/)?.[1])
    expect(marks.every(Boolean), `${columns} ${isAll}`).toBe(true)
    expect(new Set(marks.map(mark => /\d/.test(mark!))).size).toBe(1)
  }
})

test('an aurora takes the sky from a falling star', () => {
  const mood = new Mood(kinds[0]!, {}, () => 0)
  mood.isShiny = mood.isLegendary = true
  mood.advance(24_000)
  mood.nudge('star')
  mood.advance(24_500)
  expect(mood.starAge).toBe(500)
  mood.advance(25_100)
  expect([mood.starAge, mood.auroraAge]).toEqual([undefined, 100])
})

test('a star falls by its signal onto a legendary buddy only, for a moment, and not with reduced motion', () => {
  for (const [isLegendary, isStill] of [[true, false], [true, true], [false, false]] as const) {
    const mood = new Mood(kinds[0]!, {}, () => 0, isStill)
    mood.isLegendary = isLegendary
    mood.pat()
    expect(mood.starAge).toBeUndefined()
    mood.nudge('star')
    expect(mood.starAge).toBe(isLegendary && !isStill ? 0 : undefined)
    if (isStill) expect(mood.view().eyes).toBe('^')
    mood.advance(2_600)
    expect(mood.starAge).toBeUndefined()
  }
})

test('a long page is cut between its paragraphs, and loses none of them', () => {
  const star = { ...cat, rarity: 4, shiny: true }
  for (const [columns, rows] of [[96, 30], [80, 24], [50, 20]] as const) {
    const partAt = (part: number) => rowsOf(drawDex(viewOf({ save: { ...save, pets: [moose, star] }, cursor: star.id, place: { page: 1, part } }), columns, rows)).join('\n')
    const count = Number(/part 1 of (\d+)/.exec(partAt(0))?.[1])
    const parts = Array.from({ length: count }, (_, part) => partAt(part))
    for (const [start, end] of [['Legendary: very', 'epic or'], ['Shiny: pat', 'warms the']] as const) {
      const holding = parts.filter(text => text.includes(start))
      expect(holding, `${start} at ${columns}x${rows}`).toHaveLength(1)
      if (rows >= 24) expect(holding[0]!.replace(/\s+/g, ' '), `${start} at ${columns}x${rows}`).toContain(end)
    }
  }
})

test('the smallest windows show every page of a buddy', () => {
  const shown = (page: number, columns = 44, rows = 16) => rowsOf(drawDex(viewOf({ place: { page, part: 0 } }), columns, rows)).join('\n')
  expect(shown(0)).toContain('← → pages')
  for (const [columns, rows] of [[44, 16], [36, 12]] as const) {
    expect(shown(1, columns, rows)).toContain('debugging')
    expect(shown(2, columns, rows)).toContain('my cat is')
    expect(shown(3, columns, rows)).toContain('2026-03-01')
    expect(shown(3, columns, rows)).toContain('? help')
  }
  // The keys never run into the text, however narrow the window.
  for (const [columns, rows] of [[44, 16], [30, 16], [20, 12], [20, 5]] as const) {
    for (const page of [1, 2, 3]) expect(shown(page, columns, rows).split('\n').at(-1)?.trim(), `${columns}x${rows}`).toBe('← → pages  ? help')
  }
})
