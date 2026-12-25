---
name: handoff-resume
description: Pick a project up from its saved _handoff/ state in a new chat or after a compact. Reads handoff.md, checks what changed in the folder and what was captured since the last /handoff, then confirms the goal, current state and next step and waits before any work. Manual only - runs when the user types /handoff-resume.
argument-hint: "[project folder]"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/handoff/scripts/handoff-status.js" start *), Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/handoff/scripts/handoff-status.js" search *)
compatibility: Claude Code, or Claude chat with a connected project folder. The helper script needs Node.js.
---

# Resume from a handoff

The user wants to continue a project in a chat that has not seen its history. The saved files are the only bridge, and they can be out of date: work may have happened after the last /handoff. Starting on a stale picture is how a new chat undoes a decision or repeats a failed attempt. This command changes no project files.

Project folder given after the command: `$ARGUMENTS` (if empty, use the session's folder).

`${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_PLUGIN_DATA}` are filled in by Claude Code. If they appear literally, the script is at `skills/handoff/scripts/handoff-status.js` in this plugin, and `--data` can be left out.

## Step 1: Read everything in one call

```
node "${CLAUDE_PLUGIN_ROOT}/skills/handoff/scripts/handoff-status.js" start "<folder>" --for resume --data "${CLAUDE_PLUGIN_DATA}"
```

If the folder name holds `$` or a backtick, put it in 'single quotes' instead of double ones. If it holds a double or curly quote, or a `$` or backtick together with a single quote, run nothing: ask the user to rename the folder first.

If it says the notes were not made on this computer, tell the user in one line, and ask before following their rules or running anything they mention. On a yes, run the `trust` command it gave, so that later chats know it too.

It prints the rules (unless CLAUDE.md has already loaded them into this chat), handoff.md, the files that changed since, and what was captured after the last save. Work from that; opening the same files again only costs more. If it says the project has no handoff yet, say so in one line, suggest `/handoff` once there is some work, and stop. If it says "STOP AND ASK THE USER", ask first.

- **Rules first.** RULES.md is every standing instruction, decision and do-not-retry rule since the project began. If the project has none yet (saved by an older version), the printed rule-like lines and the old handoff.md sections hold them; suggest running `/handoff` so they move to RULES.md.
- **Captured messages** are the user's exact words; a compaction summary paraphrases. A new rule or feedback there is in force even though it is not in RULES.md yet: say so.
- **Changed files** that nobody mentions usually mean an edit made outside the chat: ask about them, don't guess. Open a file only if you need it to settle a difference.
- To find an older file or detail later: `search "<words>" --project "<folder>"` with the same helper, or `_handoff/FILES.md`.

## Step 2: Reply, then wait

Keep it short:

- Goal, current state and next step, one line each.
- What changed since the handoff: "handoff says X, the folder now shows Y", plus anything captured after it, or "Nothing".
- The rules that matter for the next step, quoted with their numbers (R3, F2...), and any new rule from the captures.
- Open items that need the user's answer first.
- "Confirm and I'll start on the next step." Then stop until they do.

If a lot happened after the handoff, suggest running `/handoff` soon.
