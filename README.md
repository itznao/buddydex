# BuddyDex

**After January 3, `/buddy` leaves Claude Code. All 44 buddies live on here.**

![All 44 buddies moving at once: 26 winter ones in the snow, 18 spring ones on the grass](assets/all-44.svg)

Anthropic's winter buddies [leave your message box after January 3](https://code.claude.com/docs/en/buddy), and the spring ones had their season back in April. BuddyDex is the only project I know of that keeps **every buddy from both seasons** in one place, all 44, and turns them into a game that does not end.

They are the real ones: every pose, face and hat, and every move **1:1, frame for frame at the original timing**. That includes the two tricks that each winter buddy has to itself.

```
/plugin install buddydex --marketplace itznao/buddydex
```

Then type `/dex`. Your first egg is ready to hatch.

**Already have a `/buddy`? It moves in by itself**, with its own rarity, eyes, hat and stats, and you get the egg as well.

## What they never did before

![The BuddyDex, with a shiny legendary yeti under its aurora, five more buddies and an egg that is warming up](assets/dex.svg)

- **Eggs.** Your work warms them: finished turns, commits, failing tests that you fix. Common to legendary, and 1 in 100 is shiny.
- **A dex to fill.** 26 winter buddies, 18 spring ones, and a page for each one you find.
- **Whispers.** `/whisper` anything to your buddy, and it answers in its own character.
- **Memory.** Tell it to remember something, or to keep it forever. Each buddy has its own memory and diary.
- **Friends.** Buddies visit each other, pass on what you asked, and come out to play side by side.
- **Gifts.** They bring you things they made up, such as a jar of quiet, each with its own drawing.
- **Shinies.** A rainbow shimmer, a dark twin, and an aurora to catch.
- **A long game.** Friendship levels, prestige, trades, and twins that merge into a shiny.

Too much going on? Turn on **Calm buddy**: it stays quiet and in its place, while eggs and gifts go on. The [guide](GUIDE.md) has every rule, key and setting.

## Before you install

- **It uses your own Claude usage when buddies talk**, mostly on Haiku. Set Buddy talk to `quiet` in `/plugin` and it makes no model calls at all.
- **Your data stays with you.** BuddyDex has no server, makes no network requests of its own and runs no commands. What a buddy says goes through your own Claude Code, and [the guide lists what is sent](GUIDE.md#what-is-sent-to-the-model).
- **Your collection is backed up** after every finished turn, so an update or a reinstall does not lose it.
- **You need Claude Code in a terminal.** It was built and tested on Windows with version 2.1.358. If something looks wrong on Mac or Linux, please [open an issue](https://github.com/itznao/buddydex/issues).

If your buddy made it past January 3, a star helps other people save theirs.

## Work on it

```sh
git clone https://github.com/itznao/buddydex
claude --plugin-dir ./buddydex
claude plugin test ./buddydex
```

A copy that `--plugin-dir` runs keeps its own save, apart from the installed one.

## License and credits

BuddyDex is a fan project. It is not made, checked or supported by Anthropic. **The art, the animations and the names of the buddies are Anthropic's**, from Claude Code, and the license does not cover them. They are in `hooks/art.ts`, four of the drawings are in `hooks/lines.ts` too, and the pictures on this page show them.

The rest of the code was written for this plugin and is free for everyone under the BSD 3-Clause license. See [LICENSE](LICENSE) and [NOTICE](NOTICE.md).

**Companies:** if you want paid support, custom work or something like this built for your team, [open an issue](https://github.com/itznao/buddydex/issues) and say hello.
