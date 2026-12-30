# BuddyDex guide

Everything the game does, in detail. The short version is in the [README](README.md).

## Your /buddy comes along

Have you hatched a buddy with Claude Code's own `/buddy`? It moves in on the first start, with its rarity, eyes, hat and stats, and your first egg is there as well. Two things are filled in: every buddy gets a gender, and one from spring 2026 gets a new name, because its old one is not in the file that is read.

For this BuddyDex reads one file, `cc-plugin-buddy/buddies.json` in Claude Code's config folder, and only while you have no buddy in the dex and no backup. The file names your account by its id, which is used to work out your buddy on your computer. The id is not saved and not sent anywhere.

## Settings

Open `/plugin` and pick `buddydex`.

| Setting | What it does |
| --- | --- |
| Buddy talk | `all`: lines from Claude, on your own usage. `quiet`: ready-made lines, no model calls. `off`: silent. |
| Calm buddy | It speaks only when you talk to it or something big happens, and nobody comes out to play. Eggs, gifts and friendship go on as usual. |
| Southern summer | A beach in the dex in place of snow. |

With `quiet`, `off` or Calm buddy, gifts come mostly from a ready-made list, and in `quiet` and `off` they get no picture. A calm shiny buddy does not call out its aurora, so watch for it.

For a buddy that costs no usage and keeps to itself, choose `quiet` and turn on Calm buddy.

## The egg

- You have one egg at a time. It hatches at 25 warmth: 1 for a finished turn, 5 for failing tests that pass, 5 for a commit. A second commit within 5 minutes of one that counted gives nothing, nor do tests fixed again, and an empty commit never counts. An egg takes 25 warmth a day at most, from work, gifts and trades together.
- When it is ready you choose the winter or the spring egg. Which buddy is in it is chance: common 60%, uncommon 25%, rare 10%, epic 4%, legendary 1%, and 1 in 100 is shiny. A shiny one keeps the colour and everything else of its rarity, but a rainbow shimmer passes over it and its name, and its rarity is counted in ✦, not ★. In the dex, an aurora comes and goes behind it. You can get the same animal more than once.
- After a hatch the nest is empty. The same work finds the next egg at 15 points, and then warms it. You can trade a buddy in: that warms your egg by a third of what it needs, or brings a cold egg to an empty nest. The buddy leaves for good, with its friendship, memory and diary. Your starter, the first buddy you hatched, can never be traded.
- One found egg in five looks odd, and one in twenty glows. Everything better than a common is twice as likely against a common in an odd one, and four times in a glowing one. An egg from a trade is special more often: 35 in 100 are odd, 16 glow, and 4 are a galaxy, which no found egg can be and which makes it ten times. Each common buddy you hatch adds 0.25 to that luck, up to 2, until a rare or better one hatches. The dex shows your luck under the egg.

## Gifts

A buddy that is patted and talked to, and that gets to code with you, has a gift for you now and then. When it gives it is up to the buddy. Claude Haiku invents it, so it can be anything. There is no limit to how many you keep. In the dex, under Gifts, each one is a card with the day it was given. Claude Sonnet draws its picture in lines, writes a line about it, and chooses the stat that suits it.

A gift is used up once, in one of two ways: give it to the buddy beside you, which raises that stat for good, or warm your egg by its level, 1 to 10. The level also makes the tier, which is the colour of the card:

| Tier | Level | Raises the stat by |
| --- | --- | --- |
| common | 1 to 4 | 1 |
| uncommon | 5 and 6 | 2 |
| rare | 7 and 8 | 3 |
| epic | 9 | 5 |
| legendary | 10 | 8 |

A legendary buddy is all gold: a star always circles it, and more do when you pat it. 1 pat in 1000 brings down a shooting star beside it: the next gift it brings is epic or legendary.

A stat ends at 100. Very rarely the find is golden: your egg is ready at once.

## Twins

With two legendary buddies of the same animal you can merge one into the other. The one you keep turns shiny. The other leaves for good, with its friendship, memory and diary. Your starter can take a twin in, but is never the one that leaves.

## The BuddyDex

The dex has three tabs: Buddies, Gifts and Help. Your egg stands on the right. What you can do is on the buttons, with the key beside each; a dim one cannot be used now, and says why when you press it.

| Key | What it does |
| --- | --- |
| arrows | choose a buddy (up, down) or a gift |
| PageUp, PageDown | turn a page of the list |
| 1 to 4, or left, right | turn the entry: profile, stats, memory, diary |
| b, g, ? | the tabs: buddies, gifts, help |
| Enter | pick this buddy, or warm the egg with the gift |
| s | give the gift to your buddy, to raise a stat |
| r | have the gift drawn again |
| x | send the buddy beside your prompt home |
| h | hatch the egg when it is ready |
| t | trade this buddy in for warmth, or for an egg (asks first) |
| p | prestige this buddy (asks first) |
| m | merge a legendary twin into this buddy (asks first) |
| a | show every buddy, or only yours |
| n | next buddy you have found |
| Esc | close |

The mouse works too. Click the buddy beside your prompt to pat it.

## Friendship

Each buddy hatches as a boy or a girl, at even odds, and stays that way. The sign stands beside its name in the dex, and the buddy knows it when it talks.

A buddy grows closer through work, pats and whispers, up to 150 points a day and level 10. At level 10 it can prestige: it moves up one rarity, and its friendship starts over at level 1. Its diary and memories stay. A legendary buddy has no rarity left to reach. A closer buddy makes eggs hatch sooner. Every type has a small perk while its buddy is with you, shown on the stats page. That of a shiny one is half as strong again. A shiny one also sees a rainbow aurora about every five minutes, and tells you so: pat the buddy or the aurora within 7 seconds, and one of your other buddies, picked by chance, grows 1 friendship point closer, while the shiny one gets much happier and brings gifts sooner. Switching buddies or restarting does not bring the next aurora any earlier. The first aurora of a day also warms your egg by 3. It needs the full-size buddy; the one-line buddy has no room for it. A shiny buddy also has lines of its own, and a dark rainbow ghost that steps out beside it under an aurora, after a pat or a commit, and while it dozes. The diary notes firsts and milestones by itself, and a buddy has a birthday each year on the day it hatched.

Now and then one of your other buddies, picked by chance, comes out and plays beside the one that is with you for 15 seconds, then goes back to bed. That takes no request, and needs the full-size buddy. You can also have your buddy ask one to play: if it says yes, it comes out.

## Talking

A buddy has its own time: when a turn ends, when something happens, and every few minutes while you are here. It then decides what to do: say or ask something, visit another buddy, give a gift if it has one, or keep quiet. After 5 minutes without a key, a whisper or a pat from you it leaves you alone until something happens. Its character comes from its stats, type and rarity. `/whisper <text>` talks to it, and it answers at the right end of the status line. In a small window the buddy is one line above the input, with its words beside it. Whispers and answers are not handed to the main conversation by the plugin.

The buddy with you knows who else you have found, and decides by itself when to go and talk to one: because you want something asked, or because it feels like it. It never asks you first, but while you are away it goes to nobody. The other buddy answers in its own character, from its own memory. Its words stand in blue after its name, and yours adds what it thinks. A visit takes three requests.

Memory works by talking. There are no commands for it:

- "remember that I like tea" makes a note. It keeps ten; a more important one takes the place of the least important.
- "make sure you remember ..." or "add ... to your forever memories" keeps your words for good, 20 at most. After something you just talked about, "keep that forever" works too: the buddy then puts it in its own words, and tells you what it kept. It never keeps anything for good unless you ask.
- "forget that I like tea" removes one. "forget everything" clears the notes. "forget everything, including the forever ones" clears all.
- "undo that", right after, brings back what was forgotten.

### What is sent to the model

Lines and answers come from Claude Haiku, the pictures of gifts from Claude Sonnet. Both use **your own Claude usage**. There is no daily limit. Remarks keep 5 minutes between them, except when you say its name or it has just hatched. A request can hold:

- the buddy's character, and what it remembers about you
- the end of Claude's last message, or your prompt if it calls the buddy by name, both without fenced code blocks. Names are often everyday words, so a prompt that holds the word with a capital letter counts too
- the time, the names of your other buddies, and its last few exchanges with you in this session
- for a whisper: what you wrote
- for the picture of a gift: only the gift's name

BuddyDex does not add commands, their output, files, or the project's name and folder. Text in those messages outside fenced code blocks can still mention them. Memories stay on your computer apart from those requests. Notes that look like passwords, contact details, paths, or health or money matters are not kept. What you ask it to remember for good is kept in your own words, unless it looks like a password or key.

BuddyDex makes no network requests of its own and runs no commands. Its save is kept on your computer.

## The window

For Codex, Gemini CLI, Cursor and others, BuddyDex runs in a terminal of its own. `npx github:itznao/buddydex` opens it. Type to whisper, press Tab for the dex and Ctrl+C to quit. Click the buddy to pat it. It needs about 40 columns and 20 rows; the dex likes 80 by 24.

| Command | What it does |
| --- | --- |
| `buddydex setup codex` | adds the hooks to `~/.codex/hooks.json`; `gemini` uses `~/.gemini/settings.json`, `cursor` uses `~/.cursor/hooks.json` |
| `buddydex remove codex` | takes them out again |
| `buddydex event turn` | reports by hand, for an agent without hooks: `turn`, `commit`, `testsFailed` or `testsPassed` |

Put `npx github:itznao/` in front, or after a setup use `node ~/.buddydex/buddydex.mjs`. The options for the window are `--calm`, `--silent`, `--south` and `--still`, which stops all animation.

Setup keeps your other hooks and settings, and saves the file as it was beside it, with `.before-buddydex` at the end. It also puts a copy of the program in `.buddydex` in your home folder, which the hooks run; run setup again after an update. The hooks start it with `node`, so the agent must find that; an app on a Mac may not when Node came from nvm.

Work done while the window is closed is added when it opens; commits that waited count as one. Codex and Cursor do not tell a hook whether a command failed, so there a commit or a passing test counts only when the output shows it.

In the window a buddy speaks in ready-made lines and makes no model calls. It keeps "make sure you remember ..." and "remember that ...", and forgets when you ask. Its save and backups are in `.buddydex/terminal`. When that is empty, it starts with the newest backup from Claude Code, or with your `/buddy`.

## Your save

Claude Code keeps the save in its own folder, and it stays there when you update or remove BuddyDex. After each finished turn BuddyDex also writes a copy to `.buddydex` in your home folder, one file for each day of the week. If the save is ever gone, the copy that was played longest is loaded at the next start.

The copies hold what your buddies remember, as plain text. When you ask a buddy to forget something, the old copies are deleted and a new one is written. What a traded buddy remembered can stay in a copy until that weekday comes around again. To move to another computer, take the `.buddydex` folder along before you hatch anything there. To start over for good, delete that folder as well.

## Fair play

The save is on your own computer, so nothing stops a person from editing it. The daily limit is there to keep the game fun, not to guard it.
