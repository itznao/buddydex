<div align="center">

# BuddyDex

**After January 3, `/buddy` leaves Claude Code. They can stay with you.**

<img src="assets/buddydex.gif" alt="Main image, showing the plugin" width="900">

All 44 buddies. Both seasons. Every animation, 1:1.<br>
Plus everything they never got to do: eggs, a dex, whispers, friends, gifts and shinies.

[![Release](https://img.shields.io/github/v/release/itznao/buddydex?sort=semver&style=flat-square&label=release&color=5cc977)](https://github.com/itznao/buddydex/releases)
![Buddies](https://img.shields.io/badge/buddies-44%20of%2044-b48cff?style=flat-square)
![Works with](https://img.shields.io/badge/works%20with-Claude%20Code%20%7C%20Codex%20%7C%20Gemini%20CLI%20%7C%20Cursor-35b5d6?style=flat-square)
[![License](https://img.shields.io/badge/code-BSD--3--Clause-9aa3b5?style=flat-square)](LICENSE)

[Install](#install) · [What they do](#what-they-do-now) · [Codex and others](#codex-gemini-cli-and-cursor) · [Compare](#how-it-compares) · [Questions](#questions) · [Guide](GUIDE.md)

<img src="assets/all-44.svg" alt="All 44 buddies moving at once: 26 winter ones in the snow, 18 spring ones on the grass" width="900">

</div>

Anthropic's winter buddies [leave your message box after January 3](https://code.claude.com/docs/en/buddy). The spring ones had their season in April. BuddyDex is the only project I know of that keeps **every buddy from both seasons** in one game that does not end.

These are not lookalikes. Every pose, face, hat and move is the original, frame for frame and at the original speed, down to the two secret tricks that each winter buddy has to itself.

## Install

In Claude Code:

```
/plugin install buddydex --marketplace itznao/buddydex
```

Then type `/dex`. Your first egg is ready to hatch.

> [!TIP]
> **Already have a `/buddy`?** It moves in by itself, with its own rarity, eyes, hat and stats. You get the egg as well.

On Codex, Gemini CLI or Cursor? [Go here](#codex-gemini-cli-and-cursor).

## What they do now

### They hatch

You write code, the egg gets warm. Finished turns, commits and fixed tests all count. When it cracks it can be anything from common to legendary, and 1 in 100 is shiny.

<img src="assets/hatch.svg" alt="An egg rolls in, cracks open, and a shiny legendary dragon comes out" width="760">

### They talk back

Every buddy has its own character, made from its stats, type and rarity. We told four of them "I removed 200 lines". This is what they really said:

<img src="assets/talk.svg" alt="Duck: Whoa, where do they all go? Dragon: 200 LINES?! Who gave the parser permission to shed like that? Kettle: Suspect: the tests weren't run. Robot: Bold of you, sir. I counted zero bugs and 200 mysteries." width="760">

Whisper to yours with `/whisper`. Ask it to remember something and it does, forever if you say so. Ask how another buddy is, and it walks over, asks, and comes back with the answer.

### They fill a dex

44 to find, each with stats, memories, a diary and a friendship that grows. This one is a shiny legendary under its aurora:

<img src="assets/dex.svg" alt="The BuddyDex with a shiny legendary yeti under a rainbow aurora, five more buddies, and an egg that is warming up" width="760">

### They bring you things

Treat a buddy well and it brings you gifts that it made up, each with its own drawing. Keep them, use them to raise a stat, or warm the egg with them.

<img src="assets/gifts.svg" alt="Six gifts on cards: a seedling, a paper boat, a bell, a key, a cup of cocoa and a jar of fireflies" width="760">

### And the small things

- **Pats.** Click your buddy. Hearts, and now and then a trick.
- **Company.** The others come out of bed and play beside it.
- **Auroras and falling stars.** Shinies and legendaries have a sky of their own. Catch what falls.
- **Prestige, trades and twins.** Something to do with your third duck.
- **Birthdays.** With a hat.

Too much? **Calm buddy** keeps it quiet and in its place while eggs and gifts go on.

## Codex, Gemini CLI and Cursor

These have no room for a buddy beside the prompt, so it gets a small window of its own next to them. Your work there warms the same kind of egg. You need [Node](https://nodejs.org) 20 or later, and git.

**1.** Connect your agent. Pick `codex`, `gemini` or `cursor`:

```sh
npx github:itznao/buddydex setup codex
```

**2.** For Codex, type `/hooks` in it once and trust the three BuddyDex hooks.

**3.** Open a second terminal, or split the one you have:

```sh
npx github:itznao/buddydex
```

| | In Claude Code | In the window |
| --- | --- | --- |
| Where it lives | beside your prompt | in a second terminal |
| All 44, eggs, dex, friendship, shinies, tricks | yes | yes |
| Whispers and memory | in its own words, by Claude | ready-made lines; "make sure you remember ..." works |
| Gifts | made up by Claude, with drawings | from a ready-made list |
| Uses your model usage | yes, or none on `quiet` | none |

If you played in Claude Code before, the window starts with a copy of that collection. From then on the two are apart. Any other agent can report with `buddydex event commit`; the [guide](GUIDE.md#the-window) tells how, and how to take the hooks out again.

*Tested with the real Codex CLI 0.180.0. The Gemini CLI and Cursor hooks follow their documentation and have not been tried live yet. If one does not work, please [tell me](https://github.com/itznao/buddydex/issues).*

## How it compares

| | BuddyDex | Claude Code's `/buddy` | Rerollers |
| --- | --- | --- | --- |
| After January 3 | stays | leaves the message box | change the look of `/buddy` |
| Buddies | all 44, as many as you find | the one your account rolls each season | the one you pick |
| Eggs, dex, gifts, whispers, friends | yes | no | no |
| Changes the Claude Code program | no | it is part of it | some do |
| Talking counts as usage | yes, or none on `quiet` | no | no |

## Questions

<details>
<summary><b>Does it cost me usage?</b></summary>
<br>

In Claude Code, talking and gifts use your own Claude usage: Haiku for words, Sonnet for the drawings. Set Buddy talk to `quiet` in `/plugin` and it makes no model calls at all. The window for other agents never makes any.
</details>

<details>
<summary><b>What does it see, and where does it go?</b></summary>
<br>

BuddyDex has no server, makes no network requests of its own and runs no commands. What a buddy says goes through your own Claude Code, and the guide lists [exactly what is sent](GUIDE.md#what-is-sent-to-the-model).

The hooks for other agents write down only that a turn, a commit or a test run happened. Not the command, the output, your prompt or the folder.
</details>

<details>
<summary><b>Can I lose my collection?</b></summary>
<br>

It is saved on your computer and backed up after every finished turn, so an update or a reinstall does not lose it.
</details>

<details>
<summary><b>Can I just give myself a shiny legendary?</b></summary>
<br>

It is your computer, so nobody can stop you from editing the save. An egg takes a day's warmth at most, so everybody who plays gets there at the same speed.
</details>

<details>
<summary><b>Does it work on Mac and Linux?</b></summary>
<br>

It should, but it was built and tested on Windows, with Claude Code 2.1.358. It needs a terminal; the desktop app has no place for it. If something looks wrong, [open an issue](https://github.com/itznao/buddydex/issues).
</details>

<details>
<summary><b>How do I remove it?</b></summary>
<br>

`/plugin uninstall buddydex`, and `npx github:itznao/buddydex remove codex` if you set that up. Your collection stays in case you come back. Delete the `.buddydex` folder in your home folder for the backups and the window's save.
</details>

## Help out

Found a bug, or have an idea for what a buddy should do? [Open an issue](https://github.com/itznao/buddydex/issues). Code is welcome too:

```sh
git clone https://github.com/itznao/buddydex
claude --plugin-dir ./buddydex      # play your copy, with a save of its own
claude plugin test ./buddydex       # test the game
bun run test:terminal               # test the window
bun run build                       # rebuild dist after a change
```

**Your buddy is still here on January 4? Leave a star,** so that the next person finds theirs in time.

## License and credits

BuddyDex is a fan project by [itznao](https://github.com/itznao). It is not made, checked or supported by Anthropic. **The art, the animations and the names of the buddies are Anthropic's**, from Claude Code, and the license does not cover them. See [NOTICE](NOTICE.md).

The code was written for this project and is free for everyone under the [BSD 3-Clause license](LICENSE).

**Companies:** if you want paid support, custom work or something like this for your team, [open an issue](https://github.com/itznao/buddydex/issues) and say hello.
