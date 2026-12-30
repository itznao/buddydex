import type { PetSignal } from '../types'
import { movesFor, type Kind, type Move, type Step } from './catalog'
import { pick, type Rng } from './dice'

const DOZE_AFTER = 120_000
/** How long the band of light takes to pass over a shiny buddy and its name. */
export const SHINE_MS = 2_400
/** How long an aurora stays over a shiny buddy, and how long it takes to fade once it is caught. */
export const AURORA_MS = 7_000
const AURORA_FADE_MS = 700
/** How long a shooting star flies, and how long it is there with its landing. */
export const STAR_FLIGHT_MS = 1_400
export const STAR_MS = 2_600
const ORBIT_MS = 3_800
/** A star that circles slowly needs fewer drawings than what is quick. */
const HALO_TICK = 200
/** How long the ghost of a shiny buddy stays out, and how long it takes to step out or back. */
const GHOST_MS = 3_000
const GHOST_STEP_MS = 500
/** How far the ghost is behind in a move. */
const ECHO_MS = 400
const NOVA_MS = 900
/** How long a friend stays out to play, and from when on it is sleepy. */
export const PLAY_MS = 15_000
const SLEEPY_MS = 1_500
const HEART_MS = 2_500
const SQUEEZE_MS = 260
const HAPPY_STILL_MS = 1_000
const MOTE_TICK = 100
const MOST_MOTES = 18

export const lengthOf = (move: Move) => move.steps.reduce((sum, step) => sum + step.ms, 0)

/** The step showing `elapsed` ms into a move, and when it ends; no `until` on a held last step. */
export function stepAt(move: Move, elapsed: number): { step: Step; until?: number } | undefined {
  let until = 0
  for (const step of move.steps) {
    until += step.ms
    const isHeld = move.stays && step === move.steps.at(-1)
    if (isHeld) return { step }
    if (elapsed < until) return { step, until }
  }

  return undefined
}

export type Mote = { kind: 'heart' | 'flake' | 'petal' | 'spark' | 'confetti'; x: number; drift: number; born: number }
/** Where a moving body was: its offset then, and how far it has moved sideways since. */
export type Wake = { x: number; y: number; dx: number }
/** The ghost of a shiny buddy: how far it has stepped out, from 0 to 1, what it does, and whether there are two. */
type Mirage = { out: number; step?: Step; isDouble: boolean; isAwake: boolean }
/** A friend that is out to play: how far it has stepped out, and what it does. */
type Playmate = { out: number; step?: Step; eyes?: string }
type Playing = { move: Move; since: number; isPat: boolean }

/**
 * What the pet beside the prompt is doing. It has no timer of its own: the
 * caller advances it to `nextDue()`, so nothing runs while nothing is due.
 */
export class Mood {
  now = 0
  motes: Mote[] = []
  /** Set by the caller: what is special about a buddy shows only where there is room for it. */
  isShiny = false
  isLegendary = false
  #shineFrom = 3_000
  #auroraFrom = 25_000
  #hasCaught = false
  #starFrom = -Infinity
  #ghostFrom = 0
  #ghostUntil = 0
  #doubleUntil = 0
  #orbitUntil = 0
  #novaUntil = 0
  #playFrom = 0
  #playUntil = 0
  #playing?: Playing
  #restedAt = new Map<string, number>()
  #tryAt: number
  #activeAt = 0
  #squeezeUntil = 0
  #happyUntil = 0
  #patsInRow = 0
  #lastPat?: Move

  constructor(
    readonly kind: Kind,
    readonly traits: { falls?: 'flake' | 'petal' },
    readonly rng: Rng,
    public isStill = false,
  ) {
    this.#tryAt = this.#nextTry()
  }

  #nextTry = () => this.now + 4_000 + this.rng() * 4_000

  #start(move: Move, isPat = false) {
    this.#playing = { move, since: this.now, isPat }
  }

  #stop() {
    if (this.#playing) this.#restedAt.set(this.#playing.move.id, this.now)
    this.#playing = undefined
    this.#tryAt = this.#nextTry()
  }

  /** Rolls each rested move's odds in a random order; the first hit plays. */
  #attempt(candidates: readonly Move[]) {
    const waiting = candidates.filter(m => this.now >= (this.#restedAt.get(m.id) ?? -Infinity) + m.restMs)
    while (waiting.length > 0) {
      const move = pick(this.rng, waiting)
      if (this.rng() < move.odds) return this.#start(move)
      waiting.splice(waiting.indexOf(move), 1)
    }
    this.#tryAt = this.#nextTry()
  }

  get isDozing() {
    return this.#playing?.move.when === 'afk'
  }

  #wake() {
    this.#activeAt = this.now
    if (!this.isDozing) return
    this.#stop()
    // The ghost that kept watch steps back.
    this.#ghostFrom = this.now - GHOST_STEP_MS
    this.#ghostUntil = this.now + GHOST_STEP_MS
  }

  advance(to: number): void {
    this.now = Math.max(this.now, to)
    this.motes = this.motes.filter(mote => this.now - mote.born < HEART_MS)
    if (this.motes.length === 0 && this.#patsInRow > 0 && !this.isStill) this.#patsInRow = 0
    if (this.isShiny) this.#sparkle()
    if (this.isStill) return

    const { move, since, isPat } = this.#playing ?? {}
    if (move && since !== undefined && !stepAt(move, this.now - since)) {
      this.#stop()
      if (isPat && this.#patsInRow >= 4) this.#showOff()
    }
    if (this.#playing) return
    if (this.now < this.#playUntil) this.#start(pick(this.rng, [...movesFor('pet'), ...movesFor('streak')]))
    else if (this.now >= this.#activeAt + DOZE_AFTER) this.#attempt(movesFor('afk'))
    else if (this.now >= this.#tryAt) {
      this.#attempt([...movesFor('idle'), ...this.kind.tricks.filter(m => m.when === 'idle')])
    }
  }

  /** Sets when the next band and the next aurora come, once these are over. */
  #sparkle() {
    if (this.now >= this.#shineFrom + SHINE_MS) this.#shineFrom = this.now + 4_000 + this.rng() * 3_000
    if (this.now < this.#auroraFrom + AURORA_MS) return
    this.#auroraFrom = this.now + 270_000 + this.rng() * 60_000
    this.#hasCaught = false
  }

  /** Keeps auroras away for `ms`, but for one that is there. */
  restSky(ms: number) {
    if (this.auroraAge === undefined) this.#auroraFrom = Math.max(this.#auroraFrom, this.now + ms)
  }

  /** How long the band of light has been passing, if it is. */
  get shineAge(): number | undefined {
    const age = this.now - this.#shineFrom

    return this.isShiny && !this.isStill && age >= 0 && age < SHINE_MS ? age : undefined
  }

  /** How long an aurora has been there, if one is. */
  get auroraAge(): number | undefined {
    const age = this.now - this.#auroraFrom

    return this.isShiny && age >= 0 && age < AURORA_MS ? age : undefined
  }

  /** How long ago a star began to fall, while it is there; an aurora that comes meanwhile takes its place. */
  get starAge(): number | undefined {
    const age = this.now - this.#starFrom

    return this.isLegendary && !this.isStill && this.auroraAge === undefined && age >= 0 && age < STAR_MS ? age : undefined
  }

  /** Whether more than the one star circles a legendary buddy. */
  get isOrbited() {
    return this.isLegendary && !this.isStill && this.now < this.#orbitUntil
  }

  /** The ghost of a shiny buddy: out under an aurora, after a pat or good work, and while the buddy dozes; close behind it in a move. */
  get mirage(): Mirage | undefined {
    if (!this.isShiny || this.isStill) return undefined
    const { move, since = 0 } = this.#playing ?? {}
    const spans = [
      [this.#ghostFrom, this.#ghostUntil],
      [this.#auroraFrom, this.#auroraFrom + AURORA_MS],
      ...(this.isDozing ? [[since, Infinity]] : []),
    ] as const
    const out = Math.max(...spans.map(([from = 0, until = 0]) => Math.max(0, Math.min(1, (this.now - from) / GHOST_STEP_MS, (until - this.now) / GHOST_STEP_MS))))
    // It does not doze along.
    const isAwake = this.isDozing
    const step = move && !isAwake ? stepAt(move, Math.max(0, this.now - since - ECHO_MS))?.step : undefined
    if (out === 0 && !isAwake && step === this.view().step) return undefined

    return { out, step, isDouble: this.now < this.#doubleUntil, isAwake }
  }

  /** The friend that is out to play. It copies the buddy a little late, and gets sleepy before it goes back to bed. */
  get playmate(): Playmate | undefined {
    const left = this.#playUntil - this.now
    if (left <= 0) return undefined
    const eyes = left <= SLEEPY_MS ? '-' : undefined
    if (this.isStill) return { out: 1, eyes }
    const { move, since = 0 } = this.#playing ?? {}
    const step = move && stepAt(move, Math.max(0, this.now - since - ECHO_MS))?.step
    // A step with rows of its own shows the buddy's kind, so only its way is copied.
    const copied = step?.rows ? { ms: step.ms, x: step.x, y: step.y } : step

    return { out: Math.min(1, (this.now - this.#playFrom) / GHOST_STEP_MS, left / GHOST_STEP_MS), step: copied, eyes }
  }

  #play() {
    this.#wake()
    this.#playFrom = this.now
    this.#playUntil = this.now + PLAY_MS
  }

  #showGhost(isDouble = false) {
    // One that is out already stays where it is.
    const isOut = this.now <= this.#ghostUntil - GHOST_STEP_MS
    if (!isOut) this.#ghostFrom = this.now
    this.#ghostUntil = this.now + GHOST_MS
    if (isDouble) this.#doubleUntil = this.#ghostUntil
  }

  /** From 0 to 1 while a nova grows. */
  get nova(): number | undefined {
    const left = this.#novaUntil - this.now

    return this.isLegendary && !this.isStill && left > 0 ? 1 - left / NOVA_MS : undefined
  }

  /** Where the body was a moment ago, the latest first. */
  get trail(): Wake[] {
    if (!this.isLegendary || this.isStill || !this.#playing) return []
    const { move, since } = this.#playing
    const elapsed = this.now - since
    const here = stepAt(move, elapsed)?.step

    return [160, 320, 480].flatMap(ago => {
      const then = elapsed >= ago ? stepAt(move, elapsed - ago)?.step : undefined
      if (!here || !then) return []
      const [x, y] = [then.x ?? 0, then.y ?? 0]
      const dx = (here.x ?? 0) - x

      return dx === 0 && (here.y ?? 0) === y ? [] : [{ x, y, dx }]
    })
  }

  #showOff() {
    this.#patsInRow = 0
    this.#start(pick(this.rng, [...movesFor('streak'), ...this.kind.tricks]), true)
  }

  nudge(when: PetSignal['when']): void {
    if (when === 'typing') this.#wake()
    if (when === 'levelUp') return this.#glow('spark')
    if (when === 'birthday') return this.#glow('confetti')
    if (when === 'success') return this.#burst()
    if (when === 'star') return this.#dropStar()
    if (when === 'play') return this.#play()
    if (this.isStill || this.#playing) return
    const tryAt = this.#tryAt
    this.#attempt(movesFor(when))
    // A signal that starts nothing must not put off the next idle try.
    if (!this.#playing) this.#tryAt = tryAt
  }

  /** A new level or a birthday: bright bits all around, or a happy face where nothing may move. */
  #glow(kind: 'spark' | 'confetti') {
    this.#wake()
    if (this.isStill) this.#happyUntil = this.now + HAPPY_STILL_MS
    else this.#addMotes(kind, 16)
  }

  /** Work that went well: a ring of sparks around a legendary buddy, two ghosts for a shiny one, and nothing for others. */
  #burst() {
    if (!this.isShiny && !this.isLegendary) return
    this.#wake()
    if (this.isStill) this.#happyUntil = this.now + HAPPY_STILL_MS
    else {
      this.#novaUntil = this.now + NOVA_MS
      this.#showGhost(true)
    }
  }

  #dropStar() {
    this.#wake()
    if (this.isStill) this.#happyUntil = this.now + HAPPY_STILL_MS
    // It waits for an aurora to go out: each has the sky to itself.
    else this.#starFrom = this.auroraAge === undefined ? this.now : this.#auroraFrom + AURORA_MS
  }

  #addMotes(kind: Mote['kind'], count: number) {
    for (let i = 0; i < count; i++) {
      this.motes.push({ kind, x: this.rng() * 8 - 4, drift: this.rng() * 6, born: this.now + i * 120 })
    }
    this.motes = this.motes.slice(-MOST_MOTES)
  }

  /** Answers whether the pat caught an aurora. */
  pat(): boolean {
    const hasCaught = this.auroraAge !== undefined && !this.#hasCaught
    this.#wake()
    if (hasCaught) {
      // The light goes out, the ghost steps home, and the band passes over both.
      this.#hasCaught = true
      this.#auroraFrom = Math.min(this.#auroraFrom, this.now + (this.isStill ? 0 : AURORA_FADE_MS) - AURORA_MS)
      this.#shineFrom = this.now
      this.#ghostUntil = 0
      if (this.isStill) this.#sparkle()
    } else if (!this.isStill && !this.#hasCaught) this.#showGhost()
    this.#squeezeUntil = this.now + SQUEEZE_MS
    if (this.isStill) {
      this.#happyUntil = this.now + HAPPY_STILL_MS
      return hasCaught
    }
    this.#patsInRow++
    this.#orbitUntil = this.now + ORBIT_MS
    this.#addMotes('heart', 3)
    if (this.traits.falls) this.#addMotes(this.traits.falls, 2)
    if (hasCaught) this.#addMotes('spark', 10)

    if (this.#playing?.isPat) return hasCaught
    if (this.#patsInRow >= 4) {
      this.#showOff()
      return hasCaught
    }
    const move = pick(this.rng, movesFor('pet').filter(m => m !== this.#lastPat))
    this.#lastPat = move
    this.#start(move, true)

    return hasCaught
  }

  view(): { step?: Step; eyes?: string } {
    const { move, since = 0 } = this.#playing ?? {}
    const step = move && !this.isStill ? stepAt(move, this.now - since)?.step : undefined
    if (this.now < this.#squeezeUntil && !this.isStill) return { step, eyes: '><' }
    const isHappy = this.isStill ? this.now < this.#happyUntil : this.motes.length > 0

    return { step, eyes: step?.eyes ?? (isHappy ? '^' : (this.auroraAge ?? this.starAge) !== undefined && !this.isStill ? '°' : undefined) }
  }

  /** When the drawing next changes or a move is next tried; undefined while nothing will. */
  nextDue(): number | undefined {
    const due: number[] = []
    if (this.isShiny) {
      const auroraEnd = this.#auroraFrom + AURORA_MS
      due.push(this.#auroraFrom > this.now ? this.#auroraFrom : this.isStill ? auroraEnd : this.now + MOTE_TICK)
      if (!this.isStill) due.push(this.#shineFrom > this.now ? this.#shineFrom : this.now + MOTE_TICK)
    }
    if (this.isStill) {
      if (this.#happyUntil > this.now) due.push(this.#happyUntil)
      for (const change of [this.#playUntil - SLEEPY_MS, this.#playUntil]) if (change > this.now) due.push(change)

      return due.length > 0 ? Math.max(this.now + 1, Math.min(...due)) : undefined
    }
    if (this.#playing) {
      const { move, since } = this.#playing
      const until = stepAt(move, this.now - since)?.until
      if (until !== undefined) due.push(since + until)
    } else due.push(this.#tryAt, this.#activeAt + DOZE_AFTER)
    const isSparkling = this.isOrbited || this.nova !== undefined || this.starAge !== undefined || this.trail.length > 0
    const { mirage } = this
    // One about to step out cannot be seen yet. That of a dozing buddy stands still once it is out.
    const isHaunted = (this.isShiny && this.now < this.#ghostUntil) || (mirage !== undefined && !(mirage.isAwake && mirage.out === 1))
    if (this.motes.length > 0 || isSparkling || isHaunted || this.now < this.#playUntil) due.push(this.now + MOTE_TICK)
    else if (this.isLegendary) due.push(this.now + HALO_TICK)
    if (this.#starFrom > this.now) due.push(this.#starFrom)
    if (this.#playUntil > this.now) due.push(this.#playUntil)
    if (this.now < this.#squeezeUntil) due.push(this.#squeezeUntil)

    return due.length > 0 ? Math.max(this.now + 1, Math.min(...due)) : undefined
  }
}
