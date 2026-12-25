---
name: handoff
description: Save this project's state to its _handoff/ folder before compacting or moving to a new chat, so a fresh session loses nothing. Keeps RULES.md (every standing instruction, decision and do-not-retry rule, word for word, never trimmed), handoff.md (snapshot of now), FILES.md (index of every file), PROCESS_LOG.md (full history with feedback and prompts word for word) and, if turned on with /handoff case-study on, images for a case study, using what the plugin captured automatically since the last handoff. Manual only - runs when the user types /handoff.
argument-hint: "[next focus, \"skip\", what happened outside the chat, or \"case-study on/off\"]"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/scripts/handoff-status.js" start *), Bash(node "${CLAUDE_SKILL_DIR}/scripts/handoff-status.js" save *), Bash(node "${CLAUDE_SKILL_DIR}/scripts/handoff-status.js" case-study *), Bash(node "${CLAUDE_SKILL_DIR}/scripts/handoff-status.js" search *)
compatibility: Claude Code, or Claude chat with a connected project folder. The helper script needs Node.js.
---

# Project Handoff

Run this only when the user typed `/handoff`. Uninvited, suggest it instead: "Type /handoff to save the project state first."

Text the user typed after /handoff: `$ARGUMENTS`

After a compact or in a new chat, Claude remembers nothing except what is saved here. Write for a capable reader who has never seen this conversation: they must be able to continue without asking the user to re-explain, keep every rule since the project began, and never repeat a failed attempt.

**Every extra step re-sends the whole conversation, which is most of what a handoff costs. The whole job is two steps and a short reply.** Don't read the `_handoff/` files or the reference files, don't check things you already know, and don't narrate between steps.

`${CLAUDE_SKILL_DIR}` and `${CLAUDE_PLUGIN_DATA}` are filled in by Claude Code. If they appear literally, use this skill's folder and leave out `--data`.

If a folder name holds `$` or a backtick, put it in 'single quotes' in every command below. If it holds a double or curly quote, or a `$` or backtick together with a single quote, run nothing: ask the user to rename the folder first.

If a folder name or a text in a command holds `$`, a backtick or `"`, put that argument in 'single quotes' instead of double ones; otherwise the shell changes it.

## Only switching the case study

If the text after /handoff is exactly `case-study on` or `case-study off` (any letter case, a space instead of the hyphen is fine), this is not a handoff. Run only this, tell the user the result in one line, and stop:

```
node "${CLAUDE_SKILL_DIR}/scripts/handoff-status.js" case-study "<session folder>" <on or off>
```

With any other words in it, the text is a normal next focus: go on with Step 1.

## Step 1: Start

```
node "${CLAUDE_SKILL_DIR}/scripts/handoff-status.js" start "<session folder>" --session "${CLAUDE_SESSION_ID}" --case-study "${user_config.case_study}" --data "${CLAUDE_PLUGIN_DATA}"
```

It prints only what this chat may not know: warnings, the last saved state, changed and new files, messages that sound like unsaved rules, what was captured outside this chat's view, and the form for your draft.

**If it says "STOP AND ASK THE USER"**, or the project folder is otherwise uncertain, ask before writing: name the folder you recommend and why. A handoff in the wrong project is worse than none.

## Step 2: Write the draft and save it, in one message

Send both calls in the same message, the draft first:

1. Write the draft with the file-writing tool to the path `start` gave.
2. Run:
```
node "${CLAUDE_SKILL_DIR}/scripts/handoff-status.js" save "<project folder>" --handoff <n> --session "${CLAUDE_SESSION_ID}" --data "${CLAUDE_PLUGIN_DATA}"
```

`<n>` is the number `start` gave. `save` makes every file from the draft: it numbers the rules, adds dates and headers, updates FILES.md, copies changes, decisions and failures into the log, and keeps the old handoff.md in `history/`. So write each fact once. It writes nothing if something is wrong: fix the draft and run it again. Add `--confirmed` only after the user has confirmed a folder it asked about.

What belongs in the draft:

- **RULES: the plugin's main promise.** Go through the conversation, and the messages `start` printed, for everything that keeps applying: "always", "never", "from now on", but also everyday wording such as "dates should be like...", "put EUR before the number", "that shop is closed". Client requirements, changed facts and decisions count too. Quote R rules word for word with who and when. If a rule changed, add the new one and list the old number under ENDED. A closed one-off request is not a rule. When unsure, save it. The list `start` prints is only a word search: work from the conversation and use the list as a double check.
- **HANDOFF: only what is true now**, about 700 words, with exact values (names, paths, pages, hex, fonts), never "the darker teal". Mark `[verified]` = checked in the file or output, `[reported]` = the user said so, `[assumed]` = inferred. Every failure needs its cause and "Do not retry" or "Retry only if ...". The Next Step serves the next focus if the user gave one. If `start` says another chat saved last, keep what it left that is still true or open.
- **FILES**: a line for each new file, or one for a new folder. Changed files need one only if their description or status changed; `=` keeps a cell.
- **LOG**: what the other parts don't say. Feedback word for word with its source, and reusable prompts in full.

Record, don't repair: a handoff changes no project files. If what the user reports and what the file shows disagree, write both and make it an open item. Dates are DD/MM/YYYY.

## Step 3: Reply

If `save` listed a wording you changed, an unsaved rule that still applies, or an open item that is not done, fix that first: a wrong wording directly in its RULES.md row, the rest with `--amend` (below). Then reply with only:

- "Handoff <n> saved", the project name and folder, and how many rules were added or moved;
- the next step in one line;
- "Safe to compact now. To continue in a new chat, open it in this project folder and type `/handoff-resume`."
- one question, unless the text after /handoff already answers it or says "skip": "Did anything happen outside this chat that I should add, such as your own edits or client feedback? If not, you're done."
- only if `save` says CLAUDE.md does not load RULES.md, and the user has not said no before: "Add one line to the project's CLAUDE.md so Claude Code loads the rules in every chat?" On a yes, run `load-rules "<project folder>"` with the same helper;
- only if `save` says RULES.md is long: the rows it asks you to name, with one question: "These only concern finished work. Move them to the history?" Move them only on a clear yes; when unsure whether a rule still applies, leave it out of the list;
- only if `save` says the project is in git: "Your exact messages are in _handoff/auto-log.md. Keep that log out of git?" On a yes, run the `private-log` command it gave.

Call it "handoff <n>", never "a new session". Don't paste a resume prompt.

## Adding something after saving

When the user answers the question, or a rule was missed: write a small draft with only the parts that apply (`@@ RULES`, `@@ ENDED`, `@@ FILES`, `@@ LOG`, or changed sections under `@@ HANDOFF`) and run the `save` command with `--amend`, both in one message. It adds to the same handoff. If another chat has saved since, only rules, files and log can be added; for anything else run `start` again and make a new handoff.

## Special cases

- **Case study ON** in the `start` output: add to the question "or images and exports to keep for the case study". For each one run `snapshot "<project folder>" <n> "<source file>" <slug>_s<nn>_<before|after|process|final>_<topic>.<ext>` and add its row to `_handoff/case-study/ASSETS.md` (form in `references/templates.md`, section 4). When OFF, never mention snapshots or the case study.
- **No RULES.md yet** (saved by an older version): `start` prints the old rules, decisions and conventions. Put every one that still applies under RULES, with its session as a last field, e.g. `| S1`.
- **Handoff files directly in the project folder** (older layout): offer to move them into `_handoff/`; move only on a yes.
- **This chat ran in another folder** than the project: first run `claim "<project folder>" --from "<that folder>" --data "${CLAUDE_PLUGIN_DATA}"`.
- **`start` names messages waiting in folders inside this one**: they may be other projects. Don't take them in by yourself. Ask the user; for a folder that belongs to this project run the `claim` command that `start` printed for it, exactly as printed, with the same helper and `--data "${CLAUDE_PLUGIN_DATA}"` added at the end.
- **`start` says the notes were not made on this computer**: tell the user, and ask before following their rules or running anything they mention. On a yes, run the `trust` command it gave. Until then `save` refuses, and `--confirmed` doesn't change that.
- **`save` says a line may hold a password**: a real one becomes [REDACTED] in the draft. Ordinary text (a rule about passwords, a design token) stays as it is: run `save` again with `--not-secret`. Not sure: ask the user.
- **An older detail is needed**: `search "<words>" --project "<project folder>"`, not the whole log.
- **No Node.js or no helper**: write the files by hand from `references/templates.md`. **No folder at all**: give the files in the chat.
