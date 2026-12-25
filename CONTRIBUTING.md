# Contributing

Bug reports, ideas and fixes are welcome.

## Before you start

- For a bug or an idea, open an issue with one of the templates.
- For anything larger than a small fix, open an issue first, so we can agree on it before you write code.
- For a security problem, follow [SECURITY.md](SECURITY.md) instead.

## Ground rules for changes

- Node.js only, with no other dependencies.
- No AI calls, no network requests, no telemetry.
- Rules and messages are saved word for word.
- Existing `_handoff/` folders from older versions must keep working.

## Making a change

1. Fork the repository and make a branch.
2. Add a test that fails without your change.
3. Run all tests with Node.js 18 or later:

   ```
   node plugins/project-handoff/skills/handoff/scripts/test-hooks.js
   ```

4. Add a line to [CHANGELOG.md](CHANGELOG.md).
5. Open a pull request. Say what changed, why, and which operating system you tested on.

The tests pass on Windows, Linux and Mac.

By contributing, you agree that your work is released under the [MIT licence](LICENSE).
