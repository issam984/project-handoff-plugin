#!/usr/bin/env node
// Tests for the short way through a handoff (start, save, load-rules), on temporary folders only.
// Run by test-hooks.js, or on its own:  node test-save.js
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const TOOL = path.join(__dirname, "handoff-status.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-save-test-"));
const DATA = path.join(tmp, "data");
const env = { ...process.env, HANDOFF_DATA_DIR: DATA };
delete env.CLAUDE_PLUGIN_DATA;
delete env.CLAUDE_PLUGIN_OPTION_CASE_STUDY;
let failures = 0, count = 0;
function check(name, cond, detail) {
  count++;
  if (cond) console.log(`  pass  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}\n        ${String(detail).slice(0, 1200)}`); }
}
let cwd = tmp;
function tool(...args) {
  const r = spawnSync(process.execPath, [TOOL, ...args], { encoding: "utf8", env, cwd });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const w = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
const rd = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } };
const turn = (time, sid, text, extra = "") => `\n### ${time} | session ${sid}\nUser (verbatim):\n~~~~text\n${text}\n~~~~\n${extra}`;
const SID = "abcd1234-0000-1111-2222-333344445555";

console.log("save and start tests\n");

// ---- the project's first handoff --------------------------------------------------------------
const proj = path.join(tmp, "Harbor Deck");
const h = path.join(proj, "_handoff");
const draft = path.join(h, ".handoff-draft.md"); // the name used when the chat's ID is not known; save still accepts it
const all = () => Object.fromEntries(["RULES.md", "RULES-history.md", "handoff.md", "FILES.md", "PROCESS_LOG.md", "auto-log.md"].map((f) => [f, rd(path.join(h, f))]));
w(path.join(proj, "slides_v1.md"), "slides");
w(path.join(proj, "exports", "deck.pdf"), "pdf");
w(path.join(DATA, "pending", "s1", "meta.json"), JSON.stringify({ sessionId: SID, cwd: proj, created: Date.now() }));
w(path.join(DATA, "pending", "s1", "auto-log.md"), "# auto-log.md\nx\n" +
  turn("01/12/2026 09:00", "abcd1234", "lina says every slide should have the page number at the bottom right. now fix slide 2") +
  turn("01/12/2026 09:05", "abcd1234", "ok looks fine | next one"));

let r = tool("start", proj, "--session", SID);
check("S1 first start: says it is handoff 1 and gives the draft form and where to write it",
  /This is handoff 1, the project's first|This is handoff 1.*first/.test(r.out) && r.out.includes(path.join(h, ".handoff-draft-abcd1234.md")) && /@@ HANDOFF/.test(r.out) && r.code === 0, r.out);
check("S2 start lists a rule-like message that is not saved yet, also while it waits outside the project",
  /sound like a rule and are not in RULES\.md \(1\)/.test(r.out) && /page number at the bottom right/.test(r.out), r.out);
check("S3 start does not repeat messages this chat still shows", /2 turn\(s\), all still visible in this chat/.test(r.out) && !/ok looks fine/.test(r.out), r.out);
r = tool("start", proj, "--session", "ffff0000-1");
check("S4 ... but prints them for another chat", /ok looks fine/.test(r.out), r.out);

r = tool("save", proj, "--session", SID);
check("S5 save without a draft writes nothing", r.code === 1 && /There is no draft/.test(r.out) && !fs.existsSync(path.join(h, "handoff.md")), r.out);
const first = `@@ RULES
R | "every slide should have the page number at the bottom right" | Lina, 01/12/2026, chat
D | Use navy #14213D for titles | client brand guide

@@ HANDOFF
## 01 The Goal
Investor deck, 12 slides.
## 02 Current State
Slides 1 to 6 done [verified].
## 04 Changes Made
- slides_v1.md: built slides 1-6 -> brief [verified] (by Claude)
- exports/deck.pdf: exported
## 05 What Failed
| PDF export with export.js | fonts not embedded | fonts were installed | Retry only if Montserrat is installed system-wide |
## 06 Next Step
Build slide 7.
### Open Items
- [ ] Logo from the client

@@ FILES
slides_v1.md | Master | slides 1-6 | Claude | Claude | Active
exports/ | Export | PDFs made by export.js from slides_v1.md | export.js | Claude | Active

@@ LOG
### Conversation summary
Built the first six slides.
### Notable exchanges (verbatim)
- User: "<exact words that set a direction>"
### Feedback received
| From | Date | Source | Feedback (verbatim) | Status | Action taken |
|---|---|---|---|---|---|
| Lina | 01/12/2026 | chat | "every slide should have the page number" | Done | slides_v1.md |
### Key prompts (verbatim)
### References used
- <link> | <used for>
`;
w(draft, first);
r = tool("save", proj, "--session", SID);
check("S6 a doubtful folder (here: a temporary one) blocks save until the user confirms it, and nothing is written",
  r.code === 1 && /temporary or app-made folder/.test(r.out) && /--confirmed/.test(r.out) && !fs.existsSync(path.join(h, "handoff.md")) && fs.existsSync(draft), r.out);
r = tool("save", proj, "--session", SID, "--confirmed");
let a = all();
check("S7 the first save makes every file from one draft", r.code === 0 && /SAVED handoff 1 for Harbor Deck/.test(r.out) && a["RULES.md"] && a["handoff.md"] && a["FILES.md"] && a["PROCESS_LOG.md"], r.out);
check("S8 rules get numbers and the session", /^\| R1 \| "every slide should have the page number at the bottom right" \| Lina, 01\/12\/2026, chat \| S1 \|$/m.test(a["RULES.md"]) && /^\| D1 \| Use navy #14213D for titles \| client brand guide \| S1 \|$/m.test(a["RULES.md"]), a["RULES.md"]);
check("S9 a failure becomes a do-not-retry rule by itself", /^\| F1 \| PDF export with export\.js \(fonts not embedded\) \| Retry only if Montserrat is installed system-wide \| S1 \|$/m.test(a["RULES.md"]), a["RULES.md"]);
check("S10 handoff.md has the header, all six sections, open items and the way to resume",
  /Project: Harbor Deck {3}\| {3}Slug: harbor/.test(a["handoff.md"]) && a["handoff.md"].includes(`claude --resume ${SID}`) && /^Session: 1 /m.test(a["handoff.md"]) &&
  ["01 The Goal", "02 Current State", "03 Active Files", "04 Changes Made", "05 What Failed", "06 Next Step"].every((s) => a["handoff.md"].includes("## " + s)) && /- \[ \] Logo from the client/.test(a["handoff.md"]), a["handoff.md"]);
check("S11 a change without a tag is marked [assumed], not refused", /exports\/deck\.pdf: exported \[assumed\]/.test(a["handoff.md"]) && /1 change\(s\) had no tag/.test(r.out), r.out);
check("S12 FILES.md rows get name, session and date", /^\| slides_v1\.md \| slides_v1\.md \| Master \| slides 1-6 \| Claude \| Claude \| 1 \| 1, \d\d\/\d\d\/\d{4} \| Active \|$/m.test(a["FILES.md"]) && !/no row in FILES/.test(r.out), a["FILES.md"] + r.out);
check("S13 the log gets its header, the edits, decisions and failures, and no empty or hint lines",
  /^---\n## Session 1 \| /.test(a["PROCESS_LOG.md"]) && /### Edits log/.test(a["PROCESS_LOG.md"]) && /### Decisions\n- Use navy/.test(a["PROCESS_LOG.md"]) && /### Failed attempts\n- PDF export with export\.js \| fonts not embedded \| Retry only if/.test(a["PROCESS_LOG.md"]) &&
  !/Key prompts|References used|Notable exchanges|</.test(a["PROCESS_LOG.md"]), a["PROCESS_LOG.md"]);
check("S14 waiting captures were moved in and marked as read; the draft is gone", /every slide should|page number at the bottom right/.test(a["auto-log.md"]) && /read by \/handoff up to here/.test(a["auto-log.md"]) && !fs.existsSync(path.join(DATA, "pending", "s1")) && !fs.existsSync(draft), a["auto-log.md"]);
check("S15 the reply is told to ask about CLAUDE.md", /load-rules/.test(r.out), r.out);
r = tool("verify", proj);
check("S16 the older checks accept the result", r.code === 0 && /\nOK\s*$/.test(r.out) && !/Warning: not in RULES/.test(r.out), r.out);
r = tool("load-rules", proj); tool("load-rules", proj);
check("S17 load-rules adds the line once", rd(path.join(proj, "CLAUDE.md")).match(/@_handoff\/RULES\.md/g).length === 1, r.out);

// ---- the second handoff, after a compact in the same chat -----------------------------------------
const past = new Date(Date.now() - 3600e3);
for (const f of ["handoff.md", "RULES.md", "FILES.md", "PROCESS_LOG.md"]) fs.utimesSync(path.join(h, f), past, past);
fs.utimesSync(path.join(proj, "exports", "deck.pdf"), new Date(past - 1000), new Date(past - 1000));
fs.utimesSync(path.join(proj, "CLAUDE.md"), new Date(past - 1000), new Date(past - 1000));
w(path.join(proj, "slides_v1.md"), "slides changed");
w(path.join(proj, "notes.txt"), "n");
fs.appendFileSync(path.join(h, "auto-log.md"), turn("02/12/2026 09:00", "abcd1234", "before the compact: titles should be in sentence case") + turn("02/12/2026 11:00", "abcd1234", "after the compact, move on") + turn("02/12/2026 11:30", "eeee9999", "from another chat: use teal instead of green"));
w(path.join(h, "compacts", "2026-12-02_100000_manual_abcd1234.md"), "# Compaction summary\n---\nMINE\n");
w(path.join(h, "compacts", "2026-12-02_113500_auto_eeee9999.md"), "# Compaction summary\n---\nOTHER CHAT SUMMARY\n");
cwd = proj; r = tool("start", proj, "--session", SID); cwd = tmp;
check("S18 turns from before the compact and from other chats are printed, the visible one is not",
  /titles should be in sentence case/.test(r.out) && /use teal instead of green/.test(r.out) && !/after the compact, move on/.test(r.out) && /2 turn\(s\) \(1 more are still visible/.test(r.out), r.out);
check("S19 this chat's own compaction summary is left out, another chat's is shown", !/MINE/.test(r.out) && /OTHER CHAT SUMMARY/.test(r.out), r.out);
check("S20 rules already loaded by CLAUDE.md are not printed in full", /already in this chat through CLAUDE\.md/.test(r.out) && !/# RULES\.md/.test(r.out), r.out);
check("S21 changed and new files are listed", /Files changed since the last handoff \(1\)[\s\S]*slides_v1\.md/.test(r.out) && /not in FILES\.md yet \(1\)[\s\S]*notes\.txt/.test(r.out), r.out);
fs.mkdirSync(path.join(proj, "exports", "sub"), { recursive: true });
r = tool("start", path.join(proj, "exports", "sub"), "--session", SID);
check("S22 in a subfolder the rules are printed, because CLAUDE.md may not have loaded them", /# RULES\.md/.test(r.out) && /R1 \| "every slide/.test(r.out), r.out);

const before = all();
const bad = `@@ RULES
R | page numbers in teal | Lina
F | Export with Rubik | fonts broke
X | what
@@ ENDED
R9 | gone
@@ HANDOFF
## 02 Current State
x
## 05 What Failed
| tried a thing | broke | |
## 06 Next Step
y
@@ LOG
### Feedback received
| Lina | 02/12/2026 | chat | make it pop | Open | |
`;
w(draft, bad);
r = tool("save", proj, "--session", SID, "--confirmed");
check("S23 every problem is listed at once and nothing is changed", r.code === 1 && /quote the exact words: page numbers/.test(r.out) && /Export with Rubik.*needs/.test(r.out) && /cannot read "X/.test(r.out) && /no rule R9/.test(r.out) && /tried a thing.*needs a rule/.test(r.out) && /quote the exact words: make it pop/.test(r.out) &&
  JSON.stringify(all()) === JSON.stringify(before) && fs.existsSync(draft), r.out);

const second = `@@ RULES
R | "titles should be in sentence case" | User, 02/12/2026, chat
R | "all footers must carry the new client name in italics" | Lina, 02/12/2026, email
R | "every slide should have the page number at the bottom right" | Lina, 01/12/2026, chat
D | Teal is #0F7C80 \\| never green | user
@@ ENDED
D1 | replaced by D2
@@ HANDOFF
## 02 Current State
Slides 1 to 7 done [verified].
## 04 Changes Made
- slides_v1.md: added slide 7 -> plan [verified] (by Claude)
## 06 Next Step
Build slide 8.
@@ FILES
slides_v1.md | = | slides 1-7 | = | = | =
notes.txt | Reference | client notes | Notepad | User | Active
@@ LOG
### Conversation summary
Added slide 7.
`;
w(draft, second);
r = tool("save", proj, "--session", SID, "--confirmed");
a = all();
check("S24 the second save works", r.code === 0 && /SAVED handoff 2/.test(r.out), r.out);
check("S25 old rules are untouched, new ones get the next numbers", a["RULES.md"].includes(before["RULES.md"].match(/^\| R1 .*$/m)[0]) && a["RULES.md"].includes(before["RULES.md"].match(/^\| F1 .*$/m)[0]) && /^\| R2 \| "titles should be in sentence case"/m.test(a["RULES.md"]) && /^\| R3 \|/m.test(a["RULES.md"]) && !/^\| R4 \|/m.test(a["RULES.md"]) && /Already in RULES\.md/.test(r.out), a["RULES.md"]);
check("S26 an ended rule moves to RULES-history.md with the reason; its number is not used again", !/^\| D1 \|/m.test(a["RULES.md"]) && /^\| D1 \| Use navy #14213D for titles \| client brand guide \| S1 \| S2, .* \| replaced by D2 \|$/m.test(a["RULES-history.md"]) && /^\| D2 \| Teal is #0F7C80 \\\| never green \| user \| S2 \|$/m.test(a["RULES.md"]), a["RULES.md"] + a["RULES-history.md"]);
check("S27 a rule whose words nobody wrote is pointed out", /do not match any captured message/.test(r.out) && /client name in italics/.test(r.out) && !/- "titles should/.test(r.out), r.out);
check("S28 a rule-like message left out of the draft is pointed out", /sounds like a rule \(1\)/.test(r.out) && /teal instead of green/.test(r.out), r.out);
check("S29 goal and open items left out of the draft are kept", /Investor deck, 12 slides/.test(a["handoff.md"]) && /Logo from the client/.test(a["handoff.md"]) && /old list was kept/.test(r.out), a["handoff.md"]);
check("S30 FILES.md: = keeps a cell, no row is lost, dates move on", /^\| slides_v1\.md \| slides_v1\.md \| Master \| slides 1-7 \| Claude \| Claude \| 1 \| 2, /m.test(a["FILES.md"]) && /^\| exports\/ /m.test(a["FILES.md"]) && /^\| notes\.txt \| notes\.txt \| Reference \| client notes \| Notepad \| User \| 2 \| 2, /m.test(a["FILES.md"]), a["FILES.md"]);
check("S31 the first session in PROCESS_LOG.md is byte for byte the same", a["PROCESS_LOG.md"].startsWith(before["PROCESS_LOG.md"]) && /## Session 2 \|/.test(a["PROCESS_LOG.md"]), a["PROCESS_LOG.md"]);
check("S32 the previous handoff.md is kept in history/", rd(path.join(h, "history", "handoff-s1.md")) === before["handoff.md"], "");
r = tool("verify", proj);
check("S33 the older checks accept it", r.code === 0 && /\nOK\s*$/.test(r.out), r.out);

// ---- adding something after saving -------------------------------------------------------------------
const b2 = all();
w(draft, `@@ RULES\nR | "never use stock photos" | Client, 02/12/2026, call\n@@ LOG\nThe client called: \"never use stock photos\".\n`);
r = tool("save", proj, "--amend", "--session", SID, "--confirmed");
a = all();
check("S34 --amend adds to the same handoff", r.code === 0 && /ADDED to handoff 2/.test(r.out) && /^\| R4 \| "never use stock photos" \| Client, 02\/12\/2026, call \| S2 \|$/m.test(a["RULES.md"]) && a["PROCESS_LOG.md"].startsWith(b2["PROCESS_LOG.md"].trimEnd()) && /### Added after saving/.test(a["PROCESS_LOG.md"]) && !/## Session 3/.test(a["PROCESS_LOG.md"]), r.out + a["PROCESS_LOG.md"]);
const strip = (t) => t.replace(/^Session:.*$/m, "");
check("S35 ... and leaves the rest of handoff.md as it was", strip(a["handoff.md"]) === strip(b2["handoff.md"]), a["handoff.md"]);
check("S36 ... and adds no second failure or edit", (a["RULES.md"].match(/^\| F\d/gm) || []).length === 1 && (a["PROCESS_LOG.md"].match(/added slide 7/gi) || []).length === (b2["PROCESS_LOG.md"].match(/added slide 7/gi) || []).length, a["RULES.md"]);

// ---- open items and a second chat ------------------------------------------------------------------------
r = tool("start", proj, "--session", SID);
check("S46 the same chat gets no warning about another chat", !/ANOTHER CHAT/.test(r.out), r.out);
r = tool("start", proj, "--session", "99998888-1");
check("S47 another chat is told to carry over the saved state and open items", /ANOTHER CHAT saved the last handoff/.test(r.out) && /Logo from the client/.test(r.out), r.out);
w(draft, `@@ HANDOFF\n### Open Items\n- [ ] Something new\n@@ LOG\nList changed.\n`);
r = tool("save", proj, "--amend", "--session", SID, "--confirmed");
a = all();
check("S48 an open item that disappears is named and kept in the log", /no longer listed \(1/.test(r.out) && /- Logo from the client/.test(r.out) && /Open items no longer listed\n- Logo from the client/.test(a["PROCESS_LOG.md"]) && /- \[ \] Something new/.test(a["handoff.md"]), r.out);

// ---- Windows line endings (git can change them) --------------------------------------------------------
for (const f of ["RULES.md", "handoff.md", "FILES.md", "PROCESS_LOG.md", "auto-log.md", "RULES-history.md"]) { const p = path.join(h, f); fs.writeFileSync(p, rd(p).replace(/\r?\n/g, "\r\n")); }
fs.appendFileSync(path.join(h, "auto-log.md"), turn("03/12/2026 09:00", "eeee9999", "captions should stay under ten words").replace(/\n/g, "\r\n"));
const crlf = all();
r = tool("start", proj, "--session", SID);
check("S37 Windows line endings: start still reads the captured messages", /captions should stay under ten words/.test(r.out) && /1 turn\(s\)/.test(r.out), r.out);
w(draft, `@@ RULES\r\nR | "captions should stay under ten words" | User, 03/12/2026, chat\r\n@@ HANDOFF\r\n## 02 Current State\r\nok\r\n## 06 Next Step\r\ngo\r\n@@ LOG\r\n### Conversation summary\r\nshort\r\n`);
r = tool("save", proj, "--session", SID, "--confirmed");
a = all();
check("S38 Windows line endings: save keeps every rule and the old log, with one kind of line ending",
  r.code === 0 && (a["RULES.md"].match(/^\| [RDF]\d/gm) || []).length === (crlf["RULES.md"].match(/^\| [RDF]\d/gm) || []).length + 1 && a["PROCESS_LOG.md"].startsWith(crlf["PROCESS_LOG.md"]) && !/[^\r]\n/.test(a["RULES.md"]) && !/[^\r]\n/.test(a["PROCESS_LOG.md"]), r.out);

// ---- a file that cannot be written ------------------------------------------------------------------------
const c0 = all();
w(draft, `@@ RULES\nR | "one more rule for the test here" | User, 03/12/2026, chat\n@@ HANDOFF\n## 02 Current State\nz\n## 06 Next Step\nq\n@@ LOG\n### Conversation summary\ns\n`);
fs.mkdirSync(path.join(h, "handoff.md.tmp"));
r = tool("save", proj, "--session", SID, "--confirmed");
const c1 = all();
check("S39 if one file cannot be written, the others are put back", r.code === 1 && /old files were put back/.test(r.out) && JSON.stringify(c0) === JSON.stringify(c1) && fs.existsSync(draft), r.out);
fs.rmdirSync(path.join(h, "handoff.md.tmp"));
r = tool("save", proj, "--session", SID, "--confirmed");
check("S40 ... and the same draft can be saved again", r.code === 0 && /SAVED handoff 4/.test(r.out), r.out);

// ---- a project saved by an older version, with no RULES.md -------------------------------------------------
const op = path.join(tmp, "Summit Report");
const oh = path.join(op, "_handoff");
w(path.join(op, "report.md"), "r");
w(path.join(oh, "handoff.md"), `# handoff.md\nProject: Summit Report   |   Slug: summit   |   Folder: ${op}\nSession: 2   |   Date: 01/12/2026 10:00\n\n## 01 The Goal\nReport.\n\n## 02 Current State\nok\n\n## 06 Next Step\nPage 5.\n\n## Working Conventions\n- "Always write EUR before amounts"\n\n## Key Decisions\n- Navy master\n`);
w(path.join(oh, "FILES.md"), "# FILES.md\n\n| File | Path | What |\n|---|---|---|\n| report.md | report.md | the report |\n");
w(path.join(oh, "PROCESS_LOG.md"), "---\n## Session 1 | 01/11/2026 10:00\n\n### Notable exchanges (verbatim)\n- User: \"never use stock photos of handshakes\"\n\n---\n## Session 2 | 01/12/2026 10:00\n\n### Conversation summary\nx\n");
tool("trust", op); // written by hand here, so it needs the yes
r = tool("start", op);
check("S41 no RULES.md: start lists rules from every old session and shows the old handoff.md in full", /never use stock photos of handshakes/.test(r.out) && /Always write EUR before amounts/.test(r.out) && /Navy master/.test(r.out), r.out);
w(path.join(oh, ".handoff-draft.md"), `@@ RULES\nR | "never use stock photos of handshakes" | User, 01/11/2026, chat | S1\nR | "Always write EUR before amounts" | User, chat | S2\nD | Navy master | brand | S1\n@@ HANDOFF\n## 02 Current State\nok\n## 06 Next Step\nPage 6.\n@@ FILES\nreport.md | Master | the report | Word | User | Active\n@@ LOG\n### Conversation summary\nPage 5 done.\n`);
r = tool("save", op, "--confirmed");
const or = rd(path.join(oh, "RULES.md"));
check("S42 save makes RULES.md and keeps the session each rule came from", r.code === 0 && /^\| R1 \| "never use stock photos of handshakes" \| .* \| S1 \|$/m.test(or) && /^\| R2 .* S2 \|$/m.test(or) && /^\| D1 .* S1 \|$/m.test(or), r.out + or);
check("S43 a FILES.md with its own columns is left alone, with a note", /own column layout/.test(r.out) && rd(path.join(oh, "FILES.md")).includes("| report.md | report.md | the report |"), r.out);

// ---- found by an outside review (24/12/2026): ways to lose or change a rule without a word ------------------
// Every case is a new small project. mk() makes one; go() saves a draft in it.
let nr = 0;
function mk(files = {}) {
  const p = path.join(tmp, "Case " + ++nr);
  fs.mkdirSync(path.join(p, "_handoff"), { recursive: true });
  for (const [k, v] of Object.entries(files)) w(path.join(p, k), v);
  const hf = (n) => path.join(p, "_handoff", n);
  const go = (rules, more = {}) => {
    w(hf(".handoff-draft.md"), (more.raw || "@@ RULES\n" + rules + "\n@@ HANDOFF\n" + (more.handoff || "## 01 The Goal\ng\n## 02 Current State\nc\n## 06 Next Step\nn") + "\n@@ LOG\n" + (more.log || "### Conversation summary\ns")) + "\n");
    return tool("save", p, "--session", more.sid || SID, "--confirmed", ...(more.args || []));
  };
  return { p, hf, go, rules: () => rd(hf("RULES.md")), rows: () => rd(hf("RULES.md")).split(/\r?\n/).filter((l) => /^\|\s*[RDFP]\d/.test(l)) };
}
const hoursAgo = (n) => { const d = new Date(Date.now() - n * 3600e3), z = (x) => String(x).padStart(2, "0"); return { log: z(d.getDate()) + "/" + z(d.getMonth() + 1) + "/" + d.getFullYear() + " " + z(d.getHours()) + ":" + z(d.getMinutes()), file: d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + "_" + z(d.getHours()) + z(d.getMinutes()) + "00" }; };

let c = mk({ "a.txt": "a" });
w(path.join(DATA, "pending", "pc", "meta.json"), JSON.stringify({ sessionId: SID, cwd: c.p, created: Date.now() }));
w(path.join(DATA, "pending", "pc", "auto-log.md"), "# auto-log.md\nx\n" + turn(hoursAgo(5).log, "abcd1234", "lina wants the logo at 48 px") + turn(hoursAgo(1).log, "abcd1234", "newest message here"));
w(path.join(DATA, "pending", "pc", "compacts", hoursAgo(3).file + "_auto_abcd1234.md"), "# Compaction summary\n---\nx\n");
r = tool("start", c.p, "--session", SID);
check("W1 first handoff after a compact: what the compact hid is printed", /Captured messages this chat cannot see: 1 turn/.test(r.out) && /logo at 48 px/.test(r.out) && !/newest message here/.test(r.out), r.out);
c = mk(); w(c.hf("auto-log.md"), "# auto-log.md\nx\n" + turn(hoursAgo(5).log, "abcd1234", "the early message") + "\n### " + hoursAgo(3).log + " | session abcd1234\n- Command typed: `/compact`\n" + turn(hoursAgo(1).log, "abcd1234", "the late message"));
w(c.hf("handoff.md"), "# handoff.md\nProject: Case   |   Slug: c\nSession: 1   |   Date: x\n"); 
r = tool("start", c.p, "--session", SID);
check("W1b a typed /compact counts even when no summary file was saved", /the early message/.test(r.out) && !/the late message/.test(r.out), r.out);

c = mk(); c.go('R | "never use em dashes in the newsletter" | u, chat\nR | "use Arial for headings" | u, chat');
w(c.hf(".handoff-draft.md"), "x");
r = c.go('R | "use em dashes in the newsletter" | u, chat\n@@ ENDED\nR1 | changed\nR2 | paused');
check("W2 the opposite of an old rule is a new rule", c.rows().length === 1 && /^\| R3 \| "use em dashes/.test(c.rows()[0]), r.out + c.rules());
r = c.go('R | "use Arial for headings" | u, chat');
check("W2b an ended rule can come back, with a new number", c.rows().some((l) => /^\| R4 \| "use Arial for headings"/.test(l)), r.out + c.rules());

for (const head of ["@@ RULES:", "**@@ RULES**", "## @@ RULES", "@@ RULES (2 new)", " @@ RULES", "@@ Rules", "@@RULES"]) {
  c = mk(); r = c.go("", { raw: head + '\nR | "keep this one rule please" | u, chat\n@@ HANDOFF\n## 01 The Goal\ng\n## 02 Current State\nc\n## 06 Next Step\nn\n@@ LOG\ns' });
  check("W3 part heading written as '" + head + "' loses nothing", c.rows().length === 1, r.out);
}
c = mk(); r = c.go("", { raw: 'R | "keep this one rule please" | u, chat\n@@ HANDOFF\n## 01 The Goal\ng\n## 02 Current State\nc\n## 06 Next Step\nn\n@@ LOG\ns' });
check("W3b text before the first part is refused, not thrown away", r.code === 1 && /before the first/.test(r.out), r.out);
c = mk(); r = c.go('R | "a rule about the diff" | u, chat', { log: "### Key prompts (verbatim)\nfix\n~~~\n@@ -1,3 +1,3 @@\n@@ RULES\nold\n~~~" });
check("W3c @@ lines inside a code block belong to the text", r.code === 0 && /@@ -1,3 \+1,3 @@\n@@ RULES\nold/.test(rd(c.hf("PROCESS_LOG.md"))), r.out);
c = mk(); w(c.hf("RULES.md"), '# RULES.md\n\n## Standing instructions\n| # | Rule (word for word) | Who | Since |\n|---|---|---|---|\n| **R1** | "bold number rule" | u | S1 |\n');
tool("trust", c.p);
r = c.go('R | "the next rule after it" | u, chat\n@@ ENDED\nR1 | done');
check("W3d a hand-edited number such as **R1** is still R1", r.code === 0 && /\| R2 \| "the next rule/.test(c.rules()) && !/bold number rule/.test(c.rules()) && /bold number rule/.test(rd(c.hf("RULES-history.md"))), r.out + c.rules());

c = mk(); r = c.go('R | "menu format is Home | Shop | About, always in that order" | Lina, chat\nD | use `a || b` in code | reviewer');
check("W4 a | inside quotes or code stays in the rule", /"menu format is Home \\\| Shop \\\| About, always in that order" \| Lina, chat \| S1 \|/.test(c.rules()) && /a \\\|\\\| b` in code \| reviewer \| S1 \|/.test(c.rules()), r.out + c.rules());
r = c.go("D | menu is Home | Shop | About | Contact | lina");
check("W4b a | that cannot be placed is refused, not cut", r.code === 1 && /too many \|/i.test(r.out), r.out);
c = mk(); r = c.go('R | "<title> must always end with Nahla Coffee" | u, chat\nR | "<b> tags only, never <strong>" | u, chat');
check("W4c a rule that starts with a tag is not taken for a hint", c.rows().length === 2, r.out + c.rules());
c = mk(); w(c.hf("auto-log.md"), "# auto-log.md\nx\n" + turn("01/12/2026 09:00", "abcd1234", "please remember that for all the new orders that come in from the website the delivery is free as soon as the total is over EUR 150 and otherwise we charge the normal rate of the courier company"));
tool("trust", c.p);
r = c.go('R | "for all the new orders that come in from the website the delivery is free as soon as the total is over EUR 250 and otherwise we charge the normal rate of the courier company" | u, chat');
check("W4d one wrong number in a long quote is pointed out", /do not match any captured message/.test(r.out), r.out);
r = c.go('R | "for all the new orders that come in from the website the delivery is free as soon as the total is over EUR 150 and otherwise we charge the normal rate of the courier company" | u, chat');
check("W4e ... and the exact quote is not", !/do not match any captured message/.test(r.out), r.out);

const oldHandoff = "# handoff.md\nProject: Old   |   Slug: old\nSession: 1   |   Date: x\n\n## 01 The Goal\ng\n\n## 02 Current State\nc\n\n## 06 Next Step\nn\n\n## Working Conventions\n- \"always send the PDF to Omar\"\n- page numbers bottom right\n\n## Key Decisions\n- Navy master | brand\n\n## Key Prompts\n- Chart prompt: see Session 1\n";
c = mk({ "_handoff/handoff.md": oldHandoff, "_handoff/PROCESS_LOG.md": "---\n## Session 1 | x\n\n### Notable exchanges (verbatim)\n- User: \"prices with EUR before the number please\"\n" });
tool("trust", c.p);
r = tool("start", c.p);
check("W5 upgrade: start also lists everyday wording from old sessions", /EUR before the number please/.test(r.out.split("handoff.md =====")[0]), r.out);
r = c.go('R | "always send the PDF to Omar" | u, chat | S1');
check("W5b upgrade: old rules the draft forgot are carried into RULES.md", /page numbers bottom right/.test(c.rules()) && /Navy master/.test(c.rules()) && /Chart prompt/.test(c.rules()) && (c.rules().match(/PDF to Omar/g) || []).length === 1 && /not sorted/i.test(r.out), r.out + c.rules());

r = c.go('D | Navy master | brand | S1');
check("W5c ... and a carried line goes away once it is saved as a rule", (c.rules().match(/Navy master/g) || []).length === 1 && /^\| D1 \| Navy master/m.test(c.rules()) && /page numbers bottom right/.test(c.rules()), c.rules());
c = mk(); r = c.go('R | "captions use «نص عربي» first" | u, chat\nR | "footers use «نص عربي» last" | u, chat');
check("W2c two rules with the same quoted words inside are two rules", c.rows().length === 2, r.out + c.rules());

c = mk(); c.go("", { handoff: "## 01 The Goal\ng\n## 02 Current State\nstate of A\n## 06 Next Step\nA next" });
c.go("", { sid: "bbbb2222-1", handoff: "## 02 Current State\nstate of B\n## 06 Next Step\nB next" });
r = c.go("", { args: ["--amend"], handoff: "## 02 Current State\nA again\n## 06 Next Step\nA2" });
check("W6 an amend from one chat cannot replace another chat's state", r.code === 1 && /another chat/i.test(r.out) && /state of B/.test(rd(c.hf("handoff.md"))), r.out);
r = c.go("", { raw: '@@ RULES\nR | "a late rule from chat A" | u, chat\n@@ LOG\nlate', args: ["--amend"] });
check("W6b ... but it can still add a rule", r.code === 0 && /a late rule from chat A/.test(c.rules()) && /state of B/.test(rd(c.hf("handoff.md"))) && /resume bbbb2222-1/.test(rd(c.hf("handoff.md"))), r.out);
r = c.go("", { args: ["--handoff", "2"] });
check("W6c a save that started before another chat saved is stopped", r.code === 1 && /run start again/i.test(r.out), r.out);
c.go("", { sid: "bbbb2222-1", args: ["--amend"], handoff: "## 02 Current State\nB corrected" });
check("W6d an amend keeps a copy of the text it replaces", fs.readdirSync(path.join(c.p, "_handoff", "history")).some((n) => /state of B/.test(rd(path.join(c.p, "_handoff", "history", n)))), "");

c = mk(); c.go('R | "free delivery is for orders over EUR 150" | u, chat');
fs.appendFileSync(c.hf("auto-log.md"), "# auto-log.md\nx\n" + turn("02/12/2026 09:00", "abcd1234", "free delivery is for orders over EUR 200 now") + turn("02/12/2026 09:10", "abcd1234", "never use stock photos. always ask me before you publish") + turn("02/12/2026 09:20", "abcd1234", "free delivery is for orders over EUR 150") + turn("02/12/2026 09:30", "eeee9999", "شكرا\nلا تنشر أي شيء قبل موافقتي أبدا") + turn("02/12/2026 09:40", "eeee9999", "thanks\nlina is the one who approves the texts, not me"));
r = tool("start", c.p, "--session", SID);
const hitPart = (r.out.split("sound like a rule and are not in RULES.md")[1] || "").split("=====\n")[1] || "";
check("W7 a changed number in a known rule is listed", /EUR 200 now/.test(hitPart), hitPart);
check("W7b every rule in a message is listed, and a saved one is not", /stock photos/.test(hitPart) && /ask me before you publish/.test(hitPart) && !/EUR 150/.test(hitPart), hitPart);
check("W7c Arabic rules are listed, and short messages are printed whole", /قبل موافقتي/.test(hitPart) && /approves the texts, not me/.test(r.out), r.out);

c = mk(); c.go('R | "the only rule here is this" | u, chat'); w(path.join(c.p, "CLAUDE.md"), "@_handoff/RULES.md\n");
r = tool("start", c.p, "--for", "resume");
check("W8 rules are printed when the chat was opened in another folder", /the only rule here is this/.test(r.out) && !/already in this chat/.test(r.out), r.out);
cwd = c.p; r = tool("start", c.p, "--for", "resume"); cwd = tmp;
check("W8b ... and not when it was opened in the project folder", /already in this chat through CLAUDE\.md/.test(r.out), r.out);

c = mk(); r = c.go("", { handoff: "## 01 The Goal\ng\n## 02 Current State\nc\n---\nThe contact form is broken since Monday\n## 03b Conventions\nuse tabs here\n## 06 Next Step\nn\n### Open Items\n- [ ] one\n### Waiting on client\n- [ ] the logo file", log: "### Key prompts (verbatim)\nNewsletter\n~~~\n<role>You write for Nahla</role>\n<rules>\nshort\n</rules>\n~~~" });
let hm = rd(c.hf("handoff.md"));
check("W9 extra headings and --- lines in the draft lose no text", /broken since Monday/.test(hm) && /use tabs here/.test(hm) && /the logo file/.test(hm), hm);
check("W9b tags inside a prompt stay in the log", /<role>You write for Nahla<\/role>\n<rules>\nshort\n<\/rules>/.test(rd(c.hf("PROCESS_LOG.md"))), rd(c.hf("PROCESS_LOG.md")));

c = mk(); let many = ""; for (let i = 0; i < 160; i++) many += 'R | "rule number ' + i + ' is about something quite specific that has to be followed on every page, in every file and in every single email that we ever send to a customer" | u, chat\n';
c.go(many, { handoff: "## 01 The Goal\ng\n## 02 Current State\nc\n## 06 Next Step\nTHE NEXT STEP" });
fs.appendFileSync(c.hf("auto-log.md"), "# auto-log.md\nx\n"); for (let i = 1; i <= 80; i++) fs.appendFileSync(c.hf("auto-log.md"), turn("03/12/2026 " + String(8 + Math.floor(i / 10)).padStart(2, "0") + ":" + String(i % 10).padStart(2, "0"), "eeee9999", "turn " + i + " " + "words about the work ".repeat(8)));
for (const mode of ["handoff", "resume"]) {
  r = tool("start", c.p, "--for", mode);
  check("W10 " + mode + ": with 160 rules the next step still shows, the newest turns are kept, and Claude is told to read RULES.md", /THE NEXT STEP/.test(r.out) && /turn 80 /.test(r.out) && !/turn 1 /.test(r.out) && /READ THIS FILE IN FULL/.test(r.out) && r.out.length < 29500, r.out.length + r.out.slice(0, 900));
}

c = mk(); c.go('R | "a rule that is about to end" | u, chat'); w(c.hf("RULES.md.tmp"), c.rules().replace(/^\| R1 .*\n/m, "")); w(c.hf("RULES-history.md.tmp"), "# RULES-history.md\n| R1 | \"a rule that is about to end\" |\n");
w(c.hf(".handoff-commit.json"), JSON.stringify(["RULES-history.md", "RULES.md"])); fs.renameSync(c.hf("RULES.md.tmp"), c.hf("RULES.md"));
r = tool("start", c.p);
check("W11 a save that was cut off half-way is completed by the next command", /about to end/.test(rd(c.hf("RULES-history.md"))) && !fs.existsSync(c.hf(".handoff-commit.json")) && /finished/i.test(r.out), r.out);

c = mk({ "pages/index.html": "a", "data.md": "d" }); c.go("", { raw: "@@ HANDOFF\n## 01 The Goal\ng\n## 02 Current State\nc\n## 06 Next Step\nn\n@@ FILES\npages/index.html | Source | home | x | Claude | Active\ndata.md | Source | d | x | Claude | Active\n@@ LOG\ns" });
w(path.join(c.p, "shop", "index.html"), "s"); w(path.join(c.p, "a.md"), "a");
r = tool("start", c.p);
check("W12 a new file with a name like a known one is seen as new", /not in FILES\.md yet \(2\)/.test(r.out) && /shop\/index\.html/.test(r.out) && /- a\.md/.test(r.out), r.out);

// ---- size ------------------------------------------------------------------------------------------------------
let big = "# auto-log.md\nx\n";
for (let i = 0; i < 400; i++) big += turn(`04/12/2026 ${String(8 + (i % 12)).padStart(2, "0")}:00`, "eeee9999", `the client said item ${i} should be larger and moved to the left side of the page, please`);
w(path.join(oh, "auto-log.md"), big);
tool("trust", op); // written by hand here, so it needs the yes
r = tool("start", op);
check("S44 start never prints more than Claude Code shows at once", r.out.length < 29500 && /@@ LOG/.test(r.out) && /Write it to/.test(r.out), r.out.length);
r = tool("start", op, "--for", "resume");
check("S45 start --for resume has the rules, the full handoff.md and no draft form", /# RULES\.md/.test(r.out) && /## 06 Next Step\nPage 6\./.test(r.out) && !/@@ LOG/.test(r.out) && r.out.length < 29500, r.out.slice(0, 1500));

// ---- a handoff.md that grows too long ----------------------------------------------------------------------------
c = mk();
const longItems = Array.from({ length: 60 }, (_, i) => `- [ ] Item${i} waits for the client to send the final photo and the price for page ${i} of the shop`).join("\n");
const longDraft = (items) => ({ raw: `@@ HANDOFF\n## 01 The Goal\ng\n## 02 Current State\nshort state\n## 06 Next Step\nn\n### Open Items\n${items}\n@@ LOG\ns` });
r = c.go("", longDraft(longItems));
check("L1 save names the longest part of a long handoff.md, and still saves", r.code === 0 && /handoff\.md is 1\d\d\d words/.test(r.out) && /Open Items 1\d\d\d/.test(r.out), r.out);
r = tool("start", c.p);
check("L2 the next start asks for a shorter one before the draft is written", /===== Your draft =====[\s\S]*about 700[\s\S]*Open Items 1\d\d\d[\s\S]*@@ RULES/.test(r.out), r.out.slice(-3500));
check("L3 ... without dropping open work, and says where the full text stays", /still open/.test(r.out) && /_handoff\/history\//.test(r.out), r.out.slice(-3500));
r = tool("start", c.p, "--for", "resume");
check("L4 /handoff-resume is not asked to shorten anything", !/about 700/.test(r.out), r.out.slice(-1500));
r = c.go("", longDraft("- [ ] Item0 waits for the client"));
check("L5 the long version is kept word for word in history", fs.readdirSync(c.hf("history")).some((f) => rd(path.join(c.hf("history"), f)).includes(longItems)), r.out);
r = tool("start", c.p);
check("L6 a short handoff.md gets no such line", !/about 700/.test(r.out), r.out.slice(-2500));

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\nhandoff-save.js: ${count - failures}/${count} passed\n`);
process.exit(failures ? 1 : 0);
