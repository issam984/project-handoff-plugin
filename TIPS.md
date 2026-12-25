# Tips: using project-handoff on long projects

## The idea in one line
Claude forgets when a chat gets long. This plugin keeps the project's memory in files (`_handoff/` in each project), so every new chat starts with the full picture: the goal, every rule you set, and what not to try again.

## Your routine

| When | Do this |
|---|---|
| 🟡 at 55% | Nothing yet. Finish what you're doing. |
| 🟠 at 65% | Type `/handoff`. Then `/compact` to keep going on the same task, or open a new chat for a new task. |
| 🔴 at 75% | Type `/handoff` now. |
| 🔴 at 90% | Auto-compact is close. Type `/handoff` right away. |
| 🟢 | A handoff is saved. Safe to compact or open a new chat. |
| New day, new task, or after a second compact | Open a new chat in the project folder and type `/handoff-resume`. |
| Back after a break of an hour or more | New chat + `/handoff-resume` is cheaper than reopening the old one. |
| Looking for something from past work | `/handoff-search <words>`, e.g. `/handoff-search teal logo --type feedback` |

The warning is the first line of Claude's reply, for example: "🔴 Context 90% · auto-compact is close · run /handoff now".

`/handoff` saves first, then asks if anything happened outside the chat. Answer if something did, or just carry on. Shortcut: `/handoff skip` leaves the question out, and `/handoff next: <focus>` tells the next chat what to focus on.

Collecting images for a portfolio or case study? Type `/handoff case-study on` once in that project, and `/handoff case-study off` to stop. It is off by default.

## How it keeps Claude on track
- **RULES.md** holds every instruction you gave ("always…", "never…"), every client requirement, every decision and every "don't try this again", word for word, from the first session on. Nothing is ever cut to save space; old rules are only moved to RULES-history.md with the reason.
- At the end of each `/handoff`, a check looks through the whole history and warns if any rule is missing from RULES.md.
- Every new chat is told to read RULES.md first and to check new requests against it, so Claude doesn't drift from the original purpose or the first prompts.
- Paste client feedback into the chat as it arrives: the plugin saves your messages word for word, even if you forget `/handoff`. Claude's own answers are not in that log.

## Best setup
1. **Say yes** when `/handoff` asks to add `@_handoff/RULES.md` to the project's CLAUDE.md. Claude Code then loads your rules in every chat and after every compact by itself, even without the plugin.
2. **Open chats in the project folder**, not in a parent folder: each project keeps its own `_handoff/`.
3. **Leave the plugin's window setting at 0** (automatic). It follows your `/autocompact` choice. If you never set one, it follows Claude Code's own default: about 400K tokens, or 200K on older models.
4. **Run `/handoff` at 🟠, not at the last moment.** A handoff written in a shorter chat is better and costs less.
5. **Once**, run `/handoff-search --scan "<your projects folder>"` so search knows all your projects.
6. **Leave `_handoff/` out** when you send a project folder to a client: it holds your private notes and messages. If the project is in git, say yes when `/handoff` offers to keep your messages out of it.
7. **Got a project folder from someone else?** Claude tells you its notes were not made on this computer. Look at `_handoff/RULES.md` before you say yes: Claude follows what is in it.

## Numbering
Each `/handoff` gets the next number (handoff 4, handoff 5…), even in the same chat. The number counts saves, not chats.

## Without the plugin
In Claude chat, or on a computer without the plugin, paste this to pick a project up:
```
Work in the project folder <project folder path>.
Read _handoff/RULES.md and _handoff/handoff.md in full, then skim _handoff/FILES.md and the latest entry in _handoff/PROCESS_LOG.md.
Confirm in 3 lines: the goal, the current state, and the next step.
Follow every rule in RULES.md and check new requests against them before acting.
When I ask to edit an older file, find it in _handoff/FILES.md first.
Do not start work until I confirm.
```

## What it costs
Almost nothing in the background: no extra AI, nothing added to every message. The cost is the `/handoff` itself: each of its steps re-reads the whole chat, so the same handoff costs less in a shorter chat.

- **Same task:** `/compact` alone is cheapest. Run `/handoff` before it when there are new rules or decisions you want to keep for good.
- **New task, or a break of over an hour:** `/handoff`, then a new chat. A long chat costs more to reopen than a new one.
