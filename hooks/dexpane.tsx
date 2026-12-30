import type { ClientModule, ClientSurface } from 'claude-code'
import type { PetGift, PetMemory, PetNews, PetRecord, PetSave, PetSpeech } from '../types'
import { kindOf, movesFor, SETS, type Move, type Season } from './catalog'
import { boostOf, cardsOf } from './cards'
import { eggAreas } from './choice'
import { buttonsOf, drawDex, giftsArea, layoutOf, listed, pitchOf, shiftFor, type DexLayout, type Question, type Tab } from './dex'
import { pick } from './dice'
import { countParts, PAGES, tabsOf, type EntryView, type Place } from './entry'
import { drawHatch, hatchLength, OUT_AT } from './hatching'
import { stepAt } from './motion'
import { isReady, MOST_STAT, petOf, whyNoBoost, whyNoGift, whyNoMerge, whyNoPrestige, whyNoTrade } from './nest'
import { MOST_COLUMNS, MOST_ROWS, paint } from './paint'
import { capital, holds } from './panel'

type DexProps = {
  /** With the newest gifts only: all of them could be too much for one drawing. */
  save: PetSave
  giftCount: number
  /** The memory of one pet: those of all would be too much for one drawing. */
  past: { id: string; memory: PetMemory } | null
  news: PetNews
  speech: PetSpeech | null
  south: boolean
  /** The local date. */
  today: string
  columns: number
  rows: number
}

type DexRequest =
  | { do: 'hatch'; set: Season }
  | { do: 'trade' | 'prestige' | 'merge' | 'gift' | 'choose' | 'show'; id: string }
  | { do: 'boost'; id: string; stat: string }
  | { do: 'hide' }
  | { do: 'draw'; id?: string }

const TICK = 100
/** Columns the pet steps aside in one tick. */
const ASIDE = 2

/** Everything the screen holds; one object for its life, wrapped so that setState sees a change. */
type Dex = {
  cursor: string
  place: Place
  ms: number
  news: number
  trick?: { move: Move; since: number }
  trickAt: number
  /** Columns the pet stands aside for its trick. */
  shift: number
  scene?: { pet: PetRecord; ms: number; isMerged?: boolean }
  asking?: Question
  tab: Tab
  /** The spot of the picked gift, the newest first. */
  gift: number
  /** The number of that gift, to find it again when others come and go. */
  giftN?: number
  /** The gift used last. It stays on show until the save is written, and a second press must not use it or another. */
  used?: { n: number; message: string }
  /** Set once missing pictures were asked for. */
  hasDrawn?: boolean
  mouse?: { x: number; y: number }
  choosing?: Season
  /** Set while the list shows every kind, not only those found. */
  isAll?: boolean
  message?: string
  /** The pet whose memory was asked for last. */
  asked?: string
  stopTicks?: () => void
}
type Held = { dex: Dex }
type Post = (request: DexRequest) => void
/** What the keys and the mouse act upon. */
type Desk = { dex: Dex; props: DexProps; layout: DexLayout; size: { columns: number; rows: number } }

const seasonOf = (dex: Dex): Season => dex.choosing ?? kindOf(dex.cursor)?.set ?? 'winter'
const shownPet = (dex: Dex, save: PetSave) => petOf(save, dex.cursor)
const memoryIn = (dex: Dex, { past }: DexProps) => (past && past.id === dex.cursor ? past.memory : undefined)

function open({ save, news }: DexProps): Dex {
  const cursor = save.active ?? listed({ save })[0] ?? ''
  const dex: Dex = { cursor, place: { page: 0, part: 0 }, ms: 0, news: news.n, trickAt: 600, shift: 0, tab: 'buddies', gift: 0 }
  if (save.pets.length === 0 && isReady(save)) dex.choosing = 'spring'

  return dex
}

function moveTo(dex: Dex, cursor: string) {
  dex.cursor = cursor
  dex.place = { ...dex.place, part: 0 }
  dex.trick = undefined
  dex.trickAt = dex.ms + 600
}

/** Starts a trick, after the time the pet needs to step aside for it. */
function playTrick({ dex, layout }: Desk) {
  const own = kindOf(dex.cursor)?.tricks ?? []
  const move = pick(Math.random, own.length > 0 ? own : [...movesFor('pet'), ...movesFor('streak')])
  dex.trick = { move, since: dex.ms + Math.ceil(shiftFor(move, layout.screen) / ASIDE) * TICK }
}

function tick(desk: Desk) {
  const { dex, props, layout } = desk
  dex.ms += TICK
  if (dex.scene) dex.scene.ms += TICK
  if (dex.trick && !stepAt(dex.trick.move, dex.ms - dex.trick.since)) {
    dex.trick = undefined
    dex.trickAt = dex.ms + 4_000 + Math.random() * 4_000
  }
  const aside = dex.trick ? shiftFor(dex.trick.move, layout.screen) : 0
  dex.shift += Math.max(-ASIDE, Math.min(ASIDE, aside - dex.shift))
  const isCovered = dex.scene || dex.choosing || dex.asking || dex.tab !== 'buddies'
  if (!isCovered && !dex.trick && dex.ms >= dex.trickAt && shownPet(dex, props.save)) playTrick(desk)
}

function startChoosing(dex: Dex, save: PetSave) {
  if (!isReady(save)) {
    dex.message = save.egg ? 'The egg is not warm enough yet.' : 'There is no egg to hatch.'

    return
  }
  dex.choosing = seasonOf(dex)
}

function confirmEgg(dex: Dex, set: Season, post: Post) {
  post({ do: 'hatch', set })
  dex.choosing = undefined
}

/** Skips to the card, or leaves it for the new pet's entry. */
function passScene(dex: Dex, scene: NonNullable<Dex['scene']>) {
  const length = hatchLength(scene.pet.rarity, scene.pet.shiny)
  if (scene.ms < length) scene.ms = length
  else {
    dex.scene = undefined
    dex.tab = 'buddies'
    dex.place = { page: 0, part: 0 }
    moveTo(dex, scene.pet.id)
  }
}

const listSize = (layout: DexLayout) => (layout.isTiny ? 10 : layout.list.rows)

/** Moves through the list by rows, or by a page, which keeps the row. */
function browse({ dex, props, layout }: Desk, key: string): boolean {
  const spots = listed({ save: props.save, isAll: dex.isAll })
  const at = Math.max(0, spots.indexOf(dex.cursor))
  const go = (spot: number) => moveTo(dex, spots[Math.max(0, Math.min(spots.length - 1, spot))] ?? dex.cursor)
  const size = listSize(layout)
  const rows: Record<string, number> = { up: -1, k: -1, down: 1, j: 1, home: -spots.length, end: spots.length }
  const pages: Record<string, number> = { pageup: -1, pagedown: 1 }
  const [byRow, byPage] = [rows[key], pages[key]]
  if (byRow !== undefined) go(at + byRow)
  else if (byPage !== undefined) {
    const page = Math.floor(at / size) + byPage
    // Beyond the first and the last there is no page to turn to.
    if (page >= 0 && page * size < spots.length) go(at + byPage * size)
  } else return false

  return true
}

/** Turns the entry: through the parts of a long page first, then to the next page. */
function turn({ dex, props, layout }: Desk, by: 1 | -1) {
  const kind = kindOf(dex.cursor)
  if (!kind || !shownPet(dex, props.save)) return
  const { save, today } = props
  const partsAt = (page: number) => {
    const view: EntryView = { save, cursor: dex.cursor, today, memory: memoryIn(dex, props), place: { page, part: 0 } }

    return countParts(layout.entry, view, kind)
  }
  const { page } = dex.place
  const part = Math.min(dex.place.part, partsAt(page) - 1) + by
  if (part >= 0 && part < partsAt(page)) dex.place = { page, part }
  else if (PAGES[page + by]) dex.place = { page: page + by, part: by > 0 ? 0 : partsAt(page - 1) - 1 }
}

/** The keys of the gifts tab; the newest gift is the first. */
function pressGifts({ dex, props: { save }, layout }: Desk, key: string, post: Post) {
  const last = save.gifts.length - 1
  const at = Math.max(0, Math.min(last, dex.gift))
  const { across, size, page, pages } = cardsOf(giftsArea(layout), save.gifts.length, at)
  const row = layout.isTiny ? 1 : across
  const steps: Record<string, number> = { left: -1, right: 1, up: -row, k: -row, down: row, j: row, pageup: -size, pagedown: size, home: -last, end: last }
  if (key === 'g' || key === 'b' || key === 'backspace') dex.tab = 'buddies'
  else if (key === 'h') startChoosing(dex, save)
  // After the last page comes the first.
  else if (key === 'n') dex.gift = ((page + 1) % pages) * size
  else if (steps[key] !== undefined) dex.gift = Math.max(0, Math.min(last, at + steps[key]))
  else if ((key === 's' || key === 'return') && dex.used && dex.used.n === dex.giftN) dex.message = dex.used.message
  else {
    const gift = save.gifts[last - at]
    if (gift) handleGift(dex, save, gift, key, post)
  }
}

/** What can be done with the picked gift. */
function handleGift(dex: Dex, save: PetSave, gift: PetGift, key: string, post: Post) {
  const id = String(gift.n)
  const use = (message: string) => {
    dex.message = message
    dex.used = { n: gift.n, message }
  }
  if (key === 'r') {
    dex.message = 'Drawing it again...'
    post({ do: 'draw', id })
  } else if (key === 's') {
    const pet = petOf(save, save.active)
    dex.message = whyNoBoost(save, gift.n)
    if (dex.message || !pet) return
    const { at, stat, raise } = boostOf(gift)
    use(`${pet.name}: ${stat} rises to ${Math.min(MOST_STAT, (pet.stats[at] ?? 0) + raise)}.`)
    post({ do: 'boost', id, stat })
  } else if (key === 'return') {
    dex.message = whyNoGift(save, gift.n)
    if (!dex.message) {
      use(`${capital(gift.text)}: the egg warms by ${gift.level}.`)
      post({ do: 'gift', id })
    }
  }
}

const giftAt = (save: PetSave, spot: number) => save.gifts[save.gifts.length - 1 - spot]?.n

/** Keeps the same gift picked when others come or go, and a spot that exists. */
function followGift(dex: Dex, save: PetSave) {
  const at = save.gifts.toReversed().findIndex(gift => gift.n === dex.giftN)
  dex.gift = at >= 0 ? at : Math.max(0, Math.min(dex.gift, save.gifts.length - 1))
  dex.giftN = giftAt(save, dex.gift)
  // Its number is free again once it is gone.
  if (!save.gifts.some(gift => gift.n === dex.used?.n)) dex.used = undefined
}

function openGifts(dex: Dex) {
  dex.tab = 'gifts'
  dex.gift = 0
}

/** The keys that ask before they do something for good. */
const QUESTIONS: Record<string, { do: Question['do']; whyNot: (save: PetSave, id: string) => string | undefined }> = {
  t: { do: 'trade', whyNot: whyNoTrade },
  p: { do: 'prestige', whyNot: whyNoPrestige },
  m: { do: 'merge', whyNot: whyNoMerge },
}

function press(desk: Desk, pressed: string, post: Post): void {
  // The keys are named in capitals, so those work too.
  const key = pressed.toLowerCase()
  const { dex, props } = desk
  const { save } = props
  dex.message = undefined
  if (dex.scene) return passScene(dex, dex.scene)
  const pet = shownPet(dex, save)

  const question = QUESTIONS[key]

  if (dex.asking) {
    if (key === 'y') post({ do: dex.asking.do, id: dex.asking.pet.id })
    dex.asking = undefined
  } else if (dex.choosing) {
    const wanted: Season | undefined = key === 'left' ? 'spring' : key === 'right' ? 'winter' : undefined
    if (wanted) dex.choosing = wanted
    else if (key === 'return') confirmEgg(dex, dex.choosing, post)
    else if (key === 'b' || key === 'backspace') dex.choosing = undefined
  } else if (dex.tab === 'help') dex.tab = key === 'g' ? 'gifts' : 'buddies'
  else if (key === '?') dex.tab = 'help'
  else if (dex.tab === 'gifts') pressGifts(desk, key, post)
  else if (key === 'g') openGifts(dex)
  else if (key === 'a') dex.isAll = !dex.isAll
  else if (browse(desk, key)) return
  else if (key === 'left' || key === 'right') turn(desk, key === 'right' ? 1 : -1)
  else if (/^[1-4]$/.test(key)) {
    if (pet) dex.place = { page: Number(key) - 1, part: 0 }
  } else if (key === 'n') {
    const own = listed({ save, isAll: true }).filter(id => petOf(save, id))
    moveTo(dex, own[(own.indexOf(dex.cursor) + 1) % own.length] ?? dex.cursor)
  } else if (key === 'return') {
    if (pet) post({ do: 'choose', id: pet.id })
    else dex.message = 'You have not found this one yet.'
  } else if (key === 'h') startChoosing(dex, save)
  else if (question) {
    dex.message = question.whyNot(save, pet?.id ?? '')
    if (!dex.message && pet) dex.asking = { do: question.do, pet }
  } else if (key === 'x') post({ do: 'hide' })
}

const buttonAt = ({ dex, props, size }: Desk, x: number, y: number) => {
  if (dex.scene) return undefined
  const { tabs, others } = buttonsOf({ ...dex, save: props.save, giftCount: props.giftCount, south: false, today: props.today }, size.columns, size.rows)

  return [...tabs, ...others].find(button => holds(button.area, x, y))
}

function click(desk: Desk, x: number, y: number, post: Post): void {
  const { dex, props, layout, size } = desk
  const { save } = props
  const button = buttonAt(desk, x, y)
  // A button does what its key does.
  if (button) {
    if (button.isOpen) return
    // A tab opens at once, also while a question stands open.
    if (button.isOpen === false) dex.asking = undefined

    return press(desk, button.key, post)
  }
  dex.message = undefined
  if (dex.scene) return passScene(dex, dex.scene)
  if (dex.asking) {
    dex.asking = undefined

    return
  }
  if (dex.choosing) {
    const areas = eggAreas(size.columns, size.rows)
    const hit = SETS.find(set => holds(areas[set], x, y))
    // The first click picks an egg, the next one on it hatches it.
    if (hit && hit === dex.choosing) confirmEgg(dex, hit, post)
    else if (hit) dex.choosing = hit

    return
  }
  const { list, screen, entry, isTiny } = layout
  if (isTiny || dex.tab === 'help') return
  if (dex.tab === 'gifts') {
    const hit = cardsOf(giftsArea(layout), save.gifts.length, dex.gift).cards.find(({ area }) => holds(area, x, y))
    if (hit) dex.gift = hit.spot

    return
  }
  const spots = listed({ save, isAll: dex.isAll })
  const page = Math.floor(Math.max(0, spots.indexOf(dex.cursor)) / list.rows)
  const spot = holds(list, x, y) ? spots[page * list.rows + Math.floor((y - list.y) / pitchOf(spots.length, list.rows))] : undefined
  const tab = tabsOf(entry).findIndex(area => holds(area, x, y))
  if (spot !== undefined) moveTo(dex, spot)
  else if (tab >= 0 && shownPet(dex, save)) dex.place = { page: tab, part: 0 }
  else if (holds(screen, x, y) && shownPet(dex, save) && !dex.trick) playTrick(desk)
}

function hear(dex: Dex, { news, save }: DexProps) {
  if (news.n === dex.news) return
  const shownId = news.hatched ?? news.merged
  const pet = shownId ? petOf(save, shownId) : undefined
  // The news can come one draw ahead of the collection that holds the pet.
  if (shownId && (!pet || (news.merged && !pet.shiny))) return
  dex.news = news.n
  dex.message = news.trouble
  if (news.trouble) dex.used = undefined
  if (pet) dex.scene = news.merged ? { pet, ms: OUT_AT, isMerged: true } : { pet, ms: 0 }
}

function keepTicking(desk: Desk, surface: ClientSurface<Held>) {
  const { dex, layout } = desk
  dex.stopTicks?.()
  dex.stopTicks = undefined
  // In the smallest layout only a hatching moves.
  const isMoving = !layout.isTiny || dex.scene !== undefined
  if (!isMoving || !surface.isWindowFocused || surface.isMotionReduced) return
  dex.stopTicks = surface.every(TICK, () => {
    tick(desk)
    surface.setState({ dex })
  })
}

const DexPane: ClientModule<DexProps, Held> = (props, surface) => {
  const { save, south, speech, today } = props
  const dex = surface.state?.dex ?? open(props)
  if (!surface.state) surface.setState({ dex })
  hear(dex, props)
  followGift(dex, save)
  const spots = listed({ save, isAll: dex.isAll })
  // The shown buddy can leave the list, by a trade or by the way back from all.
  if (!spots.includes(dex.cursor)) moveTo(dex, save.active ?? spots[0] ?? '')

  const [allColumns, allRows] = [surface.columns || props.columns, surface.rows || props.rows]
  const columns = Math.min(MOST_COLUMNS, allColumns)
  const rows = Math.min(MOST_ROWS, allRows)
  const margin = { left: Math.floor((allColumns - columns) / 2), top: Math.floor((allRows - rows) / 2) }
  const desk: Desk = { dex, props, layout: layoutOf(columns, rows, { save, isAll: dex.isAll }), size: { columns, rows } }
  const isStill = surface.isMotionReduced
  if (isStill) {
    dex.shift = 0
    if (dex.scene) dex.scene.ms = hatchLength(dex.scene.pet.rarity, dex.scene.pet.shiny)
  }
  keepTicking(desk, surface)

  /** Lets `act` change the screen, then asks for the memory that needs. */
  const handle = (act: (post: Post) => void) => {
    let hasPosted = false
    const post: Post = request => {
      hasPosted = true
      surface.post(request)
    }
    act(post)
    dex.giftN = giftAt(save, dex.gift)
    const pet = shownPet(dex, save)
    // Gifts from before there were pictures, or whose drawing failed, are drawn when they are looked at.
    if (!hasPosted && dex.tab === 'gifts' && !dex.hasDrawn && save.gifts.some(gift => !gift.art)) {
      dex.hasDrawn = true
      post({ do: 'draw' })
    }
    // One post fits in a frame; one skipped here is made up for by the next key.
    if (!hasPosted && pet && pet.id !== props.past?.id && pet.id !== dex.asked) {
      dex.asked = pet.id
      post({ do: 'show', id: pet.id })
    }
    surface.setState({ dex })
  }
  surface.onKey(({ key, ctrl, meta }) => {
    if (!ctrl && !meta) handle(post => press(desk, key, post))
  })
  surface.onPointer(({ type, button, x, y }) => {
    const spotOf = (mouse: Dex['mouse']) => {
      const area = mouse && buttonAt(desk, mouse.x, mouse.y)?.area

      return area && `${area.x},${area.y}`
    }
    const before = spotOf(dex.mouse)
    dex.mouse = type === 'leave' ? undefined : { x: x - margin.left, y: y - margin.top }
    if (spotOf(dex.mouse) !== before) surface.setState({ dex })
    if (type === 'down' && button === 'left') handle(post => click(desk, x - margin.left, y - margin.top, post))
  })

  const { scene, trick, ms } = dex
  if (scene) {
    const says = !scene.isMerged && speech?.petId === scene.pet.id ? speech.text : undefined

    return paint(drawHatch(scene.pet, south, scene.ms, columns, rows, { clock: ms, says, isMerged: scene.isMerged }), surface.elements, margin)
  }
  const isUp = trick !== undefined && !isStill && ms >= trick.since
  const step = isUp ? stepAt(trick.move, ms - trick.since)?.step : undefined

  return paint(drawDex({ ...dex, save, giftCount: props.giftCount, south, today, step, memory: memoryIn(dex, props) }, columns, rows), surface.elements, margin)
}

export default DexPane
