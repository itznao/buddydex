#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { happeningNamed, happeningOf, report } from './events'
import { AGENTS, setUp } from './setup'
import { openWindow } from './window'

declare const VERSION: string

const HELP = `BuddyDex ${VERSION}

buddydex                      open the buddy in this terminal
buddydex setup <agent>        let ${Object.keys(AGENTS).join(', ')} warm your eggs
buddydex remove <agent>       take the hooks out again
buddydex event <what>         report by hand: turn, commit, testsPassed, testsFailed

Options for the window:
  --calm     speak only when you whisper or something big happens
  --silent   say nothing
  --south    a beach in the dex in place of snow
  --still    no animation`

/** Reports what an agent did. Whatever happens here, the agent goes on as if nothing did. */
function hook() {
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'))
    const happening = happeningOf(input, Date.now())
    if (happening) report(happening)
  } catch {
    // A buddy is never worth an error in someone's work.
  }
  process.stdout.write('{}\n')
}

async function main([what = '', name = '', ...rest]: string[]) {
  if (what === 'hook') return hook()
  if (what === 'setup' || what === 'remove') return console.log(setUp(name, what === 'setup', fileURLToPath(import.meta.url)))
  if (what === 'event') {
    const happening = happeningNamed(name, Date.now())
    if (!happening) throw Error('Name one of these: turn, commit, testsPassed, testsFailed.')

    return report(happening)
  }
  if (what === '--version' || what === '-v') return console.log(VERSION)
  const flags = [what, name, ...rest].filter(Boolean)
  const known = ['--calm', '--silent', '--south', '--still']
  if (flags.some(flag => !known.includes(flag))) return console.log(HELP)
  const has = (flag: string) => flags.includes(flag)
  await openWindow({ talk: has('--silent') ? 'off' : 'quiet', calm: has('--calm'), south: has('--south'), isStill: has('--still') })
}

main(process.argv.slice(2)).catch(error => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
