// Turns what the plugin draws into lines for a terminal, and what a terminal sends into keys.

import { widthOf } from '../hooks/cells'
import type { Node } from './engine'

/** The names that the plugin uses for colours, as Claude Code's dark theme shows them. */
const COLORS: Record<string, string> = {
  inactive: '#999999', subtle: '#6b6b6b', success: '#4eba65', permission: '#b1b9f9', permissionShimmer: '#cfd7ff', autoAccept: '#af87ff',
  warning: '#ffc107', error: '#ff6b80', claude: '#d77757', claudeShimmer: '#eb9f7f', pink_FOR_SUBAGENTS_ONLY: '#fd5db1',
}

const paintOf = (color: unknown, base: 38 | 48) => {
  const hex = COLORS[String(color)] ?? color
  if (typeof hex !== 'string' || !/^#[\da-f]{6}$/i.test(hex)) return ''
  const part = (at: number) => parseInt(hex.slice(at, at + 2), 16)

  return `\u001b[${base};2;${part(1)};${part(3)};${part(5)}m`
}

/** Text with its style; no text may bring codes of its own. */
export function styled(text: string, { color, backgroundColor, bold, dimColor, inverse, underline, italic }: Record<string, unknown> = {}): string {
  const clean = text.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').replaceAll('\u00a0', ' ')
  const codes = `${bold ? '\u001b[1m' : ''}${dimColor ? '\u001b[2m' : ''}${italic ? '\u001b[3m' : ''}${underline ? '\u001b[4m' : ''}${inverse ? '\u001b[7m' : ''}${paintOf(color, 38)}${paintOf(backgroundColor, 48)}`

  return codes ? `${codes}${clean}\u001b[0m` : clean
}

const nodesIn = (children: unknown): Node[] => [children].flat(Infinity).filter((one): one is Node => typeof one === 'object' && one !== null)
const textIn = (node: Node) => node.children.flat(Infinity).filter(one => typeof one === 'string' || typeof one === 'number').join('')

/** The lines of a drawing made by `paint`: a box of rows, each a row of texts. */
export function linesOf(box: Node): string[] {
  const { paddingLeft = 0, paddingTop = 0 } = box.props
  const rows = nodesIn(box.children).map(row => ' '.repeat(paddingLeft) + nodesIn(row.children).map(run => styled(textIn(run), run.props)).join(''))

  return [...new Array<string>(paddingTop).fill(''), ...rows]
}

/** Finds the drawing module that a hook placed somewhere in its tree. */
export function clientIn(tree: unknown): Node | undefined {
  for (const node of nodesIn(tree)) {
    if (typeof node.props.module === 'string') return node
    const found = clientIn(node.children)
    if (found) return found
  }

  return undefined
}

export type Input = { key: string; ctrl?: true } | { x: number; y: number; type: 'down' | 'up' | 'move'; button: 'left' | 'other' }

const KEYS: Record<string, string> = {
  '[A': 'up', '[B': 'down', '[C': 'right', '[D': 'left', OA: 'up', OB: 'down', OC: 'right', OD: 'left',
  '[H': 'home', '[F': 'end', '[1~': 'home', '[4~': 'end', '[5~': 'pageup', '[6~': 'pagedown', '[3~': 'delete',
}
const PLAIN: Record<string, string> = { '\r': 'return', '\n': 'return', '\t': 'tab', '\u007f': 'backspace', '\b': 'backspace' }

export function inputsOf(data: string): Input[] {
  const inputs: Input[] = []
  for (const [part] of data.matchAll(/\u001b\[<\d+;\d+;\d+[Mm]|\u001b(?:\[[\d;?]*[A-Za-z~]|O[A-Z])|[\s\S]/gu)) {
    const mouse = /^\u001b\[<(\d+);(\d+);(\d+)([Mm])$/.exec(part)
    if (mouse) {
      const code = Number(mouse[1])
      // Codes from 64 on are the wheel.
      if (code < 64) inputs.push({ x: Number(mouse[2]) - 1, y: Number(mouse[3]) - 1, type: code & 32 ? 'move' : mouse[4] === 'M' ? 'down' : 'up', button: (code & 3) === 0 ? 'left' : 'other' })
    } else if (part === '\u001b') inputs.push({ key: 'escape' })
    else if (part.startsWith('\u001b')) {
      const key = KEYS[part.slice(1)]
      if (key) inputs.push({ key })
    } else if (PLAIN[part]) inputs.push({ key: PLAIN[part] })
    else if (part < ' ') inputs.push({ key: String.fromCharCode(part.charCodeAt(0) + 96), ctrl: true })
    else inputs.push({ key: part })
  }

  return inputs
}

/** Cuts words to a width, from the end: what was typed last stays in sight. */
export function tailOf(text: string, width: number): string {
  let rest = text
  while (rest && widthOf(rest) > width) rest = [...rest].slice(1).join('')

  return rest
}
