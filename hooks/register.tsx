import type { EngineInterface, Register } from 'claude-code'
import type { PetRecord, PetSave } from '../types'
import { backUp, homeOf, restore } from './backup'
import { dropStar } from './gifts'
import { kindOf, LEGENDARY, SPRITE } from './catalog'
import { widthOf } from './cells'
import { ROAM, SPARE } from './companion'
import { birthdayOf, write } from './diary'
import { pick } from './dice'
import { type Deed } from './friendship'
import { blankMemory, spendDay, placeAndTime } from './memory'
import {
  announce,
  befriend,
  buddyOf,
  celebrate,
  change,
  dropMemory,
  impress,
  lookAt,
  noteTests,
  nudge,
  pastShown,
  recall,
  savedNow,
  say,
  shelfOf,
  shown,
  today,
  type Dollar,
} from './mind'
import { adopt, boost, catchAurora, choose, hatch, isReady, localTime, merge, petOf, prestige, skyRest, trade, twinOf, useGift } from './nest'
import { OFFICIAL_FILE, officialPets } from './official'
import { FRIEND_STEP, petStyle } from './pose'
import { asRecord } from './read'
import { answer, answerByCode, drawGifts, forgetTalk, giveByChance, newSpeaker, react, sayReady, type Speaker } from './speaker'
import { AWAY_MS, checkIn, LONG_TURN_MS, namesBuddy, PATTED_CHANCE, type ModelMoment } from './talk'
import { deedsOf } from './work'
import { inked, inkedAnsi, partAt, partsMs, THINKING, toneOf, wrapWords, type Tone } from './bubble'

const PANE = 'dex'
/** Empty columns between the text box and the buddy; its moves may still cross them. */
const GAP = 3
const LONG_TOOL_MS = 30_000
/** How often the buddy may look for something to do by itself; lines keep their own distance. */
const OWN_TIME_CHECK_MS = 60_000
/** How often it then has a friend out to play instead, which takes no request. */
const PLAY_CHANCE = 0.2
/** Without a sign of the person for this long, it leaves its own ideas for later. */
const AFK_MS = 5 * 60_000
/** Leaves the buddy's answer to a whisper up before a level-up gets its line. */
const LINE_AFTER_WHISPER_MS = 15_000
const SHELLS = ['Bash', 'PowerShell']
const UNSAVED = 'Could not save. Nothing changed; try again.'
const TOO_LATE = 'That is no longer possible.'
const GIFT_REFUSED = 'That gift could not be used now.'
const ignore = () => {}

/** Columns between the status line and the words. */
const STATUS_GAP = 2
const PIECE_CHECK_MS = 250
/** Terminals narrower than this get the one-line buddy. */
const WIDE = 100
/** Rows under the one-line buddy besides the text and the status line: two rules and the footer. */
const FRAME_ROWS = 3
/** Columns of the input that hold no text: its arrow and the caret. */
const INPUT_MARGIN = 3
/** The bubble around the words in the status line. */
const bigBubble = (text: string) => `𐔌ᣞˬ${text}˜𐦯˃`
/** The bubble around the words of the one-line buddy. */
const smallBubble = (text: string) => `˂𐔌ᣞˬ${text}˜𐦯`
const [bubbleStart, bubbleEnd] = smallBubble('\n').split('\n')
/** Columns of the one-line buddy while it talks, with the empty bubble. */
const smallColumns = (pet: PetRecord) =>
  widthOf(kindOf(pet.id)?.face ?? '') + 1 + widthOf(smallBubble(''))
/** Windows of this height have a row to spare over the input, as wide as the window; in lower ones the buddy floats. */
const hasBandRow = (rows = 24) => rows >= 20
/** The `[-]` that the engine draws at the end of the first row. */
const FOLD_COLUMNS = 5
const SHOWN_GIFTS = 60
const MOST_WORDS = 60
let heard = 0
let heardAt = 0
let isOver = false
/** Set where only the one-line buddy fits: it then stands above the input. */
let isSmall = false
let statusRows = 0
let inputRows = 1
let screen = { columns: WIDE, rows: 24 }
/** How many rows the text in the input takes; the engine scrolls a longer one. */
async function countInputRows($: EngineInterface) {
  const { text } = await $.prompt.read()
  const room = Math.max(8, screen.columns - INPUT_MARGIN)
  const rows = text.split('\n').reduce((sum, line) => sum + wrapWords(line, room).length, 0)

  return Math.min(rows, Math.max(3, Math.floor(screen.rows / 2) - 5))
}
/** Redraws the one-line buddy when the input has grown or shrunk. */
async function follow($: EngineInterface) {
  if (isSmall && (await countInputRows($)) !== inputRows) $.ui.invalidate('ui.render')
}
type Drawing = Extract<ReturnType<EngineInterface['ui']['resolve']>, { Client: unknown }>
/** The one-line buddy, and its words or else its name. */
const smallBuddy = ({ Box, Client, Text }: Drawing, props: { pet: PetRecord; [more: string]: unknown }, words?: Words) => [
  <Box flexShrink={0}>
    <Client key="buddy" module="./companion.tsx" props={{ ...props, room: 'face' }} />
  </Box>,
  words === undefined ? (
    <Text color={petStyle(props.pet).color}>{props.pet.name}</Text>
  ) : (
    <Text color="inactive" italic>
      {bubbleStart}
      {inked(words.text, words.tone).map(({ text, color }) => <Text color={color}>{text}</Text>)}
      {bubbleEnd}
    </Text>
  ),
]
/** What the bubble shows. */
type Words = { text: string; tone?: Tone }
/** What the buddy is saying now, if anything. */
async function wordsNow($: EngineInterface, room: number): Promise<Words | undefined> {
  const { speech } = await shown($)
  if (!speech || (await buddyOf($))?.id !== speech.petId) return undefined
  // A line longer than its room is shown in parts, one after the other.
  // No part mixes two voices.
  const pieces = (speech.turns ?? [{ text: speech.text ?? '' }]).flatMap(({ text, by }) =>
    wrapWords(by ? `${by}: ${text}` : text, Math.max(8, room)).map(part => ({ text: part, tone: by ? ('guest' as const) : toneOf(text) })),
  )
  const parts = pieces.map(piece => piece.text)
  if (speech.n !== heard && speech.text !== undefined) {
    heard = speech.n
    heardAt = await $.clock.now()
    isOver = false
    const redraw = $.clock.every(PIECE_CHECK_MS, () => $.ui.invalidate('ui.render'))
    $.clock.after(partsMs(parts), () => {
      redraw.cancel()
      if (heard !== speech.n) return
      isOver = true
      $.ui.invalidate('ui.render')
    })
  }
  if (speech.n === heard && isOver) return undefined
  if (speech.text === undefined) return { text: THINKING }
  const text = partAt(parts, (await $.clock.now()) - heardAt)

  return pieces.find(piece => piece.text === text)
}

const EGG_NEWS = {
  warming: ['We found an egg! It warms up while we work.', 'Look, an egg! Let us keep it warm together.'],
  odd: ['We found an egg, and it looks odd. I like it.', 'What an odd egg! Someone unusual may be in there.'],
  glowing: ['Look! We found an egg, and it glows!', 'A glowing egg! Someone special must be in there.'],
  galaxy: ['There are stars inside this egg! A whole galaxy!', 'A galaxy egg! I have never seen one.'],
  ready: ['Our egg is ready! Open /dex to hatch it.', 'Something is knocking inside our egg. Open /dex!'],
} as const
/** The egg as this session last saw it. */
let eggSeen: keyof typeof EGG_NEWS | 'none' | undefined
/** Looks at the egg again, and answers what is new about it. */
async function eggNews($: EngineInterface): Promise<keyof typeof EGG_NEWS | undefined> {
  const save = await savedNow($)
  if (!save) return undefined
  const before = eggSeen
  eggSeen = !save.egg ? 'none' : isReady(save) ? 'ready' : (['warming', 'odd', 'glowing', 'galaxy'] as const)[save.egg.glow ?? 0]
  // An egg that was there from the start is no news, unless it can be hatched.
  if (eggSeen === 'none' || eggSeen === before || (before === undefined && eggSeen !== 'ready')) return undefined

  return eggSeen
}
/** Has the buddy tell what is new about the egg, after `delay` ms; false when there is nothing to tell. */
async function tellEgg($: EngineInterface, speaker: Speaker, delay = 0) {
  const fact = await eggNews($)
  const isTold = speaker.hasToldEgg
  speaker.hasToldEgg = false
  if (!fact || (isTold && fact === 'ready') || speaker.setting === 'off' || !(await buddyOf($))) return false
  const text = pick(speaker.rng, EGG_NEWS[fact])
  if (delay > 0) $.clock.after(delay, () => void sayNow($, text).catch(ignore))
  else await sayNow($, text)

  return true
}
async function sayNow($: EngineInterface, text: string) {
  const pet = await buddyOf($)
  if (pet) await say($, pet.id, text)
}

/** Rolls for a falling star after a pat, and shows it; false when there is none. */
async function seeStar($: EngineInterface, pet: PetRecord, rng: () => number) {
  if (pet.rarity !== LEGENDARY) return false
  let hasFallen = false
  const outcome = await change($, save => {
    const after = dropStar(save, rng)
    hasFallen = after !== save

    return after
  })
  if (outcome.status !== 'ok' || !hasFallen) return false
  await nudge($, 'star')

  return true
}

/** Has one of the other buddies come out to play; false when there is none. */
async function callFriend($: EngineInterface, rng: () => number) {
  const save = await savedNow($)
  const others = save?.active ? save.pets.filter(pet => pet.id !== save.active) : []
  if (others.length === 0) return false
  await nudge($, 'play', pick(rng, others).id)

  return true
}

/** Changes the collection for the dex, and tells there why nothing came of it: `refusal` where the change did not apply. */
async function changeInDex($: EngineInterface, alter: (save: PetSave) => PetSave, refusal?: string): Promise<PetSave | undefined> {
  const outcome = await change($, alter)
  const trouble = outcome.status !== 'ok' ? UNSAVED : outcome.changed ? undefined : refusal
  if (trouble) await announce($, { trouble })

  return outcome.status === 'ok' && !trouble ? outcome.save : undefined
}

/** Writes a merge or a prestige in the diary, and has the buddy celebrate it if it is out. */
async function honour($: EngineInterface, speaker: Speaker, save: PetSave, id: string, line: string, moment: 'merged' | 'prestige') {
  const day = await today($)
  await impress($, id, held => write(held, [line], day))
  const pet = save.active === id ? petOf(save, id) : undefined
  if (!pet) return
  await nudge($, 'levelUp')
  await sayReady($, speaker, pet, moment)
}

/** Loads the buddies hatched with Claude Code's own /buddy, for a person who has none here yet. Only that one file is read, and nothing of it is kept but the buddies. */
async function bringOfficial($: EngineInterface) {
  const home = await homeOf($)
  const folder = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? (home && `${home}/.claude`)
  if (!folder) return
  // Most people have no such file.
  const file = await $.fs.read(`${folder}/${OFFICIAL_FILE}`).catch(() => '')
  const pets = officialPets(file)
  if (pets.length > 0) await change($, save => adopt(save, pets))
}

/** Brings the collection up to today. An empty one is filled from a backup, or else with the buddies of a person who is new here. */
async function begin($: EngineInterface) {
  const outcome = await change($)
  if (outcome.status !== 'ok' || outcome.save.pets.length > 0) return outcome
  if (!(await restore($))) await bringOfficial($)

  return change($)
}

async function openDex($: EngineInterface) {
  const outcome = await begin($)
  await nudge($, 'typing')
  const first = outcome.status === 'ok' ? (outcome.save.active ?? outcome.save.pets[0]?.id) : undefined
  if (first) await lookAt($, first)
  const opened = await $.ui.open({ id: PANE, title: 'collection', placement: 'full', focus: true, closeOnEscape: true })

  return opened.isPlaced ? {} : { text: 'The BuddyDex needs a terminal window to open in.', isTextDisplayOnly: true as const }
}

export const register: Register = (on, options) => {
  const south = options.south === true
  const rng = Math.random
  const speaker = newSpeaker(options.talk === 'off' || options.talk === 'quiet' ? options.talk : 'all', rng, options.calm === true)
  let failuresInRow = 0
  /** When the person last typed, whispered, or used the buddy or the dex. */
  let activeAt = Number.NEGATIVE_INFINITY
  /** With the person away, a buddy may still remark on the work, but does nothing by itself. */
  const isAfkAt = (now: number) => now - activeAt >= AFK_MS
  let ownTime: { cancel: () => void } | undefined

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'dex', description: 'Open the BuddyDex: collect them all.', immediate: true })
    await $.command.register({
      name: 'whisper',
      description: 'Privately chat to your buddy.',
      argumentHint: '<text>',
      immediate: true,
    })
    await begin($)
    const pet = await buddyOf($)
    if (pet) await recall($, pet.id)
    eggSeen = undefined
    ownTime?.cancel()
    if (!speaker.isCalm) ownTime = $.clock.every(OWN_TIME_CHECK_MS, async () => {
      if (isAfkAt(await $.clock.now())) return
      if (rng() < PLAY_CHANCE && speaker.canPlay && (await callFriend($, rng))) return
      await react($, speaker, ['idle']).catch(ignore)
    })
    await tellEgg($, speaker)

    return next(e)
  })

  on('command.run', { command: 'dex' }, $ => openDex($))

  // Neither side of the talk may reach the main model. So an answer carries
  // no `context`, and its text is for display only.
  on('command.run', { command: 'whisper' }, async ($, e) => {
    const tell = (text: string) => ({ text, isTextDisplayOnly: true as const })
    const said = e.args.trim()
    activeAt = await $.clock.now()
    const save = await savedNow($)
    const pet = await buddyOf($)
    if (save?.pets.length === 0) return tell('No egg has hatched yet. Open /dex to meet your first buddy.')
    if (!pet) return tell('No buddy is with you. Pick one in /dex.')
    if (!said) return tell(`Say something to ${pet.name}: /whisper <text>. It can remember and forget things if you ask, and ask your other buddies things for you.`)
    if (speaker.setting === 'off') {
      const inWords = await answerByCode($, speaker, pet, said)

      return tell(inWords ? `${pet.name}: ${inWords}` : 'Buddy talk is off. The "Buddy talk" setting turns it on.')
    }
    const converse = async () => {
      await nudge($, 'typing')
      const line = await answer($, speaker, pet, said)
      const closer = await befriend($, ['whisper'], rng)
      if (closer) $.clock.after(LINE_AFTER_WHISPER_MS, () => void sayReady($, speaker, closer, 'closer').catch(ignore))

      return line
    }
    if (speaker.hasRoom) {
      void converse().catch(ignore)

      return { isTextDisplayOnly: true }
    }
    // No bubble can be seen, so the answer comes as text. A newer whisper leaves this one without.
    const line = await converse().catch(() => UNSAVED)

    return line ? tell(`${pet.name}: ${line}`) : { isTextDisplayOnly: true }
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind !== 'composer' || e.isMeta) return next(e)
    speaker.prompts++
    activeAt = await $.clock.now()
    const greet = async () => {
      await nudge($, 'typing')
      const away = await checkIn(shelfOf($), await $.clock.now())
      const pet = await buddyOf($)
      if (!pet) return
      if (await celebrate($, pet)) await sayReady($, speaker, pet, 'birthday')
      else if (e.command) return
      else if (namesBuddy(e.text, pet.name)) await react($, speaker, ['named'], { overheard: e.text })
      else if (away >= AWAY_MS && speaker.hasRoom) await sayReady($, speaker, pet, 'back')
    }
    void greet().catch(ignore)

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const timer = $.clock.after(LONG_TOOL_MS, () => void nudge($, 'longTool').catch(ignore))
    const ran = await next(e).finally(() => timer.cancel())
    // A refusal is the person's or a guard's answer, not a failure.
    if (ran.deny !== undefined) return ran
    const isError = ran.isError === true
    // Read loosely: which tools exist, and their inputs, differ per build.
    const call = e as unknown as { tool: string; command?: unknown; run_in_background?: unknown; agentId?: string }
    const isMain = call.agentId === undefined
    if (isMain) failuresInRow = isError ? failuresInRow + 1 : 0
    const isStuck = isMain && failuresInRow === 3
    if (isStuck) failuresInRow = 0

    const follow = async () => {
      if (isError) await nudge($, 'error')
      const isShell = SHELLS.includes(call.tool) && call.run_in_background !== true
      const command = isShell && typeof call.command === 'string' ? call.command : ''
      const deeds: Deed[] = []
      for (const deed of deedsOf({ command, isError, output: ran.text ?? '' })) {
        if (deed === 'commit') deeds.push('commit')
        else {
          const hadFailed = await noteTests($, deed === 'testsFailed')
          if (deed === 'testsPassed' && hadFailed) deeds.push('rescue')
        }
      }
      const [commits, rescues] = [deeds.includes('commit') ? 1 : 0, deeds.includes('rescue') ? 1 : 0]
      const happened: ModelMoment[] = [...(isStuck ? ['stuck' as const] : []), ...(commits ? ['commit' as const] : []), ...(rescues ? ['testsFixed' as const] : [])]
      const closer = deeds.length > 0 ? await befriend($, deeds, rng) : undefined
      // A new level has sparks of its own.
      if (deeds.length > 0 && !closer) await nudge($, 'success')
      const hasNews = deeds.length > 0 && (await tellEgg($, speaker, closer ? LINE_AFTER_WHISPER_MS : 0))
      if (closer) await sayReady($, speaker, closer, 'closer')
      else if (!hasNews && isMain && happened.length > 0) void react($, speaker, happened, { isAfk: isAfkAt(await $.clock.now()) }).catch(ignore)
      const pet = deeds.length > 0 ? await buddyOf($) : undefined
      if (!pet) return
      await impress($, pet.id, held => ({ ...held, commits: held.commits + commits, rescues: held.rescues + rescues }))
    }
    void follow().catch(ignore)

    return ran
  })

  on('turn.complete', async ($, e, next) => {
    const follow = async () => {
      const isLong = e.durationMs > LONG_TURN_MS
      const closer = await befriend($, ['turn'], rng, isLong)
      const happened: ModelMoment[] = [...(e.answer.trim() ? ['remark' as const] : []), ...(isLong ? ['longTurn' as const] : [])]
      const pet = await buddyOf($)
      const hasNews = await tellEgg($, speaker, closer ? LINE_AFTER_WHISPER_MS : 0)
      if (closer) await sayReady($, speaker, closer, 'closer')
      else if (!hasNews) void react($, speaker, happened, { overheard: e.answer, isAfk: isAfkAt(await $.clock.now()) }).catch(ignore)
      if (pet) await giveByChance($, speaker, pet)
      const day = await today($)
      if (pet && (await shown($)).memories[pet.id]?.lastDay !== day) await impress($, pet.id, held => spendDay(held, day))
      await backUp($)
    }
    if (e.agentId === undefined && e.reason === 'answer') void follow().catch(ignore)

    return next(e)
  })

  on('ui.message', async ($, e, next) => {
    // Sent by the plugin's own drawing, and still checked field by field.
    const asked = asRecord(e.data)
    const { set } = asked
    // An aurora comes by itself and is no sign of the person.
    if (typeof asked.do === 'string' && asked.do !== 'aurora') activeAt = await $.clock.now()
    const id = typeof asked.id === 'string' ? asked.id : undefined

    if (asked.do === 'aurora') {
      const pet = await buddyOf($)
      const { speech } = await shown($)
      const isTalking = speech !== null && !(speech.n === heard && isOver)
      // It does not talk over an answer that is on its way or still being read.
      if (pet?.shiny && !speaker.asking && !isTalking) await sayReady($, speaker, pet, 'aurora')
    } else if (asked.do === 'patted') {
      const pet = await buddyOf($)
      if (!pet) return {}
      const closer = await befriend($, ['pat'], rng)
      let [hasCaught, hasEggNews] = [false, false]
      if (asked.hasCaught === true) {
        const now = await $.clock.now()
        const outcome = await change($, save => {
          const after = catchAurora(save, now, rng)
          hasCaught = after !== save

          return after
        })
        hasCaught &&= outcome.status === 'ok'
        hasEggNews = await tellEgg($, speaker)
      }
      if (await seeStar($, pet, rng)) await sayReady($, speaker, pet, 'star')
      else if (closer) await sayReady($, speaker, closer, 'closer')
      else if (hasCaught && !hasEggNews) await sayReady($, speaker, pet, 'caught')
      else if (rng() < PATTED_CHANCE) await sayReady($, speaker, pet, 'patted')
      await impress($, pet.id, held => ({ ...held, pats: held.pats + 1 }))
    } else if (asked.do === 'hatch' && (set === 'winter' || set === 'spring')) {
      const after = await changeInDex($, save => hatch(save, set, rng), 'That egg is gone. Another window may have hatched it.')
      const newborn = after?.pets.at(-1)
      if (newborn) {
        await welcome($, newborn, speaker)
        await tellEgg($, speaker, LINE_AFTER_WHISPER_MS)
      }
    } else if (asked.do === 'trade' && id) {
      if (await changeInDex($, save => trade(save, id, rng), 'That trade is no longer possible.')) {
        forgetTalk(speaker, id)
        await dropMemory($, id)
        await tellEgg($, speaker)
      }
    } else if (asked.do === 'gift' && id) {
      if (await changeInDex($, save => useGift(save, Number(id)), GIFT_REFUSED)) await tellEgg($, speaker)
    } else if (asked.do === 'boost' && id) {
      await changeInDex($, save => boost(save, Number(id), typeof asked.stat === 'string' ? asked.stat : undefined), GIFT_REFUSED)
    } else if (asked.do === 'draw') {
      if (speaker.setting !== 'all') await announce($, { trouble: 'Drawing needs the Buddy talk setting on "all".' })
      else if (speaker.isDrawing) await announce($, { trouble: 'Still drawing. Try again in a moment.' })
      else {
        const isDone = await drawGifts($, speaker, id ? Number(id) : undefined)
        // Also clears the word that it is being drawn.
        if (id) await announce($, isDone ? {} : { trouble: 'That drawing did not work out. Try again.' })
      }
    } else if (asked.do === 'merge' && id) {
      let gone: string | undefined
      const after = await changeInDex($, save => {
        gone = twinOf(save, id)?.id

        return merge(save, id)
      }, TOO_LATE)
      if (after && gone) {
        forgetTalk(speaker, gone)
        await dropMemory($, gone)
        await announce($, { merged: id })
        await honour($, speaker, after, id, 'merged', 'merged')
      }
    } else if (asked.do === 'prestige' && id) {
      const after = await changeInDex($, save => prestige(save, id), TOO_LATE)
      if (after) await honour($, speaker, after, id, `prestige:${petOf(after, id)?.rarity}`, 'prestige')
    } else if ((asked.do === 'choose' && id) || asked.do === 'hide') {
      await changeInDex($, save => choose(save, asked.do === 'hide' ? null : (id ?? null)))
    } else if (asked.do === 'show' && id) await lookAt($, id)
    else return next(e)

    return {}
  })

  // In the free part of the status line, whose row is always there, so that
  // the chat never moves. The hint row is no place: the engine adds to it.
  // shortcut: without a status line command this takes a row while it shows.
  // The one-line buddy moves up as the text in the input grows.
  on('prompt.edit', async ($, e, next) => {
    const edited = await next(e)
    activeAt = await $.clock.now()
    $.clock.after(0, () => void follow($).catch(ignore))

    return edited
  })
  on('prompt.change', async ($, e, next) => {
    const changed = await next(e)
    activeAt = await $.clock.now()
    void follow($).catch(ignore)

    return changed
  })

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const own = e.props.text ?? ''
    // An empty status line keeps its row too.
    const rows = own.trimEnd().split('\n').length
    if (rows !== statusRows) {
      statusRows = rows
      if (isSmall) $.ui.invalidate('ui.render')
    }
    const free = e.props.columns - widthOf(own.replace(/\u001b\[[\d;]*m/g, '')) - STATUS_GAP
    if (isSmall || free < 12 || own.includes('\n')) return next(e)
    const words = await wordsNow($, free - widthOf(bigBubble('')))
    if (words === undefined) return next(e)
    const line = bigBubble(inkedAnsi(words.text, words.tone))
    const text = `${own}${' '.repeat(Math.max(0, free - widthOf(bigBubble(words.text))) + STATUS_GAP)}\u001b[3;38;5;245m${line}\u001b[0m`

    return next({ ...e, props: { ...e.props, text } })
  })

  // The row is there whether the buddy talks or not, so the chat never moves.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { hasSurvey, isCollapsed, bodyColumns } = e.props
    if (e.surface !== 'terminal' || !isSmall || hasSurvey || isCollapsed || !hasBandRow(e.viewport?.rows)) return next(e)
    const [pet, save] = [await buddyOf($), await savedNow($)]
    if (!pet || !save) return next(e)
    const elements = $.ui.resolve(e)
    const { Box } = elements
    const { signal } = await shown($)
    const free = bodyColumns - FOLD_COLUMNS - smallColumns(pet)
    const words = await wordsNow($, Math.min(MOST_WORDS, free))

    return (
      <Box flexDirection="column">
        {await next(e)}
        <Box width="100%" justifyContent="flex-end" gap={1}>
          {smallBuddy(elements, { pet, isBirthday: false, south, signal, sky: { at: 0, rest: 0 } }, words)}
        </Box>
      </Box>
    )
  })
  // Nearest to the input, below the rows of other plugins.
  on('ui.render', { component: 'AbovePromptList' }, (_, e, next) => {
    const isOwn = (row: { plugin?: string }) => row.plugin === 'buddydex'
    const { rows } = e.props

    return next({ ...e, props: { ...e.props, rows: [...rows.filter(row => !isOwn(row)), ...rows.filter(isOwn)] } })
  })

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    /** Columns to the left of the full-size buddy. */
    let playRoom = 0
    /** Set together with the result: a whisper can come at any moment of a redraw. */
    const settle = <T,>(hasRoom: boolean, drawn: T, small = false): T => {
      if (next.signal.aborted) return drawn
      speaker.hasRoom = hasRoom
      speaker.canPlay = playRoom >= FRIEND_STEP
      if (small !== isSmall) {
        isSmall = small
        $.ui.invalidate('ui.render')
      }

      return drawn
    }
    const save = await savedNow($)
    if (!save) return next(e)
    const elements = $.ui.resolve(e)
    if (!('Client' in elements)) return settle(false, next(e))
    const { Box, Client, Text } = elements
    const { maxColumns, floatColumns, floatRows } = e.props
    const isEggReady = isReady(save)
    const pet = petOf(save, save.active)
    const kind = pet && kindOf(pet.id)
    if (!pet || !kind) {
      const hint = 'egg ready: /dex'
      const isShown = save.pets.length === 0 && isEggReady && hint.length <= maxColumns

      return settle(false, isShown ? <Text color="warning">{hint}</Text> : next(e))
    }

    const { signal, memories } = await shown($)
    const born = memories[pet.id]?.born ?? ''
    const isBirthday = birthdayOf(born, await today($)) > 0
    const sky = { at: save.skyAt ?? 0, rest: skyRest(save, await $.clock.now()) }
    const friend = signal.friend === undefined ? undefined : petOf(save, signal.friend)
    const props = { pet, isBirthday, south, signal, sky, ...(friend && { friend }) }
    if ((e.viewport?.columns ?? WIDE) >= WIDE && maxColumns >= SPRITE.columns && floatRows >= SPRITE.rows) {
      const room = Math.max(0, Math.min(ROAM, floatColumns - SPRITE.columns - SPARE))
      playRoom = room

      return settle(
        true,
        <Box width={Math.min(maxColumns, SPRITE.columns + GAP)} height={1}>
          <Box position="absolute" bottom={0} right={0}>
            <Client key="buddy" module="./companion.tsx" props={{ ...props, room }} />
          </Box>
        </Box>,
      )
    }

    if (floatRows < 1) return settle(false, next(e))
    if (hasBandRow(e.viewport?.rows)) return settle(true, next(e), true)
    const words = await wordsNow($, floatColumns - smallColumns(pet))

    screen = { columns: e.viewport?.columns ?? WIDE, rows: e.viewport?.rows ?? 24 }
    inputRows = await countInputRows($)

    // It floats, so nothing moves when it speaks.
    return settle(
      true,
      <Box width={0} height={1}>
        <Box position="absolute" bottom={FRAME_ROWS + statusRows + inputRows} right={0} gap={1}>
          {smallBuddy(elements, props, words)}
        </Box>
      </Box>,
      true,
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Text } = elements
    if (!('Client' in elements)) return <Text>The BuddyDex opens in a terminal.</Text>
    const { Client } = elements
    const save = await savedNow($)
    if (!save) return <Text>The saved collection could not be read, so it was left as it is.</Text>
    const { news, speech } = await shown($)
    const columns = e.props.bodyColumns
    const rows = e.props.scroll.bodyRows
    const shared = { news, speech, past: await pastShown($), today: await today($) }

    return <Client key="dex" module="./dexpane.tsx" width={columns} height={rows} autoFocus props={{ ...shared, save: { ...save, strays: [], moods: {}, gifts: save.gifts.slice(-SHOWN_GIFTS) }, giftCount: save.gifts.length, south, columns, rows }} />
  })
}

/** Gives a new pet an empty memory, shows its hatching, and lets it speak. */
async function welcome($: Dollar, newborn: PetRecord, speaker: Speaker) {
  const root = await $.session.root().catch(() => '')
  const born = await today($)
  const time = localTime(await $.clock.now())
  forgetTalk(speaker, newborn.id)
  await impress($, newborn.id, () => blankMemory(born, placeAndTime(root, time)))
  await lookAt($, newborn.id)
  await announce($, { hatched: newborn.id })
  void react($, speaker, ['hatched'], { newborn }).catch(ignore)
}
