import type { ClientModule, ClientSurface } from 'claude-code'
import type { PetRecord, PetSignal } from '../types'
import { kindOf, LEGENDARY, PARTY_HAT, SPRITE } from './catalog'
import { Cells, rainbow, widthOf, type Style } from './cells'
import { AURORA_MS, Mood } from './motion'
import { paint } from './paint'
import { drawCompany, drawGlow, drawStrips, friendX, petStyle, poseStrips, withEyes } from './pose'
import { drawAurora, drawHalo, drawNova, drawStar, drawTrail, frontAt } from './shine'
import { drawMotes } from './weather'

/** Room around the sprite: moves roam left, jumps and hearts go up. */
export const ROAM = 26
const HEADROOM = 10
/** The curtain of light of a shiny buddy, over its head. */
const AURORA = { columns: 28, rows: 6 } as const
const GLOW = '#fff0a8'
/** A column to the right, for moves that sway that way. */
export const SPARE = 1

type CompanionProps = {
  pet: PetRecord
  signal: PetSignal
  /** The pet that the signal calls out to play. */
  friend?: PetRecord
  isBirthday: boolean
  south: boolean
  /** When an aurora was last caught, and how long after this drawing none may come. */
  sky: { at: number; rest: number }
  /** Columns free to the left of the sprite, or 'face' for one line. */
  room: number | 'face'
}

// One object for the instance's life, wrapped so that setState sees a change.
type Held = { frame: Frame }
type Frame = {
  mood: Mood
  petId: string
  signal: number
  /** Who came out to play last. */
  friend?: PetRecord
  /** The catch whose rest the mood already keeps. */
  skyAt?: number
  hovered?: 'body' | 'name'
  timer?: { due: number; cancel: () => void }
  wasFocused: boolean
  /** Set while a click may be the one that brought the window forward. */
  arrival?: () => void
}

const FOCUS_CLICK_MS = 250

function begin({ pet, signal, south }: CompanionProps, isStill: boolean): Frame | undefined {
  const kind = kindOf(pet.id)
  if (!kind) return undefined
  const falls = kind.set === 'spring' ? ('petal' as const) : south ? undefined : ('flake' as const)

  return {
    mood: new Mood(kind, { falls }, Math.random, isStill),
    petId: pet.id,
    signal: signal.n,
    wasFocused: true,
  }
}

/** Keeps one timer, set for the mood's next change, and none while the window rests. */
function arm(frame: Frame, surface: ClientSurface<Held>) {
  const due = surface.isWindowFocused ? frame.mood.nextDue() : undefined
  if (due !== undefined && frame.timer && frame.timer.due <= due) return
  frame.timer?.cancel()
  frame.timer = undefined
  if (due === undefined) return
  const cancel = surface.every(due - frame.mood.now, () => {
    cancel()
    frame.timer = undefined
    const wasLit = frame.mood.auroraAge !== undefined
    frame.mood.advance(due)
    if (!wasLit && frame.mood.auroraAge !== undefined) surface.post({ do: 'aurora' })
    surface.setState({ frame })
  })
  frame.timer = { due, cancel }
}

const centred = (text: string, width: number) => Math.floor((width - widthOf(text)) / 2)

const Companion: ClientModule<CompanionProps, Held> = (props, surface) => {
  const { pet, signal, room } = props
  const last = surface.state?.frame
  const held = last?.petId === pet.id ? last : undefined
  if (!held) last?.timer?.cancel()
  const frame = held ?? begin(props, surface.isMotionReduced)
  if (!frame) return surface.elements.Box({})
  if (!held) surface.setState({ frame })

  const { mood } = frame
  mood.isStill = surface.isMotionReduced
  // The one-line buddy has no room to sparkle, nor for an aurora to be seen and caught.
  mood.isShiny = pet.shiny && room !== 'face'
  mood.isLegendary = pet.rarity === LEGENDARY && room !== 'face'
  // Once for each catch: the props stay the same through many drawings.
  if (props.sky.at !== frame.skyAt) {
    frame.skyAt = props.sky.at
    mood.restSky(props.sky.rest)
  }
  if (signal.n !== frame.signal) {
    frame.signal = signal.n
    if (signal.when !== 'play') mood.nudge(signal.when)
    else if (props.friend) {
      frame.friend = props.friend
      mood.nudge('play')
    }
  }
  if (surface.isWindowFocused && !frame.wasFocused) {
    frame.arrival?.()
    const end = surface.every(FOCUS_CLICK_MS, () => {
      end()
      frame.arrival = undefined
    })
    frame.arrival = end
  }
  frame.wasFocused = surface.isWindowFocused
  arm(frame, surface)

  const { step, eyes } = mood.view()
  const isFace = room === 'face'
  const { auroraAge, starAge, mirage, playmate } = mood
  const left = isFace ? 0 : room
  const at = { x: left, y: HEADROOM }
  const style = petStyle(pet, frontAt(mood.shineAge), at)
  const face = withEyes([mood.kind.face], eyes ?? pet.eye)[0] ?? ''
  const under = HEADROOM + SPRITE.rows
  const nameX = left + centred(pet.name, SPRITE.columns)
  const head = left + (mood.kind.headX ?? (SPRITE.columns - 1) / 2)
  const columns = left + SPRITE.columns + SPARE
  const sky = { x: Math.max(0, columns - AURORA.columns), y: HEADROOM - 1 - AURORA.rows }
  const partAt = (x: number, y: number): Frame['hovered'] => {
    if (isFace) return 'body'
    if (y === under && x >= nameX && x < nameX + widthOf(pet.name)) return 'name'

    // The aurora itself can be patted too.
    if (auroraAge !== undefined && x >= sky.x && y >= sky.y && y < HEADROOM) return 'body'

    return x >= left && x < left + SPRITE.columns && y >= HEADROOM && y <= under ? 'body' : undefined
  }
  surface.onPointer(event => {
    const hovered = event.type === 'leave' ? undefined : partAt(event.x, event.y)
    const isPat = event.type === 'down' && event.button === 'left' && hovered !== undefined
    if (isPat && surface.isWindowFocused && !frame.arrival) {
      const hasCaught = mood.pat()
      surface.post({ do: 'patted', hasCaught })
    } else if (hovered === frame.hovered) return
    frame.hovered = hovered
    surface.setState({ frame })
  })

  const nameStyle: Style = frame.hovered === 'name' ? { ...style, inverse: true } : style
  if (isFace) {
    const cells = new Cells(widthOf(face), 1)
    cells.put(0, 0, face, style)

    return paint(cells, surface.elements)
  }

  const cells = new Cells(columns, HEADROOM + SPRITE.rows + 1)
  const look = props.isBirthday ? { ...pet, hat: PARTY_HAT.id } : pet
  // Where nothing may move, it stands still in the middle of its time.
  if (auroraAge !== undefined) drawAurora(cells, mood.isStill ? AURORA_MS / 2 : auroraAge, AURORA_MS, sky.x, columns - sky.x, AURORA.rows, sky.y)
  if (!mood.isStill) drawMotes(cells, mood.motes, mood.now, head, HEADROOM)
  const centre = { x: left + (SPRITE.columns - 1) / 2, y: HEADROOM + 2 }
  if (mood.nova !== undefined) drawNova(cells, mood.nova, centre)
  drawTrail(cells, mood.trail, at)
  const turned = mood.isStill ? 0 : mood.now
  if (mood.isLegendary) drawHalo(cells, turned, centre, false, mood.isOrbited, style.sheen)
  const body = poseStrips(mood.kind, look, step, eyes)
  const ghost = mirage && { strips: poseStrips(mood.kind, look, mirage.step, mirage.isAwake ? undefined : eyes), rest: poseStrips(mood.kind, look), out: mirage.out, count: mirage.isDouble ? 2 : 1 }
  const { friend } = frame
  const friendKind = friend && playmate && kindOf(friend.id)
  const friendStyle = friend && petStyle(friend)
  drawCompany(cells, body, at, {
    ghost,
    friend: friendKind && { strips: poseStrips(friendKind, friend, playmate.step, playmate.eyes ?? playmate.step?.eyes), rest: poseStrips(friendKind, friend), out: playmate.out, style: friendStyle ?? {} },
  }, mood.now)
  if (friendKind && playmate.out === 1) cells.put(friendX(at, 1) + centred(friend.name, SPRITE.columns), under, friend.name, friendStyle, nameX - 1)
  drawStrips(cells, body, at, style)
  if (auroraAge !== undefined) drawGlow(cells, mood.kind, look, step, eyes, at, eye => ({ color: rainbow(eye * 6 + turned / 150), bold: true }))
  else if (starAge !== undefined) drawGlow(cells, mood.kind, look, step, eyes, at, () => ({ color: GLOW, bold: true }))
  if (mood.isLegendary) drawHalo(cells, turned, centre, true, mood.isOrbited, style.sheen)
  if (starAge !== undefined) drawStar(cells, starAge, { x: Math.max(1, left - 3), y: HEADROOM + SPRITE.rows - 1 })
  cells.put(nameX, under, pet.name, nameStyle)

  return paint(cells, surface.elements)
}

export default Companion
