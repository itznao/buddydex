// The companion window: the buddy, a line to whisper on, and the dex.

import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import Companion, { ROAM, SPARE } from '../hooks/companion'
import { SPRITE } from '../hooks/catalog'
import { widthOf } from '../hooks/cells'
import DexPane from '../hooks/dexpane'
import type { Node } from './engine'
import { elements, startHost, type Options } from './host'
import { clientIn, inputsOf, linesOf, styled, tailOf, type Input } from './screen'

const MODULES: Record<string, (props: any, surface: any) => unknown> = { './companion.tsx': Companion as never, './dexpane.tsx': DexPane as never }
/** Rows of the buddy's drawing, with the room above it and its name. */
const BUDDY_ROWS = 16
const FRAME_MS = 50
const EVENTS_MS = 500
const MOST_WHISPER = 400
const NOTE_MS = 12_000
const HINT = 'Tab opens the dex. Ctrl+C quits.'

/** One drawing module on the screen, with its state, timers and listeners. */
function mount(name: string, redraw: () => void, post: (data: unknown) => void, isStill: boolean) {
  let state: unknown
  let [key, pointer]: ((event: any) => void)[] = [() => {}, () => {}]
  const timers = new Set<ReturnType<typeof setInterval>>()
  const surface = {
    elements,
    columns: 0,
    rows: 0,
    beneath: [],
    // It stands next to the agent, which is where the person types.
    isWindowFocused: true,
    isMotionReduced: isStill,
    get state() {
      return state
    },
    setState: (next: unknown) => {
      state = next
      redraw()
    },
    every: (ms: number, fn: () => void) => {
      const id = setInterval(fn, ms)
      timers.add(id)

      return () => {
        clearInterval(id)
        timers.delete(id)
      }
    },
    onKey: (fn: typeof key) => {
      key = fn

      return () => {}
    },
    onPointer: (fn: typeof pointer) => {
      pointer = fn

      return () => {}
    },
    post,
  }

  return {
    name,
    draw: (props: unknown, columns: number, rows: number) => {
      Object.assign(surface, { columns, rows })

      return linesOf(MODULES[name]!(props, surface) as Node)
    },
    press: (event: unknown) => key?.(event),
    point: (event: unknown) => pointer?.(event),
    unmount: () => timers.forEach(clearInterval),
  }
}

export async function openWindow(options: Options & { isStill: boolean }) {
  const { stdin, stdout } = process
  if (!stdin.isTTY || !stdout.isTTY) throw Error('BuddyDex needs a terminal window of its own.')
  let isDue = true
  const redraw = () => { isDue = true }
  const host = startHost(options, redraw)
  const trouble = (error: unknown) => {
    try {
      mkdirSync(dirname(host.logFile), { recursive: true })
      appendFileSync(host.logFile, `${new Date().toISOString()} ${error instanceof Error ? error.stack : String(error)}\n`)
    } catch {
      // There is nowhere left to tell it.
    }
  }
  let stage: ReturnType<typeof mount> | undefined
  let draft = ''
  let note = ''
  let noteAt = 0
  let origin = { x: 0, y: 0 }
  let shownLines: string[] = []
  const say = (text: string) => {
    note = text
    noteAt = Date.now()
    redraw()
  }

  /** Draws the module that a hook asks for, and keeps it mounted as long as it stays. */
  const drawn = (tree: unknown, columns: number, rows: number): string[] | undefined => {
    const client = clientIn(tree)
    if (stage && stage.name !== client?.props.module) {
      stage.unmount()
      stage = undefined
    }
    if (!client) return undefined
    stage ??= mount(client.props.module, redraw, data => void host.run('ui.message', { data }).catch(trouble), options.isStill)

    return stage.draw(client.props.props, columns, rows)
  }

  async function home(columns: number, rows: number): Promise<string[]> {
    const room = Math.max(0, Math.min(ROAM, columns - SPRITE.columns - SPARE))
    // The hook picks the full-size buddy by the window's width; this window is all its own.
    const tree = await host.run('ui.render', { component: 'BesidePrompt', props: { maxColumns: 40, floatColumns: room + SPRITE.columns + SPARE, floatRows: BUDDY_ROWS }, viewport: { columns: Math.max(100, columns), rows: Math.max(24, rows) } })
    const words = await host.run('ui.render', { component: 'StatusLine', props: { text: '', columns } }, e => e.props.text)
    const buddy = drawn(tree, room + SPRITE.columns + SPARE, BUDDY_ROWS) ?? ['No buddy is with you.', 'Press Tab and pick one, or hatch an egg.']
    const kept = buddy.slice(-Math.max(1, rows - 4))
    const top = Math.max(0, rows - 4 - kept.length)
    const left = stage ? Math.max(0, Math.floor((columns - (room + SPRITE.columns + SPARE)) / 2)) : 0
    origin = { x: left, y: top - (buddy.length - kept.length) }
    if (note && Date.now() - noteAt > NOTE_MS) note = ''

    return [
      ...new Array<string>(top).fill(''),
      ...kept.map(line => ' '.repeat(left) + line),
      typeof words === 'string' ? words : '',
      '',
      draft ? `> ${tailOf(draft, columns - 3)}_` : styled(tailOf('> Whisper to your buddy', columns), { color: 'inactive' }),
      styled(tailOf(note || HINT, columns), { color: note ? 'warning' : 'subtle' }),
    ]
  }

  async function dex(columns: number, rows: number): Promise<string[]> {
    origin = { x: 0, y: 0 }
    const tree = await host.run('ui.render', { component: 'Pane', requestId: 'dex', props: { bodyColumns: columns, scroll: { bodyRows: rows } } })

    return drawn(tree, columns, rows) ?? ['The saved collection could not be read, so it was left as it is.']
  }

  async function frame() {
    const [columns, rows] = [stdout.columns || 80, stdout.rows || 24]
    const lines = await (host.isDexOpen() ? dex(columns, rows) : home(columns, rows))
    let out = ''
    for (let y = 0; y < rows; y++) if (lines[y] !== shownLines[y] || shownLines.length === 0) out += `\u001b[${y + 1};1H\u001b[0m${lines[y] ?? ''}\u001b[0m\u001b[K`
    shownLines = Array.from({ length: rows }, (_, y) => lines[y] ?? '')
    if (out) stdout.write(`\u001b[?2026h${out}\u001b[?2026l`)
  }

  const close = (code = 0) => {
    stdin.setRawMode(false)
    stdout.write('\u001b[?1003l\u001b[?1006l\u001b[?7h\u001b[?25h\u001b[?1049l')
    process.exit(code)
  }

  async function whisper() {
    const said = draft.trim()
    draft = ''
    if (!said) return
    if (said === '/dex') return void (await host.openDex())
    const told = await host.whisper(said.replace(/^\/whisper\s+/, ''))
    if (told) say(told)
  }

  function take(input: Input) {
    if ('x' in input) return stage?.point({ ...input, x: input.x - origin.x, y: input.y - origin.y })
    const { key, ctrl } = input
    if (ctrl) return key === 'c' ? close() : undefined
    if (host.isDexOpen()) return key === 'escape' || key === 'tab' ? host.closeDex() : stage?.press({ key })
    if (key === 'tab') return host.openDex()
    if (key === 'return') return whisper()
    if (key === 'escape') draft = ''
    else if (key === 'backspace') draft = [...draft].slice(0, -1).join('')
    else if (widthOf(key) > 0 && [...key].length === 1 && draft.length < MOST_WHISPER) draft += key
  }

  stdin.setRawMode(true)
  stdin.setEncoding('utf8')
  stdout.write('\u001b[?1049h\u001b[?25l\u001b[?7l\u001b[?1003h\u001b[?1006h\u001b[2J')
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => close())
  process.on('uncaughtException', error => {
    trouble(error)
    close(1)
  })
  stdout.on('resize', () => {
    shownLines = []
    stdout.write('\u001b[2J')
    redraw()
  })
  stdin.on('data', (data: string) => {
    for (const input of inputsOf(data)) Promise.resolve(take(input)).catch(trouble)
    redraw()
  })

  await host.start()
  // A newcomer sees the first egg at once.
  if (!clientIn(await host.run('ui.render', { component: 'BesidePrompt', props: { maxColumns: 40, floatColumns: 40, floatRows: BUDDY_ROWS }, viewport: { columns: 100, rows: 24 } }))) await host.openDex()

  /** Runs one piece of work over and over, never twice at the same time. */
  const loop = (ms: number, work: () => Promise<void>) => {
    const again = () => void work().catch(trouble).finally(() => setTimeout(again, ms))
    again()
  }
  loop(FRAME_MS, async () => {
    if (!isDue) return
    isDue = false
    await frame()
  })
  loop(EVENTS_MS, async () => {
    await host.catchUp()
    if (note && Date.now() - noteAt > NOTE_MS) redraw()
  })
}
