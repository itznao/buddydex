import { expect, test } from 'claude-code/testing'
import { drawBubble, inked, inkedAnsi, partAt, partsMs, toneOf, wrapWords } from '../hooks/bubble'
import { kinds, moves, SPRITE } from '../hooks/catalog'
import { Cells, widthOf } from '../hooks/cells'
import { SPARE } from '../hooks/companion'
import { drawHatch, OUT_AT } from '../hooks/hatching'
import { poseStrips } from '../hooks/pose'
import { drawFrame } from '../hooks/panel'
import { scenery } from '../hooks/weather'
import type { PetRecord } from '../types'

const rowsOf = (cells: Cells) => cells.runs().map(line => line.map(run => run.text).join('').replaceAll('\u00a0', ' '))

test('a width counts cells, not characters', () => {
  const widths = { abc: 3, 日本: 4, '🍜': 2, 'e\u0301': 1, 'q\u0301': 1, '👩‍💻': 2, '🇯🇵': 2, '🇯🇵🇫🇷': 4, '👍🏽': 2, '\u1112\u1161\u11ab': 2, 'क्‍ष': 2, '♥❀✦': 3 }
  for (const [text, width] of Object.entries(widths)) expect(widthOf(text), text).toBe(width)
})

test('wide glyphs keep every row its full width, and are never cut in half', () => {
  const cells = new Cells(6, 1)
  cells.put(0, 0, '日本語猫')
  expect(rowsOf(cells)).toEqual(['日本語'])
  cells.put(1, 0, 'x')
  expect(rowsOf(cells)).toEqual([' x本語'])
  cells.put(2, 0, 'y')
  expect(rowsOf(cells)).toEqual([' xy 語'])
  cells.put(3, 0, '猫')
  expect(rowsOf(cells)).toEqual([' xy猫 '])
})

test('a bubble and a frame close around wide text', () => {
  const text = 'hi 🍜 👩‍💻 ' + '日本語の猫'.repeat(8)
  const lines = wrapWords(text, 30)
  expect(lines.every(line => widthOf(line) <= 30)).toBe(true)
  expect(lines.join('').replaceAll(' ', '')).toBe('hi🍜👩‍💻' + '日本語の猫'.repeat(8))
  const cells = new Cells(39, 16)
  const area = drawBubble(cells, text, { right: 38, foot: 12, tail: 31 })
  drawFrame(cells, { x: 0, y: 12, columns: 20, rows: 3 }, '猫 cat')
  const rows = rowsOf(cells)
  for (const row of rows) expect(widthOf(row), row).toBe(39)
  for (const row of rows.slice(area.y, area.y + area.rows)) expect('╮│╯'.includes(row.trimEnd().at(-1) ?? ''), row).toBe(true)
})

test('a line about rainbows is a rainbow, the others have the colour of their topic, and the rest stay as they were', () => {
  const tones = {
    'the rainbow comes round again.': 'rainbow', 'I AM SHINIER THAN SHINY!': 'rainbow', 'mine. the sky can file a complaint.': 'rainbow', 'a rainbow egg!': 'rainbow',
    'Our egg is ready! Open /dex to hatch it.': 'egg', 'EGGS everywhere': 'egg',
    'I brought you a jar! It is a legendary gift.': 'legendary', 'a star chose our ground. my next gift will honour it.': 'legendary',
    'I brought you a jar! It is a rare gift.': 'reward', 'we levelled up!': 'reward', 'trust level: raised. no rollback planned.': 'reward', 'promoted at last. the paperwork took ages.': 'reward',
    'the log level is wrong.': undefined, 'who left this shell open?': undefined, 'that button color is off.': undefined, 'an eggplant, begging.': undefined, 'the machinery hums.': undefined,
  } as const
  for (const [text, tone] of Object.entries(tones)) {
    expect(toneOf(text), text).toBe(tone)
    expect(inked(text, tone).map(piece => piece.text).join('')).toBe(text)
    expect(inkedAnsi(text, tone).replace(/\u001b\[[\d;]*m/g, '')).toBe(text)
    const cells = new Cells(39, 12)
    drawBubble(cells, text, { right: 38, foot: 12, tail: 31 })
    const colors = new Set(cells.runs().flat().filter(run => /[a-z]/i.test(run.text)).map(run => run.color))
    if (tone === 'rainbow') expect(colors.size, text).toBeGreaterThan(5)
    else expect([...colors], text).toEqual([tone ? { egg: 'success', legendary: 'warning', reward: 'cyan' }[tone] : 'text'])
  }
})

test('snow stops at the ground, and what lies below stays still', () => {
  const below = (ms: number) => rowsOf(scenery(80, 24, ms, 15, false, 'winter')).slice(16)
  const first = below(0)
  expect(first.join('')).toContain('·')
  expect(first.join('')).not.toMatch(/[*❅]/)
  for (let ms = 500; ms < 20_000; ms += 700) expect(below(ms)).toEqual(first)
})

test('the shell leaves in two halves, not in one tick', () => {
  for (const id of ['winter/husky', 'spring/duck']) {
    const pet: PetRecord = { id, name: 'Bo', rarity: 0, shiny: false, eye: '·', hat: 'none', gender: 'boy', stats: [1, 2, 3, 4, 5] }
    // Runs of the shell's bold style, in the row through its widest part.
    const isShell = (run: { text: string; bold?: boolean; color?: string }) => run.bold && run.color === 'text' && run.text.trim()
    const parts = (ms: number) => drawHatch(pet, false, ms, 80, 24, { clock: 0 }).runs().flat().filter(isShell).length
    expect(parts(OUT_AT), id).toBeGreaterThan(10)
    expect(parts(OUT_AT + 200), id).toBeGreaterThan(6)
  }
})

test('no move reaches past the spare column beside the prompt', () => {
  const cut = kinds.flatMap(kind =>
    [...moves, ...kind.tricks].flatMap(({ id, steps }) =>
      steps
        .flatMap(step => poseStrips(kind, { eye: '·', hat: 'none' }, step))
        .filter(({ x, text }) => x + widthOf(text) > SPRITE.columns + SPARE)
        .map(() => `${kind.id} ${id}`),
    ),
  )
  expect(cut).toEqual([])
})

test('the parts of a long line follow at reading speed, and the last one stays', () => {
  const parts = ['a'.repeat(26), 'b'.repeat(10), 'c'.repeat(26)]
  expect([0, 1_900, 2_000, 3_200, 3_300, 60_000].map(ms => partAt(parts, ms)[0])).toEqual(['a', 'a', 'b', 'b', 'c', 'c'])
  expect(partAt([], 5)).toBe('')
})

test('a long line stays up until its last part was shown', () => {
  for (const room of [8, 26, 57]) {
    const parts = wrapWords('the river keeps a list of every stone '.repeat(12).trim(), room)
    expect(partAt(parts, partsMs(parts) - 1_900)).toBe(parts.at(-1)!)
  }
})
