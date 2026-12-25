# Security policy

## Supported versions

Only the latest release gets security fixes.

## Reporting a problem

Please don't open a public issue for a security problem.

Use **Report a vulnerability** on this repository's **Security** tab. That report is private: only the maintainer sees it.

Include:

- the plugin version, your operating system, and your Node.js and Claude Code versions;
- the steps to reproduce it, with made-up sample files;
- what you expected, and what happened.

Don't include real passwords, keys, or the contents of your own `_handoff/` folder.

This is a one-person project. Reports are answered on a best-effort basis.

## What matters most here

The plugin reads notes from project folders, writes a log of your messages, and runs small Node.js scripts on your computer. Reports about these are especially welcome:

- text from someone else's notes being treated as instructions;
- private text or passwords ending up in the log;
- files read or written outside the project and the plugin's data folder;
- commands the plugin suggests that could run something unintended.

Hiding of passwords and keys matches common formats only. It is a safety net, not a guarantee.
