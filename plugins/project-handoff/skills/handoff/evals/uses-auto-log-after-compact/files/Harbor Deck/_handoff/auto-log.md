# auto-log.md
Written automatically by the handoff plugin after each reply: the user's messages word for word, files Claude created or edited, commands it ran and tool errors. Plain text from the session transcript, no AI, nothing sent anywhere. Common secret formats are replaced with [REDACTED], and text the user wraps in private tags is left out.
/handoff reads the entries below the last marker line, then adds a new marker.

### 01/12/2026 16:02 | session 1a2b3c4d
User (verbatim):
~~~~text
start the deck from the brief please
~~~~
- Created or overwrote: `slides_v1.md`

<!-- handoff: read by /handoff up to here --> Session 1, 01/12/2026 17:30

### 02/12/2026 10:15 | session 9f8e7d6c
User (verbatim):
~~~~text
Notes from my call with Lina (Harbor marketing) just now: "Use the Arabic headline «لنبنِ المستقبل معاً» on slide 1, with the English line as the subtitle. And the team photo on slide 6 must be the 2025 one."
Please make a v2 with that.
~~~~
- Created or overwrote: `slides_v2.md`
- Ran (Bash): `node export.js --pdf slides_v2.md`
- Tool error (Bash): Error: Montserrat Arabic glyphs missing, PDF not written

### 02/12/2026 10:40 | session 9f8e7d6c
- Command typed: `/compact`
