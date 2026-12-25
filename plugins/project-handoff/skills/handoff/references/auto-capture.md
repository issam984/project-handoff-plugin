# Using what the plugin captured

Read this in /handoff and /handoff-resume when the `start` output shows captured turns or compaction summaries. `start` already prints the unread part: every message that looks like a rule or feedback in full, the others shortened to their first line (open `_handoff/auto-log.md` if one of those matters).

## What is captured, and where

The plugin's hooks write plain text with no AI involved:

- `_handoff/auto-log.md`: after every reply, one entry per turn with the user's message word for word (cut after 20,000 characters, with a note), answers to Claude's question box, commands the user typed (such as `/compact`), files Claude created or edited, commands it ran that change something, and tool errors. Read-only commands such as `ls` or `grep` are left out.
- `_handoff/compacts/<date>_<trigger>_<session>.md`: Claude Code's own compaction summary, saved each time a conversation compacts. It is a summary written by Claude Code, so it paraphrases.

A line "Written by another Claude chat, not by the user" shows the start of a brief that one chat wrote for another. It is never the user's wording: don't quote it as a rule. The full text is in that chat's transcript.

These go straight into `_handoff/` only when the project already has that folder and its notes were made on this computer or the user said yes to them. Until then they wait in a holding folder (`.claude/project-handoff-data`); `start` reports them and `save` moves them in. A chat opened in the project keeps logging there, however deep in its folders Claude works. Messages waiting from a chat that was opened in a subfolder are only named: that folder may be a project of its own. Once the user says so, the `claim` command that `start` printed for it moves them in.

## Why it matters

After a compact, or when /handoff was skipped, the conversation you can see is not the whole story. The auto-log holds what the user actually wrote, including feedback they pasted hours ago, and the edits that really happened. Use it to fill what the conversation no longer shows.

## How to use it in a handoff

Read only the entries below the last line that starts with `<!-- handoff: read by /handoff`; everything above it is already in an earlier handoff.

- **User messages** are exact wording, so they count as `[verified]` evidence of what was said, not of what is true in the files. Quote feedback, standing instructions and decisions from them word for word: rules and decisions into RULES.md, feedback into PROCESS_LOG.md. Do not copy whole messages that are only task chatter.
- **Files created or edited** must each appear in FILES.md. Check them on disk before describing them.
- **Tool errors** are candidate rows for "What Failed + Why". Add one only when you can state the cause; give it a rule.
- **Compaction summaries** are useful for direction and decisions but paraphrase. Do not quote them as the user's words; take exact wording from the auto-log or mark the point `[assumed]`.
- Entries marked `(continued)` hold actions from a turn whose message was captured earlier.
- `[REDACTED]`, `[private]` and `[private text not logged]` stand for secrets and private text that were deliberately left out. Never try to recover them. `[left out: too much private text in this chat to check]` replaces a command, error, file name, summary or other chat's text in such a chat.

In the PROCESS_LOG.md entry, fill the line "Captured automatically since the last handoff" with the number of turns and the compaction summary file names you used. `finish` marks the log as read once every check passes, so the next handoff starts after this point.
