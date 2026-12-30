// Game rules of BuddyDex.
import { describe, expect, mock, test } from 'claude-code/testing'
import type { PetMemory, PetRecord, PetSave } from '../types'
import { PET_NAMES } from '../hooks/art'
import { kindOf, kinds, typeOf, type Season } from '../hooks/catalog'
import { birthdayOf, chronicle, MOST_LINES, readDiary, write } from '../hooks/diary'
import { rollPet, rollRarity } from '../hooks/dice'
import { bondOf, earn, levelOf, pointsFor, shareAurora, type Deed } from '../hooks/friendship'
import { addGift, canGive, delight, dropStar, isGiving, rollFind, spendStar, spendMood, stir } from '../hooks/gifts'
import { addNote, blankMemory, keepForever, readMemory, remember, spendDay, isTold, placeAndTime, placeOf } from '../hooks/memory'
import { perkLine } from '../hooks/perks'
import { MOST_WARMTH, warmthLeft, whyNoGift, choose, hatch, isReady, live as liveAt, luckOf, localDay, localTime, readSave, settle, trade as tradeAt, warmthNeeded, whyNoTrade, prestige, whyNoPrestige, gild, merge, useGift, whyNoMerge, wish, catchAurora } from '../hooks/nest'
import { amend, type Shelf } from '../hooks/vault'
import { deedsOf } from '../hooks/work'

const DAY = '2026-06-10'
const NEXT = '2026-06-11'

/** mulberry32 */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t

  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const pet = (id: string, name = id.slice(-8)): PetRecord => ({
  id,
  name,
  rarity: 0,
  shiny: false,
  eye: '·',
  hat: 'none',
  gender: 'boy',
  stats: [50, 60, 40, 70, 30],
})

/** A deed long after the last one, with a rng that finds a plain egg. */
let clockMs = 1_000_000_000_000
const live = (save: PetSave, deed: Deed, isLong = false) => liveAt(save, deed, (clockMs += 600_000), () => 0.9, isLong)

/** A trade that brings a plain egg. */
const trade = (save: PetSave, id: string) => tradeAt(save, id, () => 0.9)

const saveOf = (over: Partial<PetSave> = {}): PetSave => ({ ...(readSave(undefined) as PetSave), day: DAY, ...over })
const egg = (warmth = 0, ready = false) => ({ warmth, ready })
const bond = (points: number, day = DAY, earned = 0, pats = 0, whispers = 0) => ({ points, day, earned, pats, whispers })

/** A save whose active buddy is `id`, with an egg and a bond already begun today. */
const withBuddy = (id: string, over: Partial<PetSave> = {}) =>
  saveOf({ pets: [pet(id)], active: id, egg: egg(), bonds: { [id]: bond(0) }, turnDay: DAY, ...over })

const times = (n: number, save: PetSave, step: (s: PetSave) => PetSave) => {
  for (let i = 0; i < n; i++) save = step(save)

  return save
}

// Types.
const SPEC_TYPES: Record<string, string[]> = {
  rock: ['mountain goat', 'pebble', 'mammoth', 'turtle'],
  fire: ['kettle', 'cuppa', 'dragon'],
  water: ['seal pup', 'otter', 'duck', 'octopus', 'axolotl', 'capybara', 'spring/penguin'],
  ice: ['arctic hare', 'arctic fox', 'polar bear', 'winter/penguin', 'snowman', 'snowball', 'igloo'],
  wind: ['snowy owl', 'robin', 'snow goose', 'goose', 'owl'],
  leaf: ['moose', 'squirrel', 'cactus', 'mushroom', 'rabbit', 'snail'],
  spirit: ['yeti', 'ghost', 'blob'],
  metal: ['radiator', 'snow globe', 'robot'],
  claw: ['stoat', 'lynx', 'husky', 'yak', 'cat', 'chonk'],
}

/** One buddy of each type, and a second rock-free plain one for comparison. */
const OF_TYPE = Object.fromEntries(
  Object.keys(SPEC_TYPES).map(type => [type, kinds.find(k => typeOf(k)?.name === type)?.id ?? '']),
) as Record<string, string>

describe('rolling', () => {
  test('rarity is 60/25/10/4/1 percent', () => {
    const rng = seeded(1)
    const counts = [0, 0, 0, 0, 0]
    const n = 50_000
    for (let i = 0; i < n; i++) counts[rollRarity(rng)]!++
    const want = [60, 25, 10, 4, 1]
    want.forEach((percent, tier) => expect(Math.abs((counts[tier]! / n) * 100 - percent)).toBeLessThan(0.6))
  })

  test('luck shifts the odds away from commons and keeps the others in proportion', () => {
    for (const [luck, common, legendary] of [[2, 42.9, 1.43], [4, 27.3, 1.82]] as const) {
      const rng = seeded(luck)
      const got = Array.from({ length: 100_000 }, () => rollRarity(rng, luck))
      const share = (tier: number) => (got.filter(one => one === tier).length / got.length) * 100
      expect(Math.abs(share(0) - common)).toBeLessThan(0.6)
      expect(Math.abs(share(4) - legendary)).toBeLessThan(0.2)
    }
  })

  test('shiny is 1 percent, commons have no hat, stats are 1..100 with one best and worst', () => {
    const rng = seeded(2)
    let shiny = 0
    let wrong = 0
    const n = 20_000
    for (let i = 0; i < n; i++) {
      const got = rollPet(rng, [], i % 2 ? 'winter' : 'spring')!
      shiny += got.shiny ? 1 : 0
      const [low, second, , fourth, high] = [...got.stats].sort((a, b) => a - b) as [number, number, number, number, number]
      const isSound = low >= 1 && high <= 100 && low < second && fourth < high && PET_NAMES.includes(got.name)
      if (!isSound || (got.rarity === 0 && got.hat !== 'none')) wrong++
    }
    expect(wrong).toBe(0)
    expect(Math.abs((shiny / n) * 100 - 1)).toBeLessThan(0.3)
  })

  test('half are boys, half girls, and a pet from before keeps the one it is given', () => {
    const rng = seeded(4)
    const boys = Array.from({ length: 10_000 }, () => rollPet(rng, [], 'winter')).filter(got => got.gender === 'boy').length
    expect(Math.abs(boys / 10_000 - 0.5)).toBeLessThan(0.02)
    const { gender: _, ...old } = pet('winter/kettle', 'Crumpet')
    expect(readSave({ pets: [old] })?.pets[0]?.gender).toBe('boy')
    expect(readSave({ pets: [{ ...old, gender: 'girl' }] })?.pets[0]?.gender).toBe('girl')
    expect(readSave({ pets: [{ ...old, gender: 'x' }] })?.pets[0]?.gender).toBe('boy')
  })

  test('there are 44 kinds and each has the type the spec gives it', () => {
    expect(kinds).toHaveLength(44)
    expect(new Set(kinds.map(k => k.id)).size).toBe(44)
    for (const [type, names] of Object.entries(SPEC_TYPES)) {
      for (const name of names) {
        const found = kinds.filter(k => k.kind === name || k.id === name)
        expect(found.length).toBeGreaterThan(0)
        for (const kind of found) expect(typeOf(kind)?.name).toBe(type)
      }
    }
    expect(kinds.filter(k => !typeOf(k))).toHaveLength(0)
    expect(kinds.filter(k => k.kind === 'penguin').map(k => k.id).sort()).toEqual(['spring/penguin', 'winter/penguin'])
  })

  test('any animal of the chosen set, also one already owned, each with an id of its own', () => {
    for (const set of ['winter', 'spring'] as Season[]) {
      const rng = seeded(3)
      const owned: PetRecord[] = []
      for (let i = 0; i < 150; i++) owned.push(rollPet(rng, owned, set))
      expect(owned.every(one => kindOf(one.id)?.set === set)).toBe(true)
      expect(new Set(owned.map(one => one.id)).size).toBe(150)
      expect(new Set(owned.map(one => kindOf(one.id)?.id)).size).toBe(kinds.filter(k => k.set === set).length)
    }
  })

  test('a second one of a kind is read back from the store as itself', () => {
    const held = saveOf({ pets: [pet('winter/yak'), pet('winter/yak.2')], active: 'winter/yak.2', bonds: { 'winter/yak.2': bond(40) } })
    const read = readSave(JSON.parse(JSON.stringify(held)))!
    expect(read.pets.map(one => one.id)).toEqual(['winter/yak', 'winter/yak.2'])
    expect(read.active).toBe('winter/yak.2')
    expect(read.bonds['winter/yak.2']?.points).toBe(40)
    // An older version set aside what it could not read.
    expect(readSave({ ...held, pets: [pet('winter/yak')], strays: [pet('winter/yak.2'), 'x'] })).toMatchObject({ pets: held.pets, strays: ['x'] })
  })
})

describe('warmth', () => {
  const plain = OF_TYPE.claw!

  test('the very first egg is ready at once', () => {
    const save = settle(readSave(undefined) as PetSave, DAY)
    expect(save.egg?.ready).toBe(true)
  })

  test('a turn gives 1, a test rescue 5, a commit 5', () => {
    const save = withBuddy(plain)
    expect(live(save, 'turn').egg?.warmth).toBe(1)
    expect(live(save, 'rescue').egg?.warmth).toBe(5)
    expect(live(save, 'commit').egg?.warmth).toBe(5)
    expect(live(save, 'pat').egg?.warmth).toBe(0)
    expect(live(save, 'whisper').egg?.warmth).toBe(0)
  })

  test('warmth needed is 26 minus the active level, 25 with no buddy', () => {
    for (let level = 1; level <= 10; level++) {
      const save = withBuddy(plain, { bonds: { [plain]: bond(10 * (level - 1) ** 2) } })
      expect(warmthNeeded(save)).toBe(26 - level)
      expect(warmthNeeded({ ...save, active: null })).toBe(25)
    }
  })

  test('the egg is ready exactly at the need, not one before', () => {
    const save = withBuddy(plain, { egg: egg(23) })
    expect(live(save, 'turn').egg?.ready).toBe(false)
    expect(live(times(1, save, s => live(s, 'turn')), 'turn').egg?.ready).toBe(true)
  })

  test('a ready egg stays ready beside a buddy that needs more, or none', () => {
    const friend = OF_TYPE.claw!
    const stranger = OF_TYPE.rock!
    let save = saveOf({
      pets: [pet(friend), pet(stranger)],
      active: friend,
      egg: egg(15),
      bonds: { [friend]: bond(810) },
      turnDay: DAY,
    })
    save = live(save, 'turn')
    expect(save.egg?.ready).toBe(true)
    expect(choose(save, stranger).egg?.ready).toBe(true)
    expect(choose(save, null).egg?.ready).toBe(true)
    expect(readSave(JSON.parse(JSON.stringify(choose(save, stranger))))?.egg?.ready).toBe(true)
  })

  test('choosing a closer friend ripens the egg at once', () => {
    const friend = OF_TYPE.claw!
    const stranger = OF_TYPE.rock!
    const save = saveOf({
      pets: [pet(friend), pet(stranger)],
      active: stranger,
      egg: egg(16),
      bonds: { [friend]: bond(810) },
    })
    expect(choose(save, friend).egg?.ready).toBe(true)
  })

  // The level at that moment counts: a pat that levels the buddy lowers the need.
  test('a level-up from a pat ripens an egg that now has enough', () => {
    const save = withBuddy(plain, { egg: egg(24), bonds: { [plain]: bond(9) } })
    expect(warmthNeeded(save)).toBe(25)
    const after = live(save, 'pat')
    expect(warmthNeeded(after)).toBe(24)
    expect(after.egg?.ready).toBe(true)
  })

  test('test runs and commits are told from other commands', () => {
    const run = (command: string, isError = false, output = '') => deedsOf({ command, isError, output })
    expect(run('npm test')).toEqual(['testsPassed'])
    expect(run('npm test', true)).toEqual(['testsFailed'])
    expect(run('pytest -q', false, '2 failed, 3 passed')).toEqual(['testsFailed'])
    expect(run('git commit -m "fix"', false, '[master 1a2b3c4] fix')).toEqual(['commit'])
    expect(run('git commit -m "fix"', true, 'nothing to commit, working tree clean')).toEqual([])
    expect(run('git commit --dry-run')).toEqual([])
    expect(run('echo "git commit"')).toEqual([])
  })

  test('a commit that succeeded counts even when the push after it failed', () => {
    const output = [
      '[master 1a2b3c4] fix',
      ' 1 file changed, 1 insertion(+)',
      "error: failed to push some refs to 'origin'",
    ].join('\n')
    expect(deedsOf({ command: 'git commit -m "fix" && git push', isError: true, output })).toContain('commit')
  })
})

describe('hatches and days', () => {
  const ready = (save: PetSave): PetSave => ({ ...save, egg: { ...save.egg!, ready: true } })

  test('after a hatch the nest is empty: work finds an egg, then warms it, however many a day', () => {
    const rng = seeded(6)
    let save = settle(readSave(undefined) as PetSave, DAY)
    save = hatch(save, 'winter', rng)
    expect(save.active).toBe(save.pets[0]!.id)
    // A buddy without a perk that counts here.
    save = { ...save, pets: [pet(OF_TYPE.claw!)], active: OF_TYPE.claw! }
    for (let count = 2; count <= 6; count++) {
      expect(save.egg).toBeNull()
      expect(settle(save, NEXT).egg).toBeNull()
      save = times(2, save, s => live(s, 'commit'))
      expect(save).toMatchObject({ egg: null, search: 10 })
      expect(readSave(JSON.parse(JSON.stringify(save)))?.search).toBe(10)
      save = live(save, 'rescue')
      expect(save).toMatchObject({ egg: egg(), search: 0 })
      save = hatch(ready(save), 'spring', rng)
      expect(save.pets).toHaveLength(count)
    }
    expect(live(save, 'pat')).toMatchObject({ egg: null, search: 0 })
  })

  test('a found egg can be odd or glow, which stays with it and betters its odds', () => {
    const id = OF_TYPE.claw!
    const near = withBuddy(id, { egg: null, search: 14 })
    const found = (roll: number) => liveAt(near, 'turn', 0, () => roll)
    expect([0.04, 0.2, 0.25].map(roll => found(roll).egg?.glow)).toEqual([2, 1, undefined])
    expect([0.04, 0.2, 0.25].map(roll => luckOf(found(roll)))).toEqual([4, 2, 1])
    const warmed = times(3, found(0), s => live(s, 'rescue'))
    expect(warmed.egg).toEqual({ warmth: 15, ready: false, glow: 2 })
    expect(readSave(JSON.parse(JSON.stringify(warmed)))?.egg).toEqual(warmed.egg)
    expect(trade({ ...near, pets: [pet(id), pet('winter/yeti')] }, 'winter/yeti').egg).toEqual(egg())
  })

  test('commons in a row bring luck, up to a limit, and a rare one uses it up', () => {
    const rng = seeded(12)
    let save = saveOf({ pets: [pet('winter/yak')], active: 'winter/yak' })
    const tiers = new Set<number>()
    for (let i = 0; i < 400; i++) {
      const before = save.dry
      save = hatch({ ...save, pets: save.pets.slice(0, 1), egg: egg(25, true) }, 'winter', rng)
      const { rarity } = save.pets.at(-1)!
      tiers.add(Math.min(2, rarity))
      expect(save.dry).toBe(rarity === 0 ? Math.min(8, before + 1) : rarity === 1 ? before : 0)
    }
    expect(tiers.size).toBe(3)
    expect(luckOf(saveOf({ dry: 8 }))).toBe(3)
    expect(readSave(JSON.parse(JSON.stringify(saveOf({ dry: 5, commitAt: 7 }))))).toMatchObject({ dry: 5, commitAt: 7 })
  })

  test('an egg from a trade is special more often, and only that one can be a galaxy', () => {
    const id = OF_TYPE.claw!
    const base = saveOf({ pets: [pet(id), pet('winter/yeti')], active: id })
    const got = (roll: number) => tradeAt(base, 'winter/yeti', () => roll)
    expect([0.03, 0.1, 0.3, 0.6].map(roll => got(roll).egg?.glow)).toEqual([3, 2, 1, undefined])
    expect(luckOf(got(0))).toBe(10)
    expect(readSave(JSON.parse(JSON.stringify(got(0))))?.egg).toEqual({ ...egg(), glow: 3 })
    expect(liveAt({ ...base, search: 14 }, 'turn', 0, () => 0).egg?.glow).toBe(2)
    // One that is warming already keeps its look.
    expect(tradeAt({ ...base, egg: egg() }, 'winter/yeti', () => 0).egg).toEqual(egg(8))
  })

  test('tests fixed again within 5 minutes give nothing, apart from the wait for commits', () => {
    const minute = 60_000
    const at = (save: PetSave, deed: Deed, ms: number) => liveAt(save, deed, ms * minute, () => 0.9)
    const first = at(withBuddy(OF_TYPE.claw!), 'rescue', 100)
    expect(at(first, 'rescue', 102)).toBe(first)
    expect(at(first, 'commit', 102).egg?.warmth).toBe(10)
    expect(at(first, 'rescue', 105).egg?.warmth).toBe(10)
    expect(readSave(JSON.parse(JSON.stringify(first)))?.rescueAt).toBe(100 * minute)
  })

  test('a commit within 5 minutes of one that counted gives nothing', () => {
    const minute = 60_000
    const at = (save: PetSave, ms: number) => liveAt(save, 'commit', ms, () => 0.9)
    const first = at(withBuddy(OF_TYPE.claw!), 100 * minute)
    expect(first.egg?.warmth).toBe(5)
    const soon = at(first, 104 * minute)
    expect(soon).toBe(first)
    // The wait runs from the one that counted, and a clock set back does not lengthen it.
    expect(at(soon, 105 * minute).egg?.warmth).toBe(10)
    expect(at(soon, 50 * minute).egg?.warmth).toBe(10)
    expect(at({ ...first, egg: null }, 101 * minute).search).toBe(0)
  })

  test('an egg that is not ready does not hatch', () => {
    const save = withBuddy(OF_TYPE.claw!, { egg: egg(10) })
    expect(hatch(save, 'winter', seeded(7))).toBe(save)
  })

  test('a save with the counts of an older version loses only those', () => {
    const save = readSave({ pets: [pet('winter/yak')], egg: egg(13), day: DAY, hatched: 2, spareEggs: 3 })!
    expect(save).not.toHaveProperty('spareEggs')
    expect(save).not.toHaveProperty('hatched')
    expect(save).toMatchObject({ pets: [{ id: 'winter/yak' }], egg: egg(13), search: 0 })
  })

  test('the day turns at local midnight', async () => {
    const before = new Date(2026, 5, 10, 23, 59, 59, 999).getTime()
    expect(localDay(before)).toBe('2026-06-10')
    expect(localDay(before + 1)).toBe('2026-06-11')
    expect(localDay(new Date(2026, 0, 5, 0, 0).getTime())).toBe('2026-01-05')
  })

  test('eggs are still found when every kind is owned', () => {
    const all = kinds.map(k => pet(k.id))
    expect(live(saveOf({ pets: all, active: all[0]!.id, search: 14 }), 'turn').egg).toMatchObject({ ready: false })
  })
})

describe('prestige', () => {
  const at = (rarity: number, points: number) =>
    saveOf({ pets: [{ ...pet('winter/yak'), rarity }, pet('winter/lynx')], active: 'winter/yak', bonds: { 'winter/yak': { ...bond(points), earned: 40 }, 'winter/lynx': bond(7) } })

  test('at level 10 it gives the next rarity and starts the friendship over', () => {
    const after = prestige(at(2, 900), 'winter/yak')
    expect(after.pets[0]).toEqual({ ...pet('winter/yak'), rarity: 3 })
    expect(after.bonds['winter/yak']).toMatchObject({ points: 0, earned: 40 })
    expect(after.bonds['winter/lynx']?.points).toBe(7)
    // Once is once: the friendship has to grow again.
    expect(prestige(after, 'winter/yak')).toBe(after)
  })

  test('refused below level 10, for a legendary, or for one not owned', () => {
    for (const [save, id] of [[at(2, 809), 'winter/yak'], [at(4, 900), 'winter/yak'], [at(2, 900), 'winter/yeti']] as const) {
      expect(whyNoPrestige(save, id)).toBeDefined()
      expect(prestige(save, id)).toBe(save)
    }
  })
})

describe('trade', () => {
  const two = saveOf({
    pets: [pet('winter/yak'), pet('winter/lynx')],
    active: 'winter/lynx',
    bonds: { 'winter/lynx': bond(100), 'winter/yak': bond(5) },
  })

  test('gives up the pet and its friendship for a third of the warmth', () => {
    const after = trade({ ...two, egg: egg(4) }, 'winter/lynx')
    expect(after.pets.map(p => p.id)).toEqual(['winter/yak'])
    expect(after.active).toBe('winter/yak')
    expect(after.bonds['winter/lynx']).toBeUndefined()
    expect(after.bonds['winter/yak']?.points).toBe(5)
    expect(after.egg).toEqual(egg(4 + 7))
  })

  test('for an empty nest it brings an egg without any warmth', () => {
    expect(trade({ ...two, search: 9 }, 'winter/lynx')).toMatchObject({ egg: egg(), search: 0 })
  })

  test('each trade is a third of the warmth, and none alone readies an egg, whoever is active', () => {
    const many = ['winter/yak', 'winter/lynx', 'winter/yeti', 'spring/cat'].map(id => pet(id))
    const base = saveOf({ pets: many, active: 'winter/yak', egg: egg() })
    const warmths = ['winter/lynx', 'winter/yeti', 'spring/cat'].reduce((saves, id) => [...saves, trade(saves.at(-1)!, id)], [base]).map(save => save.egg)
    expect(warmths).toEqual([egg(), egg(8), egg(16), egg(24)])
    for (const points of [0, 99_999]) {
      for (const active of Object.values(OF_TYPE)) {
        const pets = [pet('spring/cat.9'), { ...pet(active), shiny: true }, pet('spring/cat.8')]
        const save = saveOf({ pets, active, bonds: { [active]: bond(points) } })
        for (const nest of [null, egg()]) expect(isReady(trade({ ...save, egg: nest }, 'spring/cat.8')), `${active} at ${points}`).toBe(false)
      }
    }
  })

  test('refused with a ready egg, for the last pet, or for one not owned', () => {
    const withEgg = { ...two, egg: egg(25, true) }
    expect(trade(withEgg, 'winter/lynx')).toBe(withEgg)
    const one = saveOf({ pets: [pet('winter/yak')], active: 'winter/yak' })
    expect(trade(one, 'winter/yak')).toBe(one)
    expect(trade(two, 'winter/yeti')).toBe(two)
    expect(whyNoTrade(two, 'winter/lynx')).toBeUndefined()
  })

  test('the starter is never traded, however many there are', () => {
    expect(whyNoTrade(two, 'winter/yak')).toContain('starter')
    expect(trade(two, 'winter/yak')).toBe(two)
  })
})

describe('merging', () => {
  const big = (id: string, more: Partial<PetRecord> = {}) => ({ ...pet(id), rarity: 4, ...more })
  const [starter, one, two] = [pet('winter/yak'), big('winter/lynx'), big('winter/lynx.2')]
  const held = saveOf({ pets: [starter, one, two], active: two.id, bonds: { [one.id]: bond(70), [two.id]: bond(20) } })

  test('a legendary twin goes into the other, which turns shiny and keeps its friendship', () => {
    const after = merge(held, one.id)
    expect(after.pets).toEqual([starter, { ...one, shiny: true }])
    expect(after.active).toBe(one.id)
    expect(after.bonds).toEqual({ [one.id]: bond(70) })
  })

  test('refused below legendary, without a twin, for a shiny one, and never at the cost of the starter', () => {
    for (const [pets, id, why] of [
      [[starter, one, { ...two, rarity: 3 }], one.id, 'second legendary'],
      [[starter, one, big('winter/yeti')], one.id, 'second legendary'],
      [[starter, { ...one, rarity: 3 }, two], one.id, 'two legendary'],
      [[starter, { ...one, shiny: true }, two], one.id, 'shiny already'],
      [[one, two], two.id, 'starter'],
      [[starter, one, { ...two, shiny: true }], one.id, 'never merged away'],
    ] as [PetRecord[], string, string][]) {
      const save = saveOf({ pets, active: null })
      expect(whyNoMerge(save, id)).toContain(why)
      expect(merge(save, id)).toBe(save)
    }
    expect(merge(saveOf({ pets: [one, two], active: null }), one.id).pets).toEqual([{ ...one, shiny: true }])
  })
})

describe('gifts', () => {
  const id = 'winter/lynx'
  const inMood = (joy: number, craft: number, over: Partial<PetSave> = {}) => withBuddy(id, { moods: { [id]: { joy, craft, day: DAY } }, ...over })

  test('pats and whispers lift joy, work lifts craft, past the daily points, up to 100', () => {
    const after = times(100, withBuddy(id, { bonds: { [id]: bond(0, DAY, 150, 5, 5) } }), s => live(s, 'pat'))
    expect(after.moods[id]).toEqual({ joy: 100, craft: 0, day: DAY })
    expect(live(after, 'commit').moods[id]?.craft).toBeGreaterThan(0)
    expect(stir(saveOf(), 'pat').moods).toEqual({})
  })

  test('a night halves the mood', () => {
    expect(stir({ ...inMood(80, 60), day: NEXT }, 'turn').moods[id]).toEqual({ joy: 40, craft: 34, day: NEXT })
  })

  test('only a buddy that is happy and has worked brings anything, and it takes from both', () => {
    for (const [joy, craft] of [[100, 49], [49, 100], [0, 0]] as const) {
      expect(canGive(inMood(joy, craft))).toBe(false)
      expect(rollFind(inMood(joy, craft), () => 0)).toBeUndefined()
      expect(isGiving(inMood(joy, craft), () => 0)).toBe(false)
    }
    expect(rollFind(inMood(50, 50), () => 0)).toEqual({ isGolden: true, level: 1 })
    expect([0.09, 0.11].map(roll => isGiving(inMood(50, 50), () => roll))).toEqual([true, false])
    expect([0.29, 0.31].map(roll => isGiving(inMood(100, 100), () => roll))).toEqual([true, false])
    expect(spendMood(inMood(60, 20)).moods[id]).toMatchObject({ joy: 25, craft: 0 })
  })

  test('golden finds are 1 in 100, up to 5 in the best mood; levels run from 1 to 10', () => {
    for (const [mood, percent] of [[50, 1], [100, 5]] as const) {
      const rng = seeded(11)
      const got = Array.from({ length: 40_000 }, () => rollFind(inMood(mood, mood), rng)).filter(one => one !== undefined)
      expect(Math.abs((got.filter(one => one.isGolden).length / got.length) * 100 - percent)).toBeLessThan(0.5)
      expect(new Set(got.map(one => one.level)).size).toBe(10)
      expect(got.every(one => one.level >= 1 && one.level <= 10)).toBe(true)
    }
  })

  test('a day gives the egg 25 warmth at most, and a new day starts over', () => {
    const base = withBuddy(OF_TYPE.claw!)
    const spent = { ...base, egg: egg(3), warmed: MOST_WARMTH - 1 }
    const full = live(spent, 'commit')
    expect(full.egg).toEqual(egg(4))
    expect(warmthLeft(full)).toBe(0)
    expect(live(full, 'commit').egg).toEqual(egg(4))
    expect(readSave(JSON.parse(JSON.stringify(full)))?.warmed).toBe(MOST_WARMTH)
    expect(live(settle(full, NEXT), 'commit').egg).toEqual(egg(9))
    // An empty nest is still searched.
    expect(live({ ...full, egg: null }, 'turn').search).toBe(1)
  })

  test('no gift and no buddy is spent on an egg that is full for today', () => {
    const held = addGift(inMood(0, 0), { text: 'a jar of quiet', level: 7, from: 'Paddle', on: DAY })
    const short = { ...held, warmed: MOST_WARMTH - 6 }
    expect(whyNoGift(short, 1)).toContain('today')
    expect(useGift(short, 1)).toBe(short)
    // Only the warmth the egg can still use has to fit.
    const nearly = { ...short, egg: egg(warmthNeeded(short) - 2) }
    expect(useGift(nearly, 1)).toMatchObject({ gifts: [], egg: { ready: true } })
    const two = saveOf({ pets: [pet('winter/yak'), pet('winter/lynx')], active: 'winter/yak', egg: egg(), warmed: MOST_WARMTH })
    expect(whyNoTrade(two, 'winter/lynx')).toContain('today')
    expect(trade(two, 'winter/lynx')).toBe(two)
    expect(trade({ ...two, egg: null }, 'winter/lynx').egg).toEqual(egg())
  })

  test('a trade is measured by the buddy that stays, which can need more warmth', () => {
    const [starter, close] = [pet('winter/yak'), pet('winter/lynx')]
    const save = saveOf({ pets: [starter, close], active: close.id, egg: egg(15), warmed: MOST_WARMTH - 1, bonds: { [close.id]: bond(810) } })
    expect(warmthNeeded(save)).toBe(16)
    expect(whyNoTrade(save, close.id)).toContain('today')
    expect(trade(save, close.id)).toBe(save)
  })

  test('long flags and blank lines take no time to read', () => {
    const started = Date.now()
    deedsOf({ command: `git ${'--no-pager '.repeat(200)}log`, isError: false, output: '' })
    deedsOf({ command: `x${'\n'.repeat(30_000)}npm test`, isError: false, output: '\n'.repeat(30_000) })
    expect(Date.now() - started).toBeLessThan(500)
    expect(deedsOf({ command: 'git -C /x -c a=b --no-pager commit -m x', isError: false, output: '[main 1234567] x' })).toEqual(['commit'])
  })

  test('an empty commit is no commit', () => {
    const made = { isError: false, output: '[main 1234567] x' }
    expect(deedsOf({ ...made, command: 'git commit --allow-empty -m x' })).toEqual([])
    expect(deedsOf({ ...made, command: 'git commit --allow-empty-message -m ""' })).toEqual(['commit'])
  })

  test('a gift warms the egg by its level and is gone; without an egg to warm it stays', () => {
    const gift = { text: 'a jar of quiet', level: 7, from: 'Paddle', on: DAY }
    const held = addGift(addGift(inMood(0, 0), gift), { ...gift, level: 3 })
    expect(held.gifts.map(one => one.n)).toEqual([1, 2])
    const after = useGift(held, 1)
    expect(after.egg?.warmth).toBe(7)
    expect(after.gifts.map(one => one.n)).toEqual([2])
    expect(useGift(after, 1)).toBe(after)
    for (const none of [null, egg(25, true)]) {
      const save = { ...held, egg: none }
      expect(useGift(save, 1)).toBe(save)
    }
  })

  test('a golden find readies the egg, and none is wasted on one that is ready', () => {
    const happy = inMood(100, 100)
    expect(rollFind(happy, () => 0)?.isGolden).toBe(true)
    const golden = gild(happy)
    expect(golden.egg?.ready).toBe(true)
    expect(rollFind(golden, () => 0)).toMatchObject({ isGolden: false })
  })

  test('a save from before gifts is read, and a broken one is mended', () => {
    const { moods: _m, gifts: _g, ...old } = withBuddy(id)
    expect(readSave(old)).toMatchObject({ moods: {}, gifts: [] })
    const read = readSave({ ...old, moods: { [id]: { joy: 900 }, gone: {} }, gifts: [{ n: 1, text: 'a hat', level: 99 }, { n: 1, text: 'twice' }, 'x', { n: 2 }] })!
    expect(read.moods).toEqual({ [id]: { joy: 100, craft: 0, day: '' } })
    expect(read.gifts).toEqual([{ n: 1, text: 'a hat', level: 10, from: '', on: '' }])
  })
})

describe('type perks, for the active buddy only', () => {
  /** The type's buddy is active, or only owned beside a claw buddy. */
  const pair = (type: string, isActive: boolean, over: Partial<PetSave> = {}) => {
    const mine = OF_TYPE[type]!
    const other = type === 'claw' ? OF_TYPE.rock! : OF_TYPE.claw!
    const active = isActive ? mine : other

    return saveOf({
      pets: [pet(mine), pet(other)],
      active,
      egg: egg(),
      bonds: { [active]: bond(0) },
      turnDay: DAY,
      ...over,
    })
  }
  const warmthAfter = (save: PetSave, deed: 'turn' | 'commit' | 'rescue', isLong = false) =>
    live(save, deed, isLong).egg?.warmth

  test('rock: a new egg starts with 3 warmth', () => {
    expect(live(pair('rock', true, { egg: null, search: 14 }), 'turn').egg?.warmth).toBe(3)
    expect(live(pair('rock', false, { egg: null, search: 14 }), 'turn').egg?.warmth).toBe(0)
  })

  test('a shiny buddy has half as much again of its perk, rounded up, and the dex says so', () => {
    const shine = (type: string, over: Partial<PetSave> = {}) => {
      const save = pair(type, true, over)

      return { ...save, pets: save.pets.map(one => ({ ...one, shiny: one.id === save.active })) }
    }
    expect(live(shine('rock', { egg: null, search: 14 }), 'turn').egg?.warmth).toBe(5)
    expect(times(5, shine('fire'), s => live(s, 'turn')).egg?.warmth).toBe(5 + 2)
    expect(warmthAfter(shine('water'), 'commit')).toBe(5 + 3)
    expect(warmthAfter(shine('ice'), 'rescue')).toBe(5 + 3)
    expect(warmthAfter(shine('wind', { turnDay: '2026-06-09' }), 'turn')).toBe(1 + 5)
    expect(warmthAfter(shine('metal'), 'turn', true)).toBe(1 + 3)
    expect(bondOf(live(shine('leaf', { bonds: {} }), 'pat'), OF_TYPE.leaf!).points).toBe(3 + 3 + 1)
    expect(bondOf(times(30, shine('claw', { bonds: {} }), s => live(s, 'pat')), OF_TYPE.claw!).points).toBe(3 + 5 + 8)
    const spirit = shine('spirit')
    expect(trade({ ...spirit, pets: spirit.pets.toReversed() }, OF_TYPE.spirit!).egg?.warmth).toBe(8 + 8)
    expect(perkLine('spirit', true)).toContain('8 warmth')
    expect(perkLine('spirit', false)).toContain('5 warmth')
  })

  test('fire: every 5th finished turn gives 1 extra', () => {
    expect(times(10, pair('fire', true), s => live(s, 'turn')).egg?.warmth).toBe(12)
    expect(times(10, pair('fire', false), s => live(s, 'turn')).egg?.warmth).toBe(10)
  })

  test('water: a commit gives 7', () => {
    expect(warmthAfter(pair('water', true), 'commit')).toBe(7)
    expect(warmthAfter(pair('water', false), 'commit')).toBe(5)
    expect(warmthAfter(pair('water', true), 'rescue')).toBe(5)
  })

  test('ice: a test rescue gives 7', () => {
    expect(warmthAfter(pair('ice', true), 'rescue')).toBe(7)
    expect(warmthAfter(pair('ice', false), 'rescue')).toBe(5)
    expect(warmthAfter(pair('ice', true), 'commit')).toBe(5)
  })

  test('wind: the first finished turn of a day gives 3 extra, once', () => {
    const save = pair('wind', true, { turnDay: '2026-06-09' })
    expect(warmthAfter(save, 'turn')).toBe(4)
    expect(warmthAfter(live(save, 'turn'), 'turn')).toBe(5)
    expect(warmthAfter(pair('wind', false, { turnDay: '2026-06-09' }), 'turn')).toBe(1)
  })

  test('leaf: the first activity of a day gives 5 friendship, not 3', () => {
    const fresh = { bonds: {} }
    const mine = OF_TYPE.leaf!
    // 8 for the day's first act, 1 for the turn itself.
    expect(bondOf(live(pair('leaf', true, fresh), 'turn'), mine).points).toBe(6)
    const claw = OF_TYPE.claw!
    expect(bondOf(live(pair('leaf', false, fresh), 'turn'), claw).points).toBe(4)
  })

  test('spirit: a trade warms the egg 5 more, also when it is the one that leaves', () => {
    const third = OF_TYPE.water!
    const base = pair('spirit', true)
    const withThird = { ...base, pets: [...base.pets, pet(third)] }
    expect(trade(withThird, third).egg?.warmth).toBe(8 + 5)
    expect(trade({ ...withThird, active: OF_TYPE.claw! }, third).egg?.warmth).toBe(8)
    expect(trade({ ...withThird, pets: withThird.pets.toReversed() }, OF_TYPE.spirit!).egg?.warmth).toBe(8 + 5)
  })

  test('metal: a turn of over 5 minutes gives 2 extra', () => {
    expect(warmthAfter(pair('metal', true), 'turn', true)).toBe(3)
    expect(warmthAfter(pair('metal', true), 'turn', false)).toBe(1)
    expect(warmthAfter(pair('metal', false), 'turn', true)).toBe(1)
  })

  test('claw: 10 pats a day give friendship, not 5', () => {
    const points = (type: string) => {
      const save = withBuddy(OF_TYPE[type]!, { bonds: {} })

      return bondOf(times(20, save, s => live(s, 'pat')), OF_TYPE[type]!).points
    }
    expect(points('claw')).toBe(3 + 10)
    expect(points('rock')).toBe(3 + 5)
  })

})

describe('friendship', () => {
  const id = OF_TYPE.rock!
  const fresh = withBuddy(id, { bonds: {} })
  const points = (save: PetSave) => bondOf(save, id).points

  test('points: 3 first of the day, turn 1, commit 3, rescue 3, pat 1, whisper 1', () => {
    expect(points(earn(fresh, 'turn'))).toBe(4)
    const begun = earn(fresh, 'turn')
    expect(points(earn(begun, 'turn'))).toBe(5)
    expect(points(earn(begun, 'commit'))).toBe(7)
    expect(points(earn(begun, 'rescue'))).toBe(7)
    expect(points(earn(begun, 'pat'))).toBe(5)
    expect(points(earn(begun, 'whisper'))).toBe(5)
  })

  test('pats and whispers count 5 a day each, and again the next day', () => {
    let save = times(20, fresh, s => earn(s, 'pat'))
    expect(points(save)).toBe(8)
    save = times(20, save, s => earn(s, 'whisper'))
    expect(points(save)).toBe(13)
    expect(points(earn({ ...save, day: NEXT }, 'pat'))).toBe(17)
  })

  test('at most 150 a day in all', () => {
    const save = times(80, fresh, s => earn(s, 'commit'))
    expect(points(save)).toBe(150)
    expect(points(earn(save, 'pat'))).toBe(150)
    expect(points(earn({ ...save, day: NEXT }, 'commit'))).toBe(156)
  })

  test('only the active buddy earns', () => {
    const save = { ...fresh, pets: [...fresh.pets, pet('winter/yak')] }
    expect(bondOf(earn(save, 'commit'), 'winter/yak').points).toBe(0)
    const hidden = { ...fresh, active: null }
    expect(earn(hidden, 'commit')).toBe(hidden)
  })

  test('level n at 10 x (n-1)^2 points, 10 at most', () => {
    for (let level = 2; level <= 10; level++) {
      const at = 10 * (level - 1) ** 2
      expect(pointsFor(level)).toBe(at)
      expect(levelOf(at - 1)).toBe(level - 1)
      expect(levelOf(at)).toBe(level)
    }
    expect(levelOf(0)).toBe(1)
    expect(levelOf(810)).toBe(10)
    expect(levelOf(100_000)).toBe(10)
  })
})

describe('diary', () => {
  const ids = (m: PetMemory) => m.diary.map(l => l.id)

  test('every milestone once, with its date', () => {
    const reached = { ...blankMemory(DAY), pats: 3, commits: 500, rescues: 50, days: 365 }
    const once = chronicle(reached, 10, NEXT)
    expect(ids(once).sort()).toEqual(
      [
        'hatched',
        'pat',
        ...[2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `level:${n}`),
        ...[1, 10, 50, 100, 500].map(n => `commits:${n}`),
        ...[1, 10, 50].map(n => `rescues:${n}`),
        ...[7, 30, 100, 365].map(n => `days:${n}`),
      ].sort(),
    )
    const again = chronicle(once, 10, '2026-07-01')
    expect(again.diary).toEqual(once.diary)
    expect(ids(chronicle({ ...blankMemory(DAY), commits: 9, days: 6 }, 1, NEXT))).toEqual(['hatched', 'commits:1'])
  })

  test('days together counts each date once', () => {
    const one = spendDay(blankMemory(DAY), DAY)
    expect(spendDay(one, DAY).days).toBe(1)
    expect(spendDay(one, NEXT).days).toBe(2)
  })

  test('at most 60, the hatching line kept', () => {
    let memory = blankMemory('2000-01-01')
    for (let n = 1; n <= 80; n++) memory = write(memory, [`birthday:${n}`], `${2000 + n}-01-01`)
    expect(MOST_LINES).toBe(60)
    expect(memory.diary).toHaveLength(60)
    expect(ids(memory)[0]).toBe('hatched')
    expect(ids(memory)).toContain('birthday:80')
  })

  test('a malformed diary is repaired: junk and repeats go, the hatching line comes back', () => {
    const got = readDiary(
      [null, 7, { id: 'nonsense', on: DAY }, { id: 'pat', on: 'soon' }, { id: 'pat', on: DAY }, { id: 'pat', on: NEXT }],
      DAY,
    )
    expect(got).toEqual([
      { id: 'hatched', on: DAY },
      { id: 'pat', on: DAY },
    ])
    expect(readDiary('gone', DAY)).toEqual([{ id: 'hatched', on: DAY }])
  })

  test('a stored diary of too many lines is cut to 60', () => {
    const lines = Array.from({ length: 200 }, (_, i) => ({ id: `commits:${i + 1}`, on: DAY }))
    const got = readDiary(lines, DAY)
    expect(got.length).toBeLessThanOrEqual(60)
    expect(got.some(l => l.id === 'hatched')).toBe(true)
  })
})

describe('birthdays', () => {
  test('each year on the date, never the hatching day itself', () => {
    expect(birthdayOf('2026-06-10', '2026-06-10')).toBe(0)
    expect(birthdayOf('2026-06-10', '2027-06-10')).toBe(1)
    expect(birthdayOf('2026-06-10', '2029-06-10')).toBe(3)
    expect(birthdayOf('2026-06-10', '2027-06-09')).toBe(0)
    expect(birthdayOf('2026-06-10', '2027-06-11')).toBe(0)
    expect(birthdayOf('', '2027-06-10')).toBe(0)
  })

  test('29 February: the 28th in other years', () => {
    expect(birthdayOf('2028-02-29', '2028-02-29')).toBe(0)
    expect(birthdayOf('2028-02-29', '2029-02-28')).toBe(1)
    expect(birthdayOf('2028-02-29', '2029-03-01')).toBe(0)
    expect(birthdayOf('2028-02-29', '2032-02-28')).toBe(0)
    expect(birthdayOf('2028-02-29', '2032-02-29')).toBe(4)
    expect(birthdayOf('2028-02-28', '2032-02-29')).toBe(0)
  })
})

/** A store with versions, shared by every "session" that uses it. */
function shelf() {
  const held = new Map<string, { value: unknown; version: number }>()
  const api: Shelf = {
    get: async key => structuredClone(held.get(key) ?? { value: undefined, version: 0 }),
    set: async (key, value, { ifVersion }) => {
      if ((held.get(key)?.version ?? 0) !== ifVersion) return { isSet: false }
      held.set(key, { value: structuredClone(value), version: ifVersion + 1 })

      return { isSet: true }
    },
  }

  return { api, held }
}

describe('two sessions at once', () => {
  test('one egg hatches once', async () => {
    const { api, held } = shelf()
    await amend(api, DAY)
    const both = await Promise.all([1, 2].map(seed => amend(api, DAY, s => hatch(s, 'winter', seeded(seed)))))
    const save = readSave(held.get('collection')!.value)!
    expect(both.map(o => o.status)).toEqual(['ok', 'ok'])
    expect(save.pets).toHaveLength(1)
  })

  test('no deed is lost', async () => {
    const { api, held } = shelf()
    held.set('collection', { value: withBuddy(OF_TYPE.claw!), version: 1 })
    await Promise.all(Array.from({ length: 4 }, () => amend(api, DAY, s => live(s, 'commit'))))
    const save = readSave(held.get('collection')!.value)!
    expect(save.egg?.warmth).toBe(20)
    expect(bondOf(save, OF_TYPE.claw!).points).toBe(12)
  })

  test('two trades at once both count: one brings the egg, the other warms it', async () => {
    const { api, held } = shelf()
    const pets = [pet('winter/yak'), pet('winter/lynx'), pet('winter/yeti')]
    held.set('collection', { value: saveOf({ pets, active: 'winter/yak' }), version: 1 })
    await Promise.all(['winter/lynx', 'winter/yeti'].map(id => amend(api, DAY, s => trade(s, id))))
    expect(readSave(held.get('collection')!.value)!.egg).toEqual(egg(8))
    expect(readSave(held.get('collection')!.value)!.pets).toHaveLength(1)
  })

  test('memory notes from both are kept', async () => {
    const { api, held } = shelf()
    await Promise.all([
      remember(api, 'winter/yak', m => addNote(m, { text: 'likes soup', score: 5 })),
      remember(api, 'winter/yak', m => keepForever({ ...m, pats: m.pats + 1 }, 'the cat is called Miso')),
    ])
    const memory = readMemory(held.get('memory:winter/yak')!.value)
    expect(memory.notes).toHaveLength(1)
    expect(memory.forever).toEqual(['the cat is called Miso'])
    expect(memory.pats).toBe(1)
  })
})

describe('malformed saves', () => {
  test('what is not a save is left alone', async () => {
    for (const value of ['junk', 5, [], { pets: 'x' }, null]) {
      const { api, held } = shelf()
      held.set('collection', { value, version: 1 })
      expect((await amend(api, DAY)).status).toBe('unreadable')
      expect(held.get('collection')).toEqual({ value, version: 1 })
    }
  })

  test('bad fields are mended and no buddy is lost', () => {
    const save = readSave({
      pets: [{ id: 'winter/yak' }, { id: 'spring/penguin', name: 5, rarity: 99, stats: 'x', eye: 3, hat: {} }, { id: 'winter/newt', name: 'Zed' }, 7],
      active: 'nobody',
      egg: 'broken',
      bonds: { 'winter/yak': { points: 'lots' }, 'spring/penguin': null },
      day: 4,
      hatched: -3,
      turns: 'x',
    })!
    expect(save.pets.map(p => p.id)).toEqual(['winter/yak', 'spring/penguin'])
    for (const p of save.pets) {
      expect(p.name.length).toBeGreaterThan(0)
      expect(p.rarity).toBeGreaterThanOrEqual(0)
      expect(p.rarity).toBeLessThanOrEqual(4)
      expect(p.stats).toHaveLength(5)
    }
    expect(save.strays).toEqual([{ id: 'winter/newt', name: 'Zed' }, 7])
    expect(save.active).toBe('winter/yak')
    expect(save.egg?.warmth).toBe(0)
    // Writing and reading again keeps everything.
    expect(readSave(JSON.parse(JSON.stringify(save)))).toEqual(save)
  })

  test('a forever memory saved as a record is read and kept', () => {
    const memory = readMemory({ forever: [{ text: 'likes snow' }, 'is called Ada', { text: '' }, 7] })
    expect(memory.forever).toEqual(['likes snow', 'is called Ada'])
    expect(readMemory(memory).forever).toEqual(memory.forever)
  })

  test('a malformed memory is repaired', () => {
    for (const raw of [undefined, null, 'x', 4, { notes: 'x', forever: 7, diary: {}, pats: -1 }]) {
      const memory = readMemory(raw)
      expect(memory.notes).toEqual([])
      expect(memory.pats).toBe(0)
      expect(memory.diary).toEqual([])
    }
  })
})

test('the session: turns, a test rescue and a commit warm the egg; a subagent turn does not', async ($, on) => {
  const clock = mock.clock(on, { now: new Date(2026, 5, 10, 12).getTime() })
  const id = 'winter/yak'
  mock.store(on, { collection: withBuddy(id) })
  // The session's copy of the save, as the plugin publishes it.
  let shown: PetSave | undefined
  // Loosely typed: tsc gives up on the type of every plugin's state.
  const listen = on as unknown as (event: string, hook: (_: unknown, e: { key: string; value: { value: PetSave } }, next: (e: unknown) => unknown) => unknown) => void
  listen('state.set', async (_, e, next) => {
    if (e.key === 'save') shown = e.value.value

    return next(e)
  })
  on('command.register', () => ({ value: { command: 'dex' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  let isError = false
  on('tool.call', () => ({ result: {}, text: '[master 1a2b3c4] x', ...(isError ? { isError } : {}) }) as never)
  on('turn.complete', () => ({ text: '' }))
  on('model.complete', () => ({ value: { isAnswered: false, reason: 'error' } }) as never)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const warmth = () => shown?.egg?.warmth
  const turn = { reason: 'answer', answer: '', durationMs: 1000 } as const

  await $.turn.complete(turn as never)
  await clock.settle()
  expect(warmth()).toBe(1)
  await $.turn.complete({ ...turn, agentId: 'sub' } as never)
  await $.turn.complete({ ...turn, reason: 'aborted' } as never)
  await clock.settle()
  expect(warmth()).toBe(1)

  const bash = async (command: string, failed = false) => {
    isError = failed
    await $.tool.call({ tool: 'Bash', command })
    // The counting runs behind the call.
    for (let i = 0; i < 20; i++) await clock.advance(1)
  }
  await bash('npm test')
  expect(warmth()).toBe(1)
  await bash('npm test', true)
  await bash('npm test')
  expect(warmth()).toBe(6)
  await bash('npm test')
  expect(warmth()).toBe(6)
  await bash('git commit -m x')
  expect(warmth()).toBe(11)
})

test('well-known folders are told in words, others by their name', () => {
  const places: [string, string][] = [
    ['C:\\Users\\Sam', 'at home'], ['/home/sam', 'at home'], ['/Users/sam/', 'at home'],
    ['C:\\Users\\Sam\\Desktop', 'on the desktop'], ['C:\\Users\\Sam\\OneDrive\\Documents', 'among the documents'],
    ['D:\\', 'at the root of drive D'],
  ]
  for (const [root, told] of places) {
    expect(placeOf(root)).toBe(told)
    expect(isTold(told)).toBe(true)
  }
  // Only the person's own folders are known ones.
  expect(placeOf('C:\\Users\\Sam\\Desktop\\garden')).toBe('garden')
  expect(placeOf('D:\\work\\Desktop')).toBe('Desktop')
  expect(placeOf('')).toBe('')
  expect(isTold('garden')).toBe(false)
})

test('the place of a hatching ends in its time, however long the folder name', () => {
  expect(placeAndTime('C:\\work\\garden', '06:54')).toBe('garden, at 06:54')
  expect(placeAndTime('', '06:54')).toBe('at 06:54')
  const long = placeAndTime(`C:\\work\\${'x'.repeat(90)}`, '06:54')
  expect(long.endsWith(', at 06:54') && long.length <= 60).toBe(true)
  expect(isTold(placeAndTime('C:\\Users\\Sam\\Desktop', '06:54'))).toBe(true)
  expect(localTime(new Date(2026, 0, 5, 6, 4).getTime())).toBe('06:04')
})

describe('a caught aurora', () => {
  const [gem, one, two] = [{ ...pet('winter/yak'), shiny: true }, pet('winter/lynx'), pet('spring/cat')]
  const held = saveOf({ pets: [one, gem, two], active: gem.id, bonds: { [gem.id]: bond(20, DAY, 4, 2, 1), [one.id]: bond(9, '2026-06-01', 7) } })

  test('gives one other buddy a point, by chance and without a limit', () => {
    expect(shareAurora(held, () => 0).bonds).toEqual({ ...held.bonds, [one.id]: bond(10, '2026-06-01', 7) })
    expect(bondOf(shareAurora(held, () => 0.99), two.id).points).toBe(1)
    const rng = seeded(3)
    const after = times(40, held, save => shareAurora(save, rng))
    const gained = [bondOf(after, one.id).points - 9, bondOf(after, two.id).points]
    expect(gained[0]! + gained[1]!).toBe(40)
    expect(Math.min(...gained)).toBeGreaterThan(5)
    expect(after.bonds[gem.id]).toEqual(held.bonds[gem.id])
  })

  test('goes to a buddy that can still grow closer', () => {
    const full = { ...held, bonds: { ...held.bonds, [one.id]: bond(pointsFor(10)) } }
    expect(bondOf(shareAurora(full, () => 0), two.id).points).toBe(1)
    const all = { ...full, bonds: { ...full.bonds, [two.id]: bond(pointsFor(10)) } }
    expect(shareAurora(all, () => 0)).toBe(all)
  })

  test('lifts the mood of the shiny buddy, up to 100, and of nobody else', () => {
    const cheered = delight({ ...held, moods: { [gem.id]: { joy: 40, craft: 20, day: DAY } } })
    expect(cheered.moods).toEqual({ [gem.id]: { joy: 90, craft: 45, day: DAY } })
    expect(times(40, cheered, delight).moods[gem.id]?.joy).toBe(100)
    for (const save of [{ ...held, active: one.id }, { ...held, active: null }]) expect(delight(save)).toBe(save)
  })

  test('counts once in four and a half minutes, whichever buddy is out, also after a restart', () => {
    const all = { ...held, pets: [one, gem, { ...two, shiny: true }] }
    const after = catchAurora(all, 1_000_000, () => 0)
    expect(after).toMatchObject({ skyAt: 1_000_000, moods: { [gem.id]: { joy: 50, craft: 25 } } })
    const later = readSave(JSON.parse(JSON.stringify({ ...after, active: two.id })))!
    expect(catchAurora(later, 1_269_999, () => 0)).toBe(later)
    expect(catchAurora(later, 1_270_000, () => 0).moods[two.id]).toMatchObject({ joy: 50, craft: 25 })
    // A clock that was set back does not lock it.
    expect(catchAurora(later, 900_000, () => 0)).not.toBe(later)
    expect(catchAurora({ ...all, active: one.id }, 1_000_000, () => 0).skyAt).toBeUndefined()
  })

  test('gives nothing without a shiny buddy that is out, or without others', () => {
    for (const save of [{ ...held, active: one.id }, { ...held, active: null }, { ...held, pets: [gem] }]) expect(shareAurora(save, () => 0)).toBe(save)
  })
})

describe('a fallen star', () => {
  const id = 'winter/lynx'
  const legend = withBuddy(id, { pets: [{ ...pet(id), rarity: 4 }], moods: { [id]: { joy: 80, craft: 80, day: DAY } } })

  test('comes with 1 pat in 1000, to a legendary only', () => {
    expect(dropStar(legend, () => 0.00099).moods[id]?.northern).toBe(1)
    expect(dropStar(legend, () => 0.001)).toBe(legend)
    for (const save of [{ ...legend, pets: [{ ...pet(id), rarity: 3, shiny: true }] }, { ...legend, active: null }]) expect(dropStar(save, () => 0)).toBe(save)
  })

  test('makes the next gift epic or legendary, once each, and lasts through work, nights and the store', () => {
    const lit = times(2, legend, save => dropStar(save, () => 0))
    const later = readSave(JSON.parse(JSON.stringify(stir({ ...lit, day: NEXT }, 'commit'))))!
    expect(later.moods[id]?.northern).toBe(2)
    const rng = seeded(5)
    const levels = Array.from({ length: 2_000 }, () => rollFind(lit, rng)!.level)
    expect([...new Set(levels)].sort()).toEqual([10, 9])
    expect(Math.abs(levels.filter(level => level === 10).length / 2_000 - 0.25)).toBeLessThan(0.04)
    const once = spendStar(spendMood(lit))
    expect(once.moods[id]).toEqual({ joy: 45, craft: 45, day: DAY, northern: 1 })
    expect(spendStar(once).moods[id]).toEqual({ joy: 45, craft: 45, day: DAY })
    expect(spendStar(legend)).toBe(legend)
  })

  test('is all that betters gifts: a shiny buddy brings what others bring', () => {
    const shiny = { ...legend, pets: [{ ...pet(id), rarity: 4, shiny: true }] }
    const [a, b] = [seeded(8), seeded(8)]
    for (let i = 0; i < 200; i++) expect(rollFind(shiny, a)).toEqual(rollFind(legend, b))
  })
})

describe('a wish', () => {
  const id = 'winter/lynx'
  const gem = withBuddy(id, { pets: [{ ...pet(id), shiny: true }] })

  test('warms the egg by 3, once a day', () => {
    const after = times(3, gem, wish)
    expect(after.egg?.warmth).toBe(3)
    expect(wish({ ...after, day: NEXT }).egg?.warmth).toBe(6)
    expect(readSave(JSON.parse(JSON.stringify(after)))?.wishDay).toBe(DAY)
  })

  test('waits while there is no egg to warm, and needs a shiny buddy', () => {
    for (const save of [{ ...gem, egg: null }, { ...gem, egg: egg(25, true) }, withBuddy(id)]) expect(wish(save)).toBe(save)
  })
})
