import { expect, test } from 'claude-code/testing'
import type { PetGift, PetRecord, PetSave } from '../types'
import { PICTURE as PICTURE_SIZE, boostOf, CARD, cardsOf, drawPicture, isPicture, readPicture, SYMBOLS, tierOf } from '../hooks/cards'
import { Cells, widthOf } from '../hooks/cells'
import { addPicture } from '../hooks/gifts'
import { boost, readSave } from '../hooks/nest'
import { REFERENCES } from '../hooks/lines'
import { paintPixels, PALETTE } from '../hooks/pixels'

const HAT = ['   .-o-.', " .'     '.", '/_|_|_|_|_\\']
const INKS = ['...SSWSS', '.RR.....RR', 'RRRRRRRRRRR']
const answer = (rows: string[], inks = INKS, head = 'DESCRIPTION: It glows.\nSTAT: Snark') => `${head}\nART:\n\`\`\`\n${rows.join('\n')}\n\`\`\`\nCOLOURS:\n\`\`\`\n${inks.join('\n')}\n\`\`\``
const laid = (rows: string[], blank: string) => [...Array.from({ length: 2 }, () => ''), ...rows.map(row => blank.repeat(2) + row), '', ''].map(row => row.padEnd(16, blank)).join('')
const PICTURE = { art: laid(HAT, ' '), ink: laid(INKS, '.') }
/** As earlier versions made them: of characters, and of fewer pixels. */
const SMALL = { art: `/######\\${' '.repeat(52)}`, ink: `R${'.'.repeat(59)}` }
const PIXELS = { art: `RRWW${'.'.repeat(12)}`.repeat(14) }
const FEW = { art: `RRWW${'.'.repeat(8)}`.repeat(10) }
const gift = (more: Partial<PetGift> = {}): PetGift => ({ n: 1, text: 'a hat', level: 1, from: 'Crumpet', on: '2026-03-10', ...more })

test('a drawing is read with its colours, its line and its stat, and set in the middle; what does not fit is refused', () => {
  expect(readPicture(answer(HAT))).toEqual({ ...PICTURE, about: 'It glows.', stat: 'snark' })
  // Indented as a whole, it is the same picture.
  expect(readPicture(answer(HAT.map(row => `    ${row}`), INKS.map(row => `....${row}`)))).toMatchObject(PICTURE)
  // Colours that slipped sideways, or lost their blanks, still find their marks.
  expect(readPicture(answer(HAT, INKS.map(row => `..${row}`)))?.ink).toBe(PICTURE.ink)
  expect(readPicture(answer(HAT, ['SSWSS', 'RR.....RR', 'RRRRRRRRRRR']))?.ink).toBe(PICTURE.ink)
  expect(readPicture(answer(HAT, ['...sswss', '.rr.....RR']))?.ink).toContain('.rr.....RR')
  expect(readPicture(answer(HAT, ['?']))).toMatchObject({ art: PICTURE.art, ink: '.'.repeat(112) })
  expect(readPicture(answer(HAT, INKS, 'STAT: charm'))).toEqual({ ...PICTURE, about: '' })
  // A word of goodbye is no colour, and no row.
  expect(readPicture(`ART:\n${HAT.join('\n')}\n\nCOLOURS:\n${INKS.join('\n')}\n\nEnjoy your hat!`)).toMatchObject(PICTURE)
  // A blank row under steam is part of the drawing, however its colours show it.
  for (const gap of ['', '....']) expect(readPicture(answer([' ) )', '', ...HAT], ['.W.W', gap, ...INKS]))).toMatchObject({ art: expect.stringContaining(HAT[2]!), ink: expect.stringMatching(/W\.W.*RRRRRRRRRRR/) })
  const wide = answer([`/${'_'.repeat(15)}\\`])
  const high = answer(Array.from({ length: 8 }, () => '/______\\'))
  for (const bad of ['', 'I would rather not.', wide, high, answer(['  o']), answer([])]) expect(readPicture(bad)).toBeUndefined()
  // A symbol that was not offered could be two cells wide.
  expect(readPicture(answer(['╭────────╮', '│  ⚡   ♥│', '╰────────╯']))?.art).toContain('│  *   ♥│')
  for (const [, marks] of SYMBOLS) for (const mark of marks) expect(widthOf(mark), mark).toBe(1)
})

test('pictures of every earlier version are still pictures', () => {
  for (const { art, ink } of [PICTURE, SMALL, { ink: undefined, ...PIXELS }, { ink: undefined, ...FEW }]) expect(isPicture(art, ink)).toBe(true)
  expect(isPicture(SMALL.art)).toBe(false)
  const marks = [...'╭╮╰╯─│┌┐└┘├┤┬┴┼━┃┏┓┗┛═║╔╗╚╝╱╲╳█▀▄▌▐▖▗▘▝▙▛▜▟▁▂▃▅▆▇░▒▓●○◉◦•◆◇■□▲△▼▽◢◣◤◥◠◡★☆✦✧♪♫♥≈°·']
  for (const mark of marks) expect(isPicture(mark.repeat(60), 'W'.repeat(60)), mark).toBe(true)
})

test('a higher tier raises more', () => {
  expect(Array.from({ length: 10 }, (_, i) => tierOf(i + 1))).toEqual([0, 0, 0, 0, 1, 1, 2, 2, 3, 4])
  expect([1, 5, 7, 9, 10].map(level => boostOf(gift({ level })).raise)).toEqual([1, 2, 3, 5, 8])
  expect(boostOf(gift({ stat: 'wisdom' }))).toMatchObject({ at: 3, stat: 'wisdom' })
})

test('a gift raises a stat up to 100, and is kept when there is nothing to raise', () => {
  const pet: PetRecord = { id: 'winter/kettle', name: 'Crumpet', rarity: 2, shiny: false, eye: '·', hat: 'none', gender: 'boy', stats: [50, 60, 40, 95, 20] }
  const save: PetSave = { ...readSave(undefined)!, pets: [pet], active: pet.id, gifts: [gift({ level: 10, stat: 'wisdom' })] }
  const after = boost(save, 1)
  expect(after.pets[0]?.stats).toEqual([50, 60, 40, 100, 20])
  expect(after.gifts).toEqual([])
  const again = { ...after, gifts: save.gifts }
  expect(boost(again, 1)).toBe(again)
  const alone = { ...save, active: null }
  expect(boost(alone, 1)).toBe(alone)
  expect(readSave(save)?.gifts).toEqual(save.gifts)
  const drawn = [gift({ stat: 'chaos', about: 'It glows.', ...PICTURE })]
  expect(readSave({ ...save, gifts: drawn })?.gifts).toEqual(drawn)
  for (const old of [SMALL, PIXELS, FEW]) {
    const older = [gift({ about: 'It glows.', ...old })]
    expect(readSave({ ...save, gifts: older })?.gifts).toEqual(older)
    expect(addPicture({ ...save, gifts: older }, older[0]!, { ...PICTURE, about: 'New.' }).gifts).toEqual([gift({ about: 'New.', ...PICTURE })])
  }
  expect(readSave({ ...save, gifts: [gift({ stat: 'charm', art: 'bad' })] })?.gifts).toEqual([gift()])
})

test('a page holds two rows of three cards, and never more; in less room it holds what fits', () => {
  for (const [columns, height, size] of [[68, 23, 6], [68, 22, 6], [68, 21, 3], [57, 16, 3], [46, 14, 2], [300, 90, 6]] as const) {
    const area = { x: 1, y: 2, columns, rows: height }
    const { cards, size: held, page, pages } = cardsOf(area, 100, 50)
    expect(held, `${columns}x${height}`).toBe(size)
    expect([page, pages]).toEqual([Math.floor(50 / size), Math.ceil(100 / size)])
    expect(cards.map(card => card.spot)).toContain(50)
    for (const [i, { area: one }] of cards.entries()) {
      expect(one.x + one.columns).toBeLessThanOrEqual(area.x + columns)
      expect(one.y + one.rows).toBeLessThanOrEqual(area.y + height - 4)
      for (const { area: other } of cards.slice(i + 1)) expect(other.x >= one.x + one.columns || other.y >= one.y + one.rows).toBe(true)
    }
  }
  expect(cardsOf({ x: 1, y: 2, columns: 68, rows: 23 }, 8, 7)).toMatchObject({ page: 1, pages: 2, cards: [{ spot: 6 }, { spot: 7 }] })
})

test('two pixels share a cell, and what is empty lets the ground through', () => {
  const cells = new Cells(6, 2)
  cells.put(0, 0, '______')
  paintPixels(cells, ['RRW.', 'RB.G', 'Y'], 0, 0)
  const [red, blue, white, green, yellow] = ['R', 'B', 'W', 'G', 'Y'].map(letter => PALETTE[letter]?.[1])
  expect(cells.runs()[0]).toMatchObject([{ text: '█', color: red }, { text: '▀', color: red, back: blue }, { text: '▀', color: white }, { text: '▄', color: green }, { text: '__' }])
  expect(cells.runs()[0]?.[2]?.back).toBeUndefined()
  expect(cells.runs()[1]?.[0]).toMatchObject({ text: expect.stringMatching(/^▀ *$/), color: yellow })
})

test('a picture is drawn in its colours, older ones too, and a gift without one is wrapped', () => {
  const look = (picture: Pick<PetGift, 'art' | 'ink'>) => {
    const cells = new Cells(CARD.columns, CARD.rows)
    drawPicture(cells, picture, 1, 1)

    return cells.runs().flat().filter(run => run.text.trim())
  }
  expect(look(PICTURE).map(run => run.color)).toEqual(['inactive', 'text', 'inactive', PALETTE.R?.[1], PALETTE.R?.[1]])
  expect(look(SMALL)).toMatchObject([{ text: expect.stringMatching(/^\/######\\/), color: PALETTE.R?.[1] }])
  expect(look({ art: SMALL.art, ink: '.'.repeat(60) })).toMatchObject([{ color: 'inactive' }])
  // A mark without a colour takes one from its picture, a shade as well.
  expect(look({ art: SMALL.art, ink: `r${'.'.repeat(59)}` })[0]).toMatchObject({ color: PALETTE.r?.[1] })
  for (const old of [FEW, PIXELS]) expect(look(old)[0]).toMatchObject({ text: '██', color: PALETTE.R?.[1] })
  expect(look({})[0]).toMatchObject({ color: PALETTE.Y?.[1] })
})

test('a late picture never lands on another gift with the same number, and the stat that was shown is the one that rises', () => {
  const save: PetSave = { ...readSave(undefined)!, gifts: [gift({ text: 'a new hat' })] }
  const picture = { ...PICTURE, about: 'Old.', stat: 'snark' }
  expect(addPicture(save, { n: 1, text: 'an old hat' }, picture)).toBe(save)
  expect(addPicture(save, { n: 1, text: 'a new hat' }, picture).gifts[0]).toMatchObject(picture)
  const pet: PetRecord = { id: 'winter/kettle', name: 'Crumpet', rarity: 2, shiny: false, eye: '·', hat: 'none', gender: 'boy', stats: [50, 60, 40, 95, 20] }
  const drawn = { ...save, pets: [pet], active: pet.id, gifts: [gift({ stat: 'snark' })] }
  expect(addPicture(drawn, { n: 1, text: 'a hat' }, { ...picture, stat: 'chaos' }).gifts[0]?.stat).toBe('snark')
  expect(boost(drawn, 1, 'patience').pets[0]?.stats).toEqual([50, 61, 40, 95, 20])
})

test('each drawing the model learns from fits a card and has a colour for every mark', () => {
  const examples = REFERENCES.split(/\n\n/)
  expect(examples.length).toBe(11)
  for (const example of examples) {
    const [, art = '', ink = ''] = /ART:\n([\s\S]*)\nCOLOURS:\n([\s\S]*)/.exec(example) ?? []
    expect(art.replace(/[^ \n]/g, '#').replaceAll(' ', '.'), example).toBe(ink.replace(/[A-Za-z]/g, '#'))
    expect(readPicture(example), example).toBeDefined()
    expect(Math.max(...art.split('\n').map(row => row.length)), example).toBeLessThanOrEqual(PICTURE_SIZE.columns - 2)
  }
})
