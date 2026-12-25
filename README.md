# project-handoff

A Claude Code plugin that keeps your project's memory in files, so a long or new chat doesn't forget your rules.

[![The same request without and with project-handoff](docs/demo.webp)](https://issamhijjawi.com/project-handoff/)

**[▶ Watch the interactive story](https://issamhijjawi.com/project-handoff/)** (with sound, and 3 stops you can explore)

The same request in a new chat. Left, without the plugin, Claude may not know your rule. Right, with it, the rule is already there.

- **`/handoff`** saves the goal, current state, next step, every rule you set and what not to try again into a `_handoff/` folder.
- **`/handoff-resume`** picks the project up in a new chat.
- **`/handoff-search <words>`** searches the notes of all your projects.
- **Context warnings** at 55%, 65%, 75% and 90%, before Claude Code auto-compacts.
- **A plain-text log** of your own messages, in case you forget to save.

No extra AI calls. Nothing is sent anywhere. Node.js only, no other dependencies.

## Install

You need Node.js 18 or later (`node --version`) and Claude Code 2.1.334 or later (`claude --version`).

```
claude plugin marketplace add issam984/project-handoff-plugin
claude plugin install project-handoff@project-handoff --scope user
```

Restart Claude Code, open a chat in your project folder, and type `/handoff`.

Used day to day on Windows. The automated tests also pass on Linux and Mac.

## Commands

| Type | What it does |
|---|---|
| `/handoff` | Saves the project. Add text for the next chat's focus, or `skip` to leave out its one question. |
| `/handoff case-study on` or `off` | Also keeps images and exports for a case study, for this project. Off by default. |
| `/handoff-resume` | In a new chat: reads the notes, checks what changed, confirms the next step and waits. |
| `/handoff-search <words>` | Searches every project's notes. Add `--type feedback`, `decision`, `failure`, `prompt`, `file` or `convention`. |

[TIPS.md](TIPS.md) is a one-page guide for long projects.

## What it saves, and your privacy

Everything stays on your computer.

- **In your project, in `_handoff/`:** the notes and rules, a log of your messages word for word, the files Claude changed, commands that change something, tool errors, and Claude Code's compaction summaries.
- **In `.claude/project-handoff-data` in your home folder:** messages from projects that have no `_handoff/` folder yet, and the list of projects for search.
- **Your project's CLAUDE.md:** `/handoff` offers to add a line that loads your rules. It does so only if you say yes.

Common password and key formats are replaced with `[REDACTED]`, and text in `<private>...</private>` is not logged. No list of formats is complete, so keep passwords out of your chats, and don't share or commit `_handoff/` if it holds anything private.

The plugin runs small Node scripts when you send a message, after a reply, around a compaction, and when a chat starts or ends. The source is in `plugins/project-handoff/`.

## Uninstall

```
claude plugin uninstall project-handoff@project-handoff --keep-data
```

Your notes stay where they are. Delete the two folders above if you want them gone.

## Tests

```
node plugins/project-handoff/skills/handoff/scripts/test-hooks.js
```

## Licence

MIT, see [LICENSE](LICENSE).
