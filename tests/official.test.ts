// Buddies hatched with Claude Code's own /buddy. The account ids are made up.
import { describe, expect, test } from 'claude-code/testing'
import { officialPet, officialPets } from '../hooks/official'

const ACCOUNT = '00000000-0000-4000-8000-000000000001'
const fileOf = (hatches: object, april: object = {}) => JSON.stringify({ accounts: { [ACCOUNT]: { hatches, april } } })

const EXPECTED = [
  { id: 'winter/cuppa', name: 'Oatcake', rarity: 2, shiny: false, eye: '°', hat: 'icecrown', gender: 'boy', stats: [32, 23, 37, 84, 61] },
  { id: 'spring/cat', name: 'Protractor', rarity: 1, shiny: false, eye: '×', hat: 'tophat', gender: 'girl', stats: [7, 24, 78, 36, 31] },
]

describe('buddies of /buddy', () => {
  test('the same account and seed always give the same buddies', () => {
    expect(officialPets(fileOf({ 'winter-2026': {} }, { seed: 1234567, hadCompanion: true }))).toEqual(EXPECTED)
    expect(officialPet(1234567, 'spring')).toEqual(EXPECTED[1])
  })

  test('only those that were hatched come along', () => {
    expect(officialPets(fileOf({}, { seed: 1234567, hadCompanion: false }))).toEqual([])
    expect(officialPets(fileOf({ 'april-2026': {} }, { seed: 1234567, hadCompanion: false }))).toHaveLength(1)
    expect(officialPets(fileOf({ 'winter-2026': {} }))).toHaveLength(1)
  })

  test('a file that makes no sense brings nobody', () => {
    for (const file of ['', '{', 'null', '[]', '{"accounts":[]}', '{"accounts":{"a":null}}', fileOf({}, { seed: 'x', hadCompanion: true })]) expect(officialPets(file)).toEqual([])
  })
})
