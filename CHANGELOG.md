# Changelog

## 1.0.6

Changed the made-up sample texts in the tests. No change in how it works.

## 1.0.5

Tidied comments and notes. No change in how it works.

## 1.0.4

- On a Mac, a temporary folder is now recognised, so `/handoff` asks before saving there.
- Checking for private text does far less work.

## 1.0.3

- A `_handoff/` that links outside the project is no longer used: nothing is read or written through it, and it cannot be approved. This replaces what 1.0.1 and 1.0.2 say about such links. A link that stays inside the project still works.

## 1.0.2

Safety fix.

- For a `_handoff/` that links outside the project, the question names where it goes, and the yes counts for that place only.

## 1.0.1

Safety fixes.

- A `_handoff/` that links outside the project is used only after a yes for the place it goes, and is asked about again if it changes.
- A yes applies to the folder you were asked about, not to a project above it.
- Private text is hidden before long commands and errors are cut.
- Known limit: on Windows, `/handoff` can't yet save a second time through an approved link.

## 1.0.0

First public release.
