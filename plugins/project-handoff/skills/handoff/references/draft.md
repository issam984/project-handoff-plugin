@@ RULES
R | "<exact words the user or client wrote>" | <who>, <DD/MM/YYYY>, <chat / email / call>
D | <decision, with exact values> | <reason>
P | <name of a prompt worth reusing> | <where its full text is, usually this log entry>

@@ ENDED
<number of a rule that stopped applying, e.g. R2> | <why, or what replaced it>

@@ HANDOFF
## 01 The Goal
<only if it is new or changed; left out = the old text is kept>
## 02 Current State
<what works, what is half done, what is blocked; exact values; [verified] / [reported] / [assumed]>
## 04 Changes Made
- <file>: <what changed> -> <why> [verified] (by Claude / by user)
## 05 What Failed
| <what was tried> | <cause> | <wrong assumption> | <Do not retry / Retry only if ...> |
## 06 Next Step
<one concrete action, specific enough to start at once>
### Open Items
- [ ] <question, waiting on someone, or pending check; one line of about 20 words each; write the full list, old items that are still open included>

@@ FILES
<path> | <Master / Source / Script / Export / Reference> | <what it holds, and what made it> | <edit with> | <made by> | <Active / Superseded by x / Renamed to x / Deleted>

@@ LOG
### Conversation summary
<4 to 8 lines: what was asked, what was done, changes of direction and why>
### Notable exchanges (verbatim)
- User: "<exact words that set a direction>"
### Feedback received
| From | Date | Source | Feedback (verbatim) | Status | Action taken |
|---|---|---|---|---|---|
| <who> | <DD/MM/YYYY> | <chat / email / call> | "<exact words>" | <Done / Open / Rejected (reason)> | <what was done> |
### Key prompts (verbatim)
<label, then the full prompt in a code block, then what it produced>
### References used
- <link, source document or screenshot> | <used for>
