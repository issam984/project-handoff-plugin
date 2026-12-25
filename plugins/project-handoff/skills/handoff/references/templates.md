# Handoff file templates

`save` makes these files from one draft (`references/draft.md`), so /handoff does not need this page. Use it for ASSETS.md (section 4), to correct a file by hand, or to write a handoff without the helper. It holds the template and the rules for each file. Keep the headings and table columns exactly as shown: the helper script and the next session look for them.

Contents: 1. handoff.md · 2. FILES.md · 3. PROCESS_LOG.md entry · 4. case-study/ASSETS.md · 5. RULES.md and RULES-history.md

## 1. handoff.md (overwrite; `start --archive` has already kept the old copy)

Read first after every compact, so keep it under about 700 words and only what is still in force. Rules do not go here: they live in RULES.md, which has no word limit, so nothing has to be cut to make room. Closed items and settled history go to PROCESS_LOG.md; long file lists go to FILES.md. Short fragments are fine when they keep the facts intact.

```markdown
# handoff.md
Project: <name>   |   Slug: <slug>   |   Folder: <full path of the project folder>
Session: <n>   |   Date: <DD/MM/YYYY HH:MM>
Transcript: claude --resume <Claude session ID>   (Claude Code keeps it about 30 days)
Read this file first. Use _handoff/FILES.md to find any older file. Open _handoff/PROCESS_LOG.md only if more history is needed.

## 01 The Goal
<What the project must deliver, for whom, and what "done" looks like. 2 to 4 lines.>
Constraints: <deadline, format, language (EN/AR), brand rules, client AI policy, page count, print/digital specs>

## 02 Current State
<Where things stand now. What works, what is half done, what is blocked.>
Progress: <e.g. Sections 1 to 4 laid out, 5 in progress, 6 to 8 not started>

## 03 Active Files (this session only; full list in FILES.md)
| File | Path | Version / last change | Role |
|---|---|---|---|
| <name> | <path relative to project folder> | <v / date> | <master / source / script / export> |

## 04 Changes Made (this session)
- <file>: <what changed> -> <why> [verified/reported/assumed] (by Claude / by user manually)

## 05 What Failed + Why
| Attempt | Why it failed | Wrong assumption | Rule going forward |
|---|---|---|---|
| <what was tried> | <cause> | <belief that turned out false> | Do not retry / Retry only if <condition> |

## 06 Next Step
<One concrete action, specific enough to start immediately.>

---
### Open Items
- [ ] <unresolved feedback, questions waiting on client/PM, pending checks>

### Rules in force
All of them, word for word, are in _handoff/RULES.md: read it in full before any work.
Most relevant to the next step: <R-numbers with a few words each, e.g. R3 never show the 2023 revenue chart; D2 navy master>
```

Handoffs written by the first versions have "Key Decisions", "Working Conventions" and "Key Prompts" sections here instead. When you meet one, move every rule, decision and prompt from them into RULES.md word for word (section 5), then replace the three sections with "Rules in force" as above.

The Next Step is one action someone could start immediately; everything else goes to Open Items. If the user gave a next focus after /handoff, the Next Step serves it.

## 2. FILES.md (update in place, rows never removed)

The point of this file is that any file from any session can be found and edited again without searching the chat history. Keep one row per file across all sessions: add new files, update the rows of files that changed, and never remove a row. A renamed, moved or deleted file keeps its row with the change in Status, because older log entries and messages still refer to it by its old name.

```markdown
# FILES.md
Project: <name>   |   Last updated: Session <n>, <DD/MM/YYYY>

| File | Path (relative to project folder) | Type | What it is / what it contains | Edit with | Made or changed by | First session | Last changed (session, date) | Status |
|---|---|---|---|---|---|---|---|---|
| <name> | <path> | Master / Source / Script / Export / Reference | <content, pages, sections> | InDesign / Illustrator / Word / script <name> / Claude | Claude / User | <n> | <n>, <date> | Active / Superseded by <file> / Renamed to <file> / Moved to <path> / Deleted |
```

- Every file the status output lists under "Not in FILES.md yet" gets a row, unless it is clearly not part of the project (then say so in your reply).
- A file the project uses that lives outside the project folder (an InDesign master on a server, a brand guide in Downloads) gets a row with its full path, or "outside the project folder, path unknown" plus an Open Item to ask for it.
- A status change without an edit (superseded, renamed, deleted) keeps the file's own "Last changed" date and puts the session of the change in the Status cell, e.g. "Superseded by slides_v2.md (Session 2)".
- For every export, name the master file and the script or prompt that produced it, so it can be regenerated after edits.
- For every script, say what it does and what it must be run on.
- Versions (`_v1`, `_v2`): one row per version, older ones marked "Superseded by <file>".
- Renames: keep the old row marked "Renamed to <new name>" and add a row for the new name.

## 3. PROCESS_LOG.md entry (write to `_handoff/.new-session.md`, then `append-log`)

The helper appends the entry after the earlier sessions and refuses a wrong session number, so the history is never rewritten. Write the entry with the file-editing tool, not with shell commands such as `echo >>`: entries are full of quotes, pipes and backticks that break shell quoting. Start the file with the `## Session` line.

~~~~markdown
## Session <n> | <DD/MM/YYYY HH:MM>
Claude session: <Claude session ID>
User confirmed manual edits and outside feedback: Yes / Not confirmed by user
Captured automatically since the last handoff: <n turns from auto-log.md; compaction summaries: file names> / None

### Process followed
1. <step taken, in order, including tools and scripts used>

### Conversation summary
<What was discussed and asked, in 4 to 8 lines. Include direction changes and why.>

### Notable exchanges (verbatim)
- User: "<exact instruction or decision>"
- Claude: "<exact key answer, only if it set a direction>"

### Edits log
| # | File | Location (page/section/line) | Change | Reason | By |
|---|---|---|---|---|---|
| | | | | | Claude / User (manual) |

### Feedback received
| From | Date | Source | Feedback (verbatim) | Status | Action taken |
|---|---|---|---|---|---|
| Client / PM / Lead / Self | | Chat / Email / Teams / PDF / Call | "<exact words>" | Done / Open / Rejected (reason) | |

### Key prompts (verbatim)
#### <label>
```
<full prompt text>
```
Result: <what it produced, what was good or bad, version number if revised>

### References used
| Item | Type | Location or link | Used for |
|---|---|---|---|
| <name> | Screenshot / Image / Link / Source doc / Brand guide | <path or URL> | |

### Decisions
- <decision> | <reason>

### Failed attempts
- <attempt> | <why> | <rule>

### Reusable assets created
<Scripts, prompts, styles, templates, snippets worth reusing on other projects.>

### Case study snapshots this session (only when the case study is on; otherwise leave this section out)
See _handoff/case-study/ASSETS.md, Session <n> (<count> files)
~~~~

## 4. case-study/ASSETS.md (append)

Claude can only save images that exist as files; it cannot capture the user's screen, so anything else has to come from the user in Step 1. Only used when `start` says "Case study: ON". Name copies `<slug>_s<nn>_<before|after|process|final>_<topic>.<ext>` (e.g. `dff2_s03_after_chart-styles.png`); give before/after pairs the same topic so they sort together. The `snapshot` command skips exact duplicates and files over about 50 MB: reference those by path in ASSETS.md and FILES.md instead.

```markdown
---
## Session <n> | <DD/MM/YYYY>
| File | What it shows | Problem it solved | Tool or method | Time saved / result | Share status |
|---|---|---|---|---|---|
| <file name> | | | InDesign / JSX script / Claude / Illustrator | <e.g. 3 hours to 10 min> | Cleared / Needs anonymizing / Internal only |
```

Share status: default to **Internal only** unless the user says otherwise. Anything showing client names, logos, data or unpublished content is at least **Needs anonymizing**. If the client does not allow AI use or showcasing, mark it **Internal only** and note the reason.

## 5. RULES.md and RULES-history.md (update in place; nothing is ever deleted)

RULES.md is the project's permanent memory of what must keep being followed. It is read in full at the start of every /handoff, every /handoff-resume and, once the project's CLAUDE.md holds the line `@_handoff/RULES.md`, by Claude Code itself in every session and after every compact. So it holds only what is in force, word for word, and stays free of narrative.

```markdown
# RULES.md
Project: <name>   |   Last updated: Session <n>, <DD/MM/YYYY>
Everything here is in force: follow it, and check new requests against it before acting. Rules that no longer apply are in RULES-history.md.

## Standing instructions
| # | Rule (word for word) | Who, when, where | Since |
|---|---|---|---|
| R1 | "<exact words>" | <Client / PM / user>, <DD/MM/YYYY>, <chat / email / Teams / call> | S<n> |

## Decisions
| # | Decision | Reason | Since |
|---|---|---|---|
| D1 | <decision, with exact values> | <why> | S<n> |

## Failure rules (do not retry)
| # | What failed | Rule | Since |
|---|---|---|---|
| F1 | <attempt> | Do not retry / Retry only if <condition> | S<n> |

## Key prompts
| # | Label | Where the full text is | Since |
|---|---|---|---|
| P1 | <label> | PROCESS_LOG.md Session <n>, "<prompt label>" | S<n> |
```

- **What goes in**: every "always", "never", "make sure", "from now on" instruction and every client requirement that keeps applying, quoted exactly; every decision still in force; every do-not-retry rule; every prompt worth reusing. Closed one-off requests (a typo to fix) do not go in; they stay in PROCESS_LOG.md.
- **Numbers never change and are never reused**, so handoff.md and messages can refer to R3 or F2 safely.
- **When a rule stops applying or is replaced**, move its row to RULES-history.md with the date, who changed it and what replaced it, and add the new rule with a new number. Never just delete a row.
- **When two rules conflict**, keep both, mark the conflict in handoff.md Open Items, and ask the user which one wins.
- The `finish` check warns about any rule-like line in the history (every session, not only the latest) that is in neither file. Add it, or move it to RULES-history.md if it no longer applies.

RULES-history.md (append; not loaded every session):

```markdown
# RULES-history.md
| # | Rule or decision (word for word) | Who, when, where | Since | Ended | Why / replaced by |
|---|---|---|---|---|---|
| R2 | "<exact words>" | <who, date, source> | S1 | S4, <DD/MM/YYYY> | <reason>; replaced by R9 |
```
