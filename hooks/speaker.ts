import type { PetNote, PetRecord, PetTurn } from '../types'
import { pick, type Rng } from './dice'
import { write } from './diary'
import { pictureRequest, readPicture, tierOf, type Picture } from './cards'
import { renewBackups } from './backup'
import { addGift, addPicture, canGive, isGiving, PLAIN_GIFTS, rollFind, spendStar, spendMood } from './gifts'
import { kindOf, rarityOf } from './catalog'
import { intentOf } from './intent'
import {
  addNote,
  askedNote,
  ASKED_SCORE,
  entriesOf,
  keepForever,
  matching,
  putBack,
  takeOut,
  whyNotForever,
  type Entry,
  type Removed,
} from './memory'
import { buddyOf, change, impress, mindOf, nudge, recall, savedNow, say, shelfOf, type Dollar } from './mind'
import { gild, localDay, localTime } from './nest'
import {
  choose,
  claimLine,
  forgottenLine,
  firstWordsRequest,
  KEPT_EXCHANGES,
  readWhisperReply,
  readyLine,
  sparkOf,
  ownRequest,
  whisperRequest,
  type Exchange,
  type ModelMoment,
  type WhisperReply,
} from './talk'
import { cleanLine, type ReadyMoment } from './voice'

type TalkSetting = 'all' | 'quiet' | 'off'

const UNSAVED = 'That did not reach my memory. Tell me again?'
const UNCLEAR = 'I could not tell which one you mean, so I kept it all.'

/**
 * The buddy's side of the talk in this run of the session. One request runs
 * at a time; no turn, tool or prompt waits for one.
 */
export type Speaker = {
  readonly setting: TalkSetting
  /** It speaks only when spoken to or when something big happens, and does nothing by itself. */
  readonly isCalm: boolean
  readonly rng: Rng
  /** Whether a bubble could be seen beside the prompt when it was last drawn. */
  hasRoom: boolean
  /** Whether a friend that comes out to play could be seen there too. */
  canPlay: boolean
  /** The request on its way; a mere remark gives way to anything the person waits for. */
  asking?: { control: AbortController; isRemark: boolean }
  /** Counts prompts: a new one makes lines about what came before it late. */
  prompts: number
  /** Set by a golden find, which tells itself that the egg is ready. */
  hasToldEgg: boolean
  talks: Map<string, Exchange[]>
  /** Set while gifts are being drawn, so that none is drawn twice. */
  isDrawing: boolean
  /** The buddy that could not tell what to keep forever: the next whisper to it may say. */
  unsure?: string
  /** What the last whisper made each buddy forget, for an undo. */
  lately: Map<string, Removed>
}

export const newSpeaker = (setting: TalkSetting, rng: Rng, isCalm = false): Speaker => ({
  setting,
  isCalm,
  rng,
  hasRoom: false,
  canPlay: false,
  prompts: 0,
  hasToldEgg: false,
  isDrawing: false,
  talks: new Map(),
  lately: new Map(),
})

/** What a calm buddy still has a word for. */
const BIG_MOMENTS: readonly ReadyMoment[] = ['named', 'hatched', 'birthday', 'star', 'merged', 'prestige']

export async function sayReady($: Dollar, speaker: Speaker, pet: PetRecord, moment: ReadyMoment): Promise<void> {
  if (speaker.setting !== 'off' && (!speaker.isCalm || BIG_MOMENTS.includes(moment))) await say($, pet.id, readyLine(speaker.rng, pet, moment))
}

/** Lets the buddy do what it likes with the most telling of the moments. `newborn` is a pet that speaks from its hatching card. */
export async function react(
  $: Dollar,
  speaker: Speaker,
  happened: readonly ModelMoment[],
  { newborn, overheard, isAfk = false }: { newborn?: PetRecord; overheard?: string; isAfk?: boolean } = {},
): Promise<void> {
  if (speaker.setting === 'off' || (!speaker.hasRoom && !newborn)) return
  const moment = choose(happened)
  if (!moment) return
  const spare = moment.id === 'named' || moment.id === 'hatched' ? moment.id : undefined
  if ((speaker.setting === 'quiet' || speaker.isCalm) && !spare) return
  if (speaker.asking && !(moment.isUrgent && speaker.asking.isRemark)) return

  speaker.asking?.control.abort()
  const mine = { control: new AbortController(), isRemark: !moment.isUrgent }
  const { signal } = mine.control
  const prompts = speaker.prompts
  speaker.asking = mine
  try {
    const pet = newborn ?? (await buddyOf($))
    if (!pet) return
    if (speaker.setting === 'quiet') {
      if (spare) await sayReady($, speaker, pet, spare)

      return
    }
    const now = await $.clock.now()
    if (!(await claimLine(shelfOf($), now, moment.isUrgent))) return
    const mind = await mindOf($, pet)
    if (newborn) {
      const words = await $.model.complete(firstWordsRequest(mind, moment), { signal })
      const line = words.isAnswered ? cleanLine(words.text) : undefined
      if (line && prompts === speaker.prompts && !signal.aborted) await say($, pet.id, line)

      return
    }
    const earlier = speaker.talks.get(pet.id) ?? []
    const { friends, others, canGive } = isAfk ? { friends: [], others: [], canGive: false } : await optionsOf($, pet)
    const spark = sparkOf(speaker.rng, { friends, canGive }, localTime(now))
    const request = ownRequest(mind, moment, { earlier, overheard, spark, friends, canGive })
    const answer = await $.model.complete(request, { signal })
    const reply = answer.isAnswered ? readWhisperReply(answer.text) : undefined
    const isStale = prompts !== speaker.prompts || (await buddyOf($))?.id !== pet.id
    if (!reply || isStale || signal.aborted) return
    const { line, isTold } = await act($, speaker, pet, reply, { said: '', others, earlier }, signal)
    if (!line || signal.aborted || isTold) return
    // Kept, so that an answer to it is understood.
    speaker.talks.set(pet.id, [...earlier, { said: '', reply: line }].slice(-KEPT_EXCHANGES))
    await say($, pet.id, line)
  } catch {
    // A buddy with nothing to say says nothing.
  } finally {
    if (speaker.asking === mine) speaker.asking = undefined
  }
}

/** What a buddy can do now besides talking. */
async function optionsOf($: Dollar, pet: PetRecord) {
  const save = await savedNow($)
  const others = (save?.pets ?? []).filter(one => one.id !== pet.id)
  const friends = others.slice(-MOST_FRIENDS).map(one => ({ name: one.name, kind: kindOf(one.id)?.kind ?? 'buddy', gender: one.gender }))

  return { others, friends, canGive: save !== null && save.active === pet.id && canGive(save) }
}

type Doing = { said: string; others: readonly PetRecord[]; earlier: readonly Exchange[] }

/** Does what the buddy decided on, and answers its line; a visit has told its own already. */
async function act($: Dollar, speaker: Speaker, pet: PetRecord, { line, visit, gift }: WhisperReply, { said, others, earlier }: Doing, signal: AbortSignal): Promise<{ line?: string; isTold: boolean }> {
  const friend = visit && friendCalled(others, visit.name)
  if (friend) return { line: await goTo($, speaker, pet, friend, { said, words: visit.words, opening: line, earlier }, signal), isTold: true }
  const given = gift && (await give($, speaker, pet, gift))

  return { line: [line, given].filter(Boolean).join(' ') || undefined, isTold: false }
}

/**
 * Does what code alone can: keep something for ever, forget all, undo.
 * Answers what to say, or undefined when the whisper is for a chat.
 */
export async function answerByCode($: Dollar, speaker: Speaker, pet: PetRecord, said: string): Promise<string | undefined> {
  const intent = intentOf(said, pet.name)
  const removed = speaker.lately.get(pet.id)
  speaker.lately.delete(pet.id)
  if (intent.does === 'undo' && removed) return restore($, speaker, pet, removed)
  // "Keep that forever": what "that" is, only a model can tell.
  if (intent.does === 'keepForever' && (intent.words || speaker.setting !== 'all')) return keepWords($, speaker, pet, intent.words)
  if (intent.does === 'forgetAll') return forgetAll($, speaker, pet, intent.isForeverToo)

  return undefined
}

/**
 * Answers a whisper in the bubble, with one model call at most. Resolves to
 * the line, or to nothing when a newer whisper or a switch took its turn.
 */
export async function answer($: Dollar, speaker: Speaker, pet: PetRecord, said: string): Promise<string | undefined> {
  // The person comes first: a remark or older whisper still on its way gives up its turn.
  speaker.asking?.control.abort()
  const mine = { control: new AbortController(), isRemark: false }
  speaker.asking = mine
  const { signal } = mine.control
  try {
    const byCode = await answerByCode($, speaker, pet, said)
    if (byCode) {
      await say($, pet.id, byCode)

      return byCode
    }

    const intent = intentOf(said, pet.name)
    const chat = intent.does === 'chat' ? intent : { asked: undefined, mayForget: false, isForGood: intent.does === 'keepForever' }
    const mayTell = speaker.unsure === pet.id && chat.asked === undefined && !chat.mayForget
    speaker.unsure = undefined
    const listed = entriesOf(await recall($, pet.id))
    const { friends, others, canGive } = await optionsOf($, pet)
    const whisper = { said, listed, friends, canGive, isAsked: chat.asked !== undefined, isForGood: chat.isForGood === true || mayTell }
    const earlier = speaker.talks.get(pet.id) ?? []
    const reply = speaker.setting === 'quiet' ? undefined : await askModel($, speaker, pet, whisper, signal)
    const isLeft = signal.aborted || (await buddyOf($))?.id !== pet.id
    if (chat.isForGood && reply && !reply.forever) speaker.unsure = pet.id
    const kept = chat.isForGood || (mayTell && reply?.forever) ? await keepForGood($, speaker, pet, reply) : chat.asked === undefined ? undefined : await keepAsked($, pet, chat.asked, reply)
    if (isLeft) return undefined
    const isForgetting = !whisper.isAsked && listed.length > 0 && (chat.mayForget || (reply?.forgets?.length ?? 0) > 0)
    // A forever memory goes only when the person's own words ask for it, not on the model's word alone.
    const forgot = isForgetting ? await forgetNamed($, speaker, pet, said, listed.map(one => ({ ...one, isFixed: one.isForever && !chat.mayForget })), reply) : undefined
    if (!whisper.isAsked && !isForgetting && reply?.note) await note($, pet, reply.note)
    const done = reply && !kept && !forgot ? await act($, speaker, pet, reply, { said, others, earlier }, signal) : undefined
    if (done?.isTold) return done.line
    const line = kept ?? forgot ?? done?.line ?? readyLine(speaker.rng, pet, 'named')
    await say($, pet.id, line)

    return line
  } finally {
    if (speaker.asking === mine) speaker.asking = undefined
  }
}

/** The buddy that a model means, which may use a nickname: Sandy for Sandcastle. */
export function friendCalled<P extends { name: string }>(others: readonly P[], name: string): P | undefined {
  const start = (text: string) => text.toLowerCase().slice(0, 3)
  const alike = others.filter(one => start(one.name) === start(name))

  return others.find(one => one.name.toLowerCase() === name.toLowerCase()) ?? (alike.length === 1 ? alike[0] : undefined)
}

/** How many of the other buddies a request names, the newest ones. */
const MOST_FRIENDS = 40

type Visit = { said: string; words: string; opening?: string; earlier: readonly Exchange[] }

/** Has the buddy say something to another one, and then its own say about the answer. */
async function goTo($: Dollar, speaker: Speaker, pet: PetRecord, friend: PetRecord, { said, words, opening, earlier }: Visit, signal: AbortSignal): Promise<string | undefined> {
  const toFriend = { said: `${pet.name}, another small creature that lives here, comes over and says to you, ${friend.name}: ${words}`, listed: [], isAsked: false, canPlay: speaker.canPlay }
  const reply = await askModel($, speaker, friend, toFriend, signal, pet)
  const answered = reply?.line
  const own = answered ? await askModel($, speaker, pet, { said, listed: [], isAsked: false, brought: { name: friend.name, words: answered } }, signal) : undefined
  if (signal.aborted || (await buddyOf($))?.id !== pet.id) return undefined
  if (reply?.note) await note($, friend, reply.note)
  const turns: PetTurn[] = [
    ...(opening ? [{ text: opening }] : []),
    ...(answered ? [{ text: answered, by: friend.name }] : [{ text: `${friend.name} is fast asleep.` }]),
    ...(own?.line ? [{ text: own.line }] : []),
  ]
  const line = turns.map(({ text, by }) => (by ? `${by}: ${text}` : text)).join(' ')
  // It was there too, so it can be asked about it.
  speaker.talks.set(pet.id, [...earlier, { said, reply: line }].slice(-KEPT_EXCHANGES))
  await say($, pet.id, line, turns)
  if (answered && reply?.plays && speaker.canPlay) await nudge($, 'play', friend.id)

  return line
}

/** The word that lets a forever memory go is the person's, never only the model's reading of it. */
const FIXED = 'That one is a forever memory. Say "forget" and what it is about, and I will let it go.'

/** Has the active buddy give something, and answers the line for it; undefined when it has nothing to give. */
async function give($: Dollar, speaker: Speaker, pet: PetRecord, text: string): Promise<string | undefined> {
  const day = localDay(await $.clock.now())
  let found: ReturnType<typeof rollFind>
  const given = await change($, save => {
    found = save.active === pet.id ? rollFind(save, speaker.rng) : undefined
    if (!found) return save
    const spent = spendMood(save)

    return found.isGolden ? gild(spent) : addGift(spendStar(spent), { text, level: found.level, from: pet.name, on: day })
  })
  if (given.status !== 'ok' || !found) return undefined
  const { isGolden, level } = found
  await impress($, pet.id, held => write(held, [isGolden ? 'golden' : 'gift'], day))
  if (!isGolden) {
    void drawGifts($, speaker).catch(() => {})
    const tier = rarityOf(tierOf(level)).name

    return `I brought you ${text}! It is ${/^[aeiou]/.test(tier) ? 'an' : 'a'} ${tier} gift. Find it in /dex, under Gifts.`
  }
  speaker.hasToldEgg = true

  return 'I found something golden! Our egg is ready now. Open /dex!'
}

const MOST_DRAWN = 6

async function pictureOf($: Dollar, text: string): Promise<Picture | undefined> {
  const answer = await $.model.complete(pictureRequest(text)).catch(() => undefined)

  return answer?.isAnswered ? readPicture(answer.text) : undefined
}

/** Has the model draw the newest gifts that have no picture yet. One that fails keeps its wrapping until the next time. `again` is a gift to draw anew. Answers whether all went well. */
export async function drawGifts($: Dollar, speaker: Speaker, again?: number): Promise<boolean> {
  if (speaker.setting !== 'all' || speaker.isDrawing) return false
  speaker.isDrawing = true
  let isDone = true
  try {
    const tried = new Set<string>()
    const nextOnes = async () => ((await savedNow($))?.gifts ?? []).filter(({ n, text, art }) => (!art || n === again) && !tried.has(`${n} ${text}`)).slice(-(MOST_DRAWN - tried.size))
    // Looks again after each round: another gift can come while these are drawn.
    while (tried.size < MOST_DRAWN) {
      const bare = await nextOnes()
      if (bare.length === 0) break
      await Promise.all(
        bare.map(async gift => {
          tried.add(`${gift.n} ${gift.text}`)
          // A second try, for a drawing that came out too wide or was cut off.
          const picture = (await pictureOf($, gift.text)) ?? (await pictureOf($, gift.text))
          if (picture) await change($, save => addPicture(save, gift, picture))
          else isDone = false
        }),
      )
    }

    return isDone
  } finally {
    speaker.isDrawing = false
  }
}

/** Without a model to decide, or for a calm buddy, chance has a buddy give something ready-made after a turn. */
export async function giveByChance($: Dollar, speaker: Speaker, pet: PetRecord): Promise<void> {
  const save = await savedNow($)
  if ((speaker.setting === 'all' && !speaker.isCalm) || !save || !isGiving(save, speaker.rng)) return
  const line = await give($, speaker, pet, pick(speaker.rng, PLAIN_GIFTS))
  if (line && speaker.setting !== 'off') await say($, pet.id, line)
}

/** Drops this session's talk with a buddy, so what it forgot is not brought back from it. */
export function forgetTalk(speaker: Speaker, petId: string): void {
  speaker.talks.delete(petId)
  speaker.lately.delete(petId)
}

/** Resolves once a request is given up, so that nothing waits for a call that never ends. */
const givenUp = (signal: AbortSignal) =>
  new Promise<undefined>(resolve => signal.addEventListener('abort', () => resolve(undefined), { once: true }))

/** The model's answer, or undefined when there is none to be had. */
async function askModel(
  $: Dollar,
  speaker: Speaker,
  pet: PetRecord,
  whisper: Omit<Parameters<typeof whisperRequest>[1], 'earlier'>,
  signal: AbortSignal,
  /** Who is beside the prompt and shows the wait. */
  here = pet,
): Promise<WhisperReply | undefined> {
  try {
    await say($, here.id)
    const earlier = speaker.talks.get(pet.id) ?? []
    const request = whisperRequest(await mindOf($, pet), { ...whisper, earlier })
    if (signal.aborted) return undefined
    const answer = await Promise.race([$.model.complete(request, { signal }), givenUp(signal)])
    const reply = answer?.isAnswered && !signal.aborted ? readWhisperReply(answer.text) : undefined
    if (reply?.line) speaker.talks.set(pet.id, [...earlier, { said: whisper.said, reply: reply.line }].slice(-KEPT_EXCHANGES))

    return reply
  } catch {
    return undefined
  }
}

function note($: Dollar, pet: PetRecord, one: PetNote, isAsked = false): Promise<boolean> {
  return impress($, pet.id, memory => addNote(memory, one, isAsked))
}

/** Keeps a note the person asked for, in the model's words or else in their own, and answers what to say. */
async function keepAsked($: Dollar, pet: PetRecord, words: string, reply?: WhisperReply): Promise<string | undefined> {
  const own = askedNote(words)
  const one = reply?.note ? { ...reply.note, score: Math.max(ASKED_SCORE, reply.note.score) } : own
  // "Remember this" with nothing to keep is only talk.
  if (!words && !one) return reply?.line
  // What looks private in their words is not kept in the model's either.
  if (!one || (words && !own)) return 'That looks private, so I did not note it down.'
  if (!(await note($, pet, one, true))) return UNSAVED

  return reply?.line ?? `Noted: ${one.text}`
}

/** Keeps for good what the buddy made of the person's words, and always tells whether it did. */
async function keepForGood($: Dollar, speaker: Speaker, pet: PetRecord, reply?: WhisperReply): Promise<string> {
  const words = reply?.forever ?? ''
  if (!words) return reply?.line ? `${reply.line} (Nothing new is kept forever.)` : keepWords($, speaker, pet, '')
  const said = await keepWords($, speaker, pet, words)
  const isKept = (await recall($, pet.id)).forever.includes(words.replace(/\s+/g, ' '))

  return isKept ? `${reply?.line ?? said} (Kept forever: ${words})` : said
}

async function keepWords($: Dollar, speaker: Speaker, pet: PetRecord, words: string): Promise<string> {
  const text = words.replace(/\s+/g, ' ')
  let refusal: string | undefined
  const isSaved = await impress($, pet.id, memory => {
    refusal = whyNotForever(memory, text)

    return keepForever(memory, text)
  })

  return isSaved ? (refusal ?? readyLine(speaker.rng, pet, 'forever')) : UNSAVED
}

/**
 * Forgets what a whisper names; undefined when the model's line should be
 * shown. Numbers count only as listed, and only here, where the person's own
 * words asked to forget. A note goes before a forever memory that fits too.
 */
async function forgetNamed(
  $: Dollar,
  speaker: Speaker,
  pet: PetRecord,
  said: string,
  listed: readonly (Entry & { isFixed: boolean })[],
  reply?: WhisperReply,
): Promise<string | undefined> {
  const named = reply
    ? listed.filter((one, i) => !one.isFixed && reply.forgets?.includes(i + 1))
    : matching(await recall($, pet.id), said)
  const notes = named.filter(entry => !entry.isForever)
  const forever = named.filter(entry => entry.isForever)
  const isClear = notes.length > 0 ? reply !== undefined || notes.length === 1 : forever.length === 1
  if (isClear) {
    const isOneKept = notes.length > 0 && forever.length > 0

    return removeEntries($, speaker, pet, notes.length > 0 ? notes : forever, gone => forgottenLine(gone, isOneKept))
  }

  if (reply && named.length === 0 && listed.some((one, i) => one.isFixed && reply.forgets?.includes(i + 1))) return FIXED

  // Forever memories go one by one, or all of them when asked for in full.
  return reply?.line && forever.length < 2 ? undefined : UNCLEAR
}

async function forgetAll($: Dollar, speaker: Speaker, pet: PetRecord, isForeverToo: boolean): Promise<string> {
  const memory = await recall($, pet.id)
  const stays = !isForeverToo && memory.forever.length > 0 ? ' The forever ones stay.' : ''
  const entries = entriesOf(memory).filter(entry => isForeverToo || !entry.isForever)
  const line = isForeverToo ? 'Forgotten: everything, the forever ones too.' : `Forgotten: all my notes.${stays}`

  return removeEntries($, speaker, pet, entries, () => line, `I have no notes to forget.${stays}`)
}

/** Takes entries out, keeps them for an undo, and answers what to say. */
async function removeEntries(
  $: Dollar,
  speaker: Speaker,
  pet: PetRecord,
  entries: readonly Entry[],
  lineFor: (gone: string[]) => string,
  ifNone = 'That one was already gone.',
): Promise<string> {
  let removed: Removed = { notes: [], forever: [] }
  const isSaved = await impress($, pet.id, memory => {
    const out = takeOut(memory, entries)
    removed = out.removed

    return out.memory
  })
  if (!isSaved) return UNSAVED
  forgetTalk(speaker, pet.id)
  const gone = [...removed.forever, ...removed.notes.map(one => one.text)]
  if (gone.length === 0) return ifNone
  speaker.lately.set(pet.id, removed)
  await renewBackups($).catch(() => {})

  return lineFor(gone)
}

async function restore($: Dollar, speaker: Speaker, pet: PetRecord, removed: Removed): Promise<string> {
  const isSaved = await impress($, pet.id, memory => putBack(memory, removed))
  if (!isSaved) speaker.lately.set(pet.id, removed)

  return isSaved ? 'Back again: I remember it as before.' : UNSAVED
}
