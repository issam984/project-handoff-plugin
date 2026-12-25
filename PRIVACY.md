# Privacy policy

project-handoff is a Claude Code plugin that runs on your computer. Its author receives nothing from it: no data, no usage statistics, no crash reports.

## What it saves, and why

It saves these so that a new or long chat can keep your project's rules and state.

- In your project, in `_handoff/`: the notes and rules, your messages word for word, the files Claude changed, commands that change something, tool errors, and Claude Code's compaction summaries.
- In `.claude/project-handoff-data` in your home folder: messages from projects that have no `_handoff/` folder yet, the list of your projects for search, and small bookkeeping files.
- In your project's `CLAUDE.md`: a line that loads your rules, only if you say yes.

## Where it goes

The files stay on your computer. The plugin makes no network requests and no AI calls of its own.

Claude Code reads the saved notes into your chats. That text is then handled like anything else in a chat, under Anthropic's privacy policy.

If you put a project folder in git, a cloud drive or a zip, its `_handoff/` folder goes with it unless you leave it out.

## How long it is kept

Until you delete it. Uninstalling the plugin does not delete your notes. Delete `_handoff/` in a project, and `.claude/project-handoff-data` in your home folder, to remove everything.

## Private text and passwords

Text between `<private>` and `</private>` is not logged, and common password and key formats are replaced with `[REDACTED]`. No list is complete, so keep passwords out of your chats.

## Questions and security reports

Open an issue on this repository. For a security problem, use **Report a vulnerability** on the **Security** tab.
