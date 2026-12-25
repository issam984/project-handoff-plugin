#!/usr/bin/env node
// Tests for handoff-status.js, on temporary folders only. Run by test-hooks.js, or on its own:
//   node test-status.js
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const TOOL = path.join(__dirname, "handoff-status.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-status-test-"));
const DATA = path.join(tmp, "data");
let failures = 0, count = 0;
const env = { ...process.env, HANDOFF_DATA_DIR: DATA };
delete env.CLAUDE_PLUGIN_DATA;
delete env.CLAUDE_PLUGIN_OPTION_CASE_STUDY;
function tool(...args) {
  const r = spawnSync(process.execPath, [TOOL, ...args], { encoding: "utf8", env });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
function check(name, cond, detail) {
  count++;
  if (cond) console.log(`  pass  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}\n        ${String(detail).slice(0, 700)}`); }
}
const w = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
const rd = (p) => fs.readFileSync(p, "utf8");
const read2 = rd;

console.log("handoff-status.js tests\n");

// A project saved by v1.0.0: no auto-log, no compacts, no "Claude session" lines.
const proj = path.join(tmp, "Harbor Deck");
const h = path.join(proj, "_handoff");
const handoffV1 = `# handoff.md
Project: Harbor Deck   |   Slug: harbor   |   Folder: ${proj}
Session: 1   |   Date: 01/12/2026 10:00

## 01 The Goal
Investor deck, 12 slides.

## 02 Current State
Slides 1 to 6 done.

## 03 Active Files (this session only; full list in FILES.md)
| File | Path | Version / last change | Role |
|---|---|---|---|
| slides_v1.md | slides_v1.md | v1 | master |

## 04 Changes Made (this session)
- slides_v1.md: built slides 1-6 -> brief [verified] (by Claude)

## 05 What Failed + Why
| Attempt | Why it failed | Wrong assumption | Rule going forward |
|---|---|---|---|
| PDF export with export.js | fonts not embedded | fonts were installed | Retry only if the fonts are installed system-wide |

## 06 Next Step
Build slide 7.
`;
const filesV1 = `# FILES.md
Project: Harbor Deck   |   Last updated: Session 1, 01/12/2026

| File | Path (relative to project folder) | Type | What it is / what it contains | Edit with | Made or changed by | First session | Last changed (session, date) | Status |
|---|---|---|---|---|---|---|---|---|
| slides_v1.md | slides_v1.md | Master | slides 1-6 | Claude | Claude | 1 | 1, 01/12/2026 | Active |
| brief.md | brief.md | Reference | client brief | Word | User | 1 | 1, 01/12/2026 | Active |
`;
const session1 = `---
## Session 1 | 01/12/2026 10:00
User confirmed manual edits and outside feedback: Yes

### Feedback received
| From | Date | Source | Feedback (verbatim) | Status | Action taken |
|---|---|---|---|---|---|
| Client | 01/12/2026 | Email | "Keep it to 12 slides." | Open | |

### Decisions
- Use the navy master | client brand guide
`;
w(path.join(h, "handoff.md"), handoffV1);
w(path.join(h, "FILES.md"), filesV1);
w(path.join(h, "PROCESS_LOG.md"), session1);
w(path.join(proj, "slides_v1.md"), "slides");
w(path.join(proj, "brief.md"), "brief");
const old = Date.now() - 3600e3;
for (const f of ["handoff.md", "FILES.md", "PROCESS_LOG.md"]) fs.utimesSync(path.join(h, f), new Date(old), new Date(old));
fs.utimesSync(path.join(proj, "brief.md"), new Date(old - 1000), new Date(old - 1000));
fs.utimesSync(path.join(proj, "slides_v1.md"), new Date(old - 1000), new Date(old - 1000));

let r = tool("verify", proj);
check("A  a handoff written by v1.0.0 still verifies OK", r.code === 0 && /\nOK\s*$/.test(r.out) && /no 'Claude session:' line/.test(r.out), r.out);

w(path.join(proj, "slides_v2.md"), "v2");
// Captures waiting in the data folder from a session that ran in the project folder (subfolders: test-fixes.js, 9).
w(path.join(DATA, "pending", "s-pend", "meta.json"), JSON.stringify({ sessionId: "s-pend", cwd: proj, created: Date.now() }));
w(path.join(DATA, "pending", "s-pend", "auto-log.md"), "# auto-log.md\nheader\n\n### 02/12/2026 09:00 | session s-pend\nUser (verbatim):\n~~~~text\nClient said: \"swap the hero photo\"\n~~~~\n");
w(path.join(DATA, "pending", "s-pend", "compacts", "2026-12-02_090000_auto_s-pend.md"), "# Compaction summary\n");
w(path.join(DATA, "pending", "other", "meta.json"), JSON.stringify({ sessionId: "other", cwd: path.join(tmp, "Elsewhere"), created: Date.now() }));

r = tool("status", proj);
check("B1 status: session 2 next, new file marked and listed as not in FILES.md",
  /this handoff is Session 2/.test(r.out) && /\* slides_v2\.md/.test(r.out) && /Not in FILES\.md yet \(1\): slides_v2\.md/.test(r.out), r.out);
check("B2 status reports captures waiting for this project only", /1 session\(s\), 1 captured turn\(s\), 1 compaction summary/.test(r.out) && /claim/.test(r.out), r.out);
check("B3 numbering note: a Session is one /handoff save, not one chat", /not one chat/.test(r.out) && /call it "handoff 2"/.test(r.out), r.out);
r = tool("status", proj, "--case-study", "true");
check("B4 case study ON when the plugin setting is true", r.out.includes("Case study: ON (plugin setting)"), r.out);
r = tool("status", proj, "--case-study", "${user_config.case_study}");
check("B5 setting not filled in (literal text): not treated as on", !r.out.includes("Case study: ON (plugin setting)") && /Case study: (OFF|ON \(this project)/.test(r.out), r.out);
r = tool("status", proj);
check("B6 no setting and no case-study folder: OFF, told not to mention it", r.out.includes("Case study: OFF: do not ask about or mention snapshots"), r.out);

tool("trust", proj); // written by hand here, so it needs the yes
r = tool("claim", proj);
const auto = fs.existsSync(path.join(h, "auto-log.md")) ? rd(path.join(h, "auto-log.md")) : "";
check("C1 claim moves the waiting log and summaries into _handoff/",
  /CLAIMED 1 session/.test(r.out) && auto.includes('Client said: "swap the hero photo"') && fs.existsSync(path.join(h, "compacts", "2026-12-02_090000_auto_s-pend.md")), r.out + auto);
check("C2 claim leaves other projects' captures alone", !fs.existsSync(path.join(DATA, "pending", "s-pend")) && fs.existsSync(path.join(DATA, "pending", "other", "meta.json")), "");

r = tool("archive", proj);
check("D1 archive copies handoff.md to history/handoff-s1.md", /ARCHIVED/.test(r.out) && rd(path.join(h, "history", "handoff-s1.md")) === handoffV1, r.out);
r = tool("archive", proj);
check("D2 archiving the same content twice does nothing", /ALREADY ARCHIVED/.test(r.out), r.out);

// Session 2 written the v1.1.0 way.
w(path.join(h, "handoff.md"), handoffV1.replace("Session: 1 ", "Session: 2 ").replace("v1 | master", "v2 | master"));
w(path.join(h, ".new-session.md"), "## Session 3 | 02/12/2026 11:00\nwrong number\n");
r = tool("append-log", proj, "_handoff/.new-session.md");
check("E1 append-log refuses a wrong session number", r.code === 1 && /REFUSED/.test(r.out) && rd(path.join(h, "PROCESS_LOG.md")) === session1, r.out);
const entry2 = `## Session 2 | 02/12/2026 11:00
Claude session: abc-123
User confirmed manual edits and outside feedback: Yes
Captured automatically since the last handoff: 1 turn; compaction summaries: 2026-12-02_090000_auto_s-pend.md

### Feedback received
| From | Date | Source | Feedback (verbatim) | Status | Action taken |
|---|---|---|---|---|---|
| Client | 02/12/2026 | Chat | "swap the hero photo" | Done | slides_v2.md |
`;
w(path.join(h, ".new-session.md"), entry2);
r = tool("append-log", proj, "_handoff/.new-session.md");
const log = rd(path.join(h, "PROCESS_LOG.md"));
check("E2 append-log appends session 2 and leaves session 1 byte for byte", /APPENDED Session 2/.test(r.out) && log.startsWith(session1) && log.includes(entry2.trim()), r.out);
check("E3 append-log removes its scratch file", !fs.existsSync(path.join(h, ".new-session.md")), "");

w(path.join(h, "FILES.md"), filesV1 + "| slides_v2.md | slides_v2.md | Master | slides 1-7 | Claude | Claude | 2 | 2, 02/12/2026 | Active |\n");
r = tool("verify", proj);
check("F1 verify OK after a v1.1.0 handoff, and notes the unread auto-log", /\nOK\s*$/.test(r.out) && /unread captured turn/.test(r.out), r.out);

// Content checks.
const bad = handoffV1.replace("Session: 1 ", "Session: 2 ").replace("Retry only if the fonts are installed system-wide", "tried twice")
  .replace("[verified] (by Claude)", "(by Claude)");
w(path.join(h, "handoff.md"), bad);
fs.appendFileSync(path.join(h, "PROCESS_LOG.md"), "");
const logBad = log.replace('"swap the hero photo"', "swap the photo please");
w(path.join(h, "PROCESS_LOG.md"), logBad);
r = tool("verify", proj);
check("F2 verify flags a failure with no rule, an untagged change and unquoted feedback",
  /failure without a rule/.test(r.out) && /untagged changes/.test(r.out) && /feedback not quoted/.test(r.out), r.out);
w(path.join(h, "PROCESS_LOG.md"), log);
w(path.join(h, "handoff.md"), handoffV1.replace("Session: 1 ", "Session: 2 "));

r = tool("mark-consumed", proj, "2");
r = tool("status", proj);
check("G  after mark-consumed the auto-log has 0 unread turns", /Auto-log: 0 turn\(s\)/.test(r.out), r.out);

// Search.
r = tool("search", "hero photo", "--project", proj);
check("H1 search finds the quoted feedback in PROCESS_LOG.md and the user's message in the auto-log",
  /PROCESS_LOG\.md:\d+ +Session 2 \| Feedback received +\[feedback\]/.test(r.out) && /auto-log\.md:\d+ .*\[prompt\]/.test(r.out), r.out);
r = tool("search", "hero photo", "--type", "feedback", "--project", proj);
check("H2 --type feedback leaves out the auto-log hit", /\[feedback\]/.test(r.out) && !/\[prompt\]/.test(r.out), r.out);
r = tool("search", "fonts", "--type", "failure", "--project", proj);
check("H3 failures are found by type", /05 What Failed \+ Why +\[failure\]/.test(r.out), r.out);
r = tool("search", "nothing-like-this-anywhere", "--project", proj);
check("H4 no match says 0 results", /^0 result\(s\)/m.test(r.out), r.out);

// Captures saved while the session ran in another folder (for example the project's old path).
const oldPath = path.join(tmp, "Old Name");
w(path.join(DATA, "pending", "s-old", "meta.json"), JSON.stringify({ sessionId: "s-old", cwd: path.join(oldPath, "sub"), created: Date.now() }));
w(path.join(DATA, "pending", "s-old", "auto-log.md"), "# auto-log.md\nheader\n\n### 03/12/2026 09:00 | session s-old\nUser (verbatim):\n~~~~text\nFrom the old folder\n~~~~\n");
r = tool("claim", proj);
check("K1 claim without --from leaves other folders' captures alone", /Nothing waiting/.test(r.out) && fs.existsSync(path.join(DATA, "pending", "s-old")), r.out);
r = tool("claim", proj, "--from", oldPath);
check("K2 claim --from moves captures saved under another folder", /CLAIMED 1 session/.test(r.out) && rd(path.join(h, "auto-log.md")).includes("From the old folder"), r.out);

// Captures left by earlier versions in the plugin's data folder are still found with --data.
const legacy = path.join(tmp, "legacy-plugin-data");
w(path.join(legacy, "pending", "s-leg", "meta.json"), JSON.stringify({ sessionId: "s-leg", cwd: proj, created: Date.now() }));
w(path.join(legacy, "pending", "s-leg", "auto-log.md"), "# auto-log.md\nheader\n\n### 04/12/2026 09:00 | session s-leg\nUser (verbatim):\n~~~~text\nFrom the old data folder\n~~~~\n");
r = tool("claim", proj, "--data", legacy);
check("K3 captures in the old plugin data folder are still claimed", /CLAIMED 1 session/.test(r.out) && rd(path.join(h, "auto-log.md")).includes("From the old data folder"), r.out);

// ---- v1.3.0: start, finish and the rules check ----
const rp = path.join(tmp, "Rules Deck");
const rh = path.join(rp, "_handoff");
const rlog = `---
## Session 1 | 01/12/2026 10:00

### Notable exchanges (verbatim)
- User: "never use the old logo on any slide"

### Feedback received
| From | Date | Source | Feedback (verbatim) | Status | Action taken |
|---|---|---|---|---|---|
| Client | 01/12/2026 | Email | "Always keep the navy master #14213D" | Open | |

### Failed attempts
- node export.js to PDF | fonts not embedded | Retry only if Montserrat is installed system-wide

---
## Session 2 | 02/12/2026 10:00

### Notable exchanges (verbatim)
- User: "make slide 3 shorter"
`;
w(path.join(rh, "handoff.md"), handoffV1.replace(/Harbor Deck/g, "Rules Deck").replace("Session: 1 ", "Session: 2 "));
w(path.join(rh, "FILES.md"), filesV1);
w(path.join(rh, "PROCESS_LOG.md"), rlog);
w(path.join(rp, "slides_v1.md"), "s"); w(path.join(rp, "brief.md"), "b");
w(path.join(rh, "auto-log.md"), "# auto-log.md\nh\n\n### 03/12/2026 09:00 | session aaa\nUser (verbatim):\n~~~~text\nThe client said: never crop the team photo\n~~~~\n- Edited: `slides_v1.md`\n\n### 03/12/2026 09:05 | session aaa\nUser (verbatim):\n~~~~text\nok go ahead with slide 4 layout " + "just talking about the work ".repeat(12) + "\nsecond line\n~~~~\n- Edited: `slides_v1.md`\n");

r = tool("verify", rp);
check("R1 no RULES.md: verify still passes but warns that the history holds rules", /\nOK\s*$/.test(r.out) && /RULES\.md does not exist yet, and the history holds 3 rule-like/.test(r.out), r.out);

r = tool("start", rp, "--archive", "--full");
check("R2 start prints RULES.md, handoff.md, FILES.md and only the latest log session",
  /===== _handoff\/RULES\.md/.test(r.out) && /===== _handoff\/handoff\.md =====/.test(r.out) && /===== _handoff\/FILES\.md =====/.test(r.out) &&
  /make slide 3 shorter/.test(r.out) && !/### Failed attempts/.test(r.out), r.out.slice(0, 1500));
check("R2b with no RULES.md yet, start lists rule-like lines from every session, with where they came from",
  /Rule-like lines from the whole history \(3;/.test(r.out) && /"never use the old logo on any slide"   \(PROCESS_LOG\.md Session 1, Notable exchanges/.test(r.out), r.out.slice(0, 2500));
check("R3 start prints rule-like diary messages in full and shortens the rest",
  /never crop the team photo/.test(r.out) && /\[shortened: no rule or feedback words\]\nUser \(start of the message\): ok go ahead with slide 4 layout .* \.\.\./.test(r.out) && !/second line/.test(r.out), r.out.slice(-900));
check("R4 start --archive never archives while a warning is open (here: a temporary folder), and says so", /NOT archived yet/.test(r.out) && !fs.existsSync(path.join(rh, "history")), "");

w(path.join(rh, "RULES.md"), `# RULES.md
## Standing instructions
| # | Rule (word for word) | Who, when, where | Since |
|---|---|---|---|
| R1 | "never use the old logo on any slide" | User, chat, 01/12/2026 | S1 |

## Decisions
## Failure rules (do not retry)
| F1 | node export.js to PDF | Retry only if Montserrat is installed system-wide | S1 |
`);
r = tool("verify", rp);
check("R5 a rule from session 1 missing from RULES.md is named in a warning (not a block)",
  /\nOK\s*$/.test(r.out) && /Warning: not in RULES\.md or RULES-history\.md: "Always keep the navy master #14213D" \(PROCESS_LOG\.md Session 1, Feedback received\)/.test(r.out) && !/old logo on any slide" \(/.test(r.out), r.out);
w(path.join(rh, "RULES-history.md"), "| R2 | \"Always keep the navy master #14213D\" | Client | S1 | S2 | replaced by D1 |\n");
r = tool("verify", rp);
check("R6 a rule moved to RULES-history.md counts as kept", !/Warning: not in RULES/.test(r.out), r.out);
check("R7 verify warns when CLAUDE.md does not load RULES.md", /CLAUDE\.md does not load RULES\.md/.test(r.out), r.out);
w(path.join(rp, "CLAUDE.md"), "# Notes\n@_handoff/RULES.md\n");
r = tool("verify", rp);
check("R8 ... and stops warning once it does", !/CLAUDE\.md does not load/.test(r.out), r.out);

w(path.join(rh, ".new-session.md"), "## Session 3 | 04/12/2026 10:00\nClaude session: x\n\n### Feedback received\n| From | Date | Source | Feedback (verbatim) | Status | Action taken |\n|---|---|---|---|---|---|\n| Client | 04/12 | Chat | \"fine\" | Done | |\n");
w(path.join(rh, "handoff.md"), read2(path.join(rh, "handoff.md")).replace("Session: 2 ", "Session: 3 "));
r = tool("finish", rp, "3");
check("R9 finish appends the session, verifies and marks the diary read, in one call",
  /APPENDED Session 3/.test(r.out) && /\nOK\n/.test(r.out) && /MARKED/.test(r.out) && !fs.existsSync(path.join(rh, ".new-session.md")), r.out);
w(path.join(rh, "handoff.md"), read2(path.join(rh, "handoff.md")).replace("Retry only if the fonts are installed system-wide", "tried"));
r = tool("finish", rp, "3");
check("R10 finish stops and does not mark when a check fails", r.code === 1 && /NOT FINISHED/.test(r.out) && !/MARKED/.test(r.out), r.out);

// A "None" row in What Failed needs no rule; an unquoted draft is refused before it reaches PROCESS_LOG.md.
w(path.join(rh, "handoff.md"), read2(path.join(rh, "handoff.md")).replace(/\| node export\.js to PDF[^\n]*\n|\| PDF export with export\.js[^\n]*\n/, "| None | | | |\n").replace("tried", "Retry only if the fonts are installed system-wide"));
r = tool("verify", rp);
check("R11 a 'None' row in What Failed is not flagged as a failure without a rule", !/failure without a rule/.test(r.out), r.out);
const logBefore = read2(path.join(rh, "PROCESS_LOG.md"));
w(path.join(rh, ".new-session.md"), "## Session 4 | 05/12/2026 10:00\n\n### Feedback received\n| From | Date | Source | Feedback (verbatim) | Status | Action taken |\n|---|---|---|---|---|---|\n| Client | 05/12 | Call | make it pop more | Open | |\n");
r = tool("finish", rp, "4");
check("R12 finish refuses a draft with unquoted feedback and leaves PROCESS_LOG.md untouched",
  r.code === 1 && /not quoted word for word.*Fix the draft/.test(r.out) && read2(path.join(rh, "PROCESS_LOG.md")) === logBefore && fs.existsSync(path.join(rh, ".new-session.md")), r.out);
fs.unlinkSync(path.join(rh, ".new-session.md"));

// ---- v1.3.3: finish reads the diary itself for rules nobody wrote down ----
const block = (i, text) => `\n### 06/12/2026 09:0${i} | session bbb\nUser (verbatim):\n~~~~text\n${text}\n~~~~\n`;
w(path.join(rh, "auto-log.md"), "# auto-log.md\nh\n" +
  block(1, "the layout is fine. every product page should end with the line Roasted in Al Quoz. now the schedule") +
  block(2, "dates should be like 24 December 2026, day then month in words") +
  block(3, "never use the old logo on any slide please") +
  block(4, "should we change the menu order on the site?") +
  block(7, "so what should we say when people ask for the logo") +
  block(5, "can u check the photo on slide 2 " + "just talking about the work ".repeat(12) + "") +
  block(6, "for prices put EUR before the number"));
r = tool("start", rp, "--full");
check("R13 start prints a rule without 'always' or 'never' in full", /every product page should end with/.test(r.out) && !/06\/12\/2026 09:01 [^\n]*shortened/.test(r.out) && /06\/12\/2026 09:05 [^\n]*shortened/.test(r.out), r.out.slice(-1500));
r = tool("finish", rp, "3");
check("R14 finish lists messages that sound like a rule but are not in RULES.md, and still finishes",
  r.code === 0 && /MARKED/.test(r.out) && /3 message\(s\).*sound like a rule/.test(r.out) && /every product page should end with/.test(r.out) && /dates should be like/.test(r.out) && /put EUR before the number/.test(r.out), r.out);
check("R15 ... but not a rule already in RULES.md, a question or an ordinary request", !/- .*old logo/.test(r.out) && !/- .*menu order/.test(r.out) && !/- .*photo on slide 2/.test(r.out) && !/- .*ask for the logo/.test(r.out), r.out);
r = tool("finish", rp, "3");
check("R16 a second finish does not repeat the list", !/sound like a rule/.test(r.out), r.out);

// Scan registers projects for later searches.
const parent = path.join(tmp, "Clients");
const proj2 = path.join(parent, "Acme", "Annual Report");
w(path.join(proj2, "_handoff", "handoff.md"), "# handoff.md\nProject: Annual Report   |   Slug: acme\n## 02 Current State\nWaiting on CFO letter\n");
r = tool("search", "CFO letter", "--scan", parent);
check("I1 --scan finds and searches projects under a folder", /Scanned .*1 project/.test(r.out) && /Annual Report/.test(r.out) && /CFO letter/.test(r.out), r.out);
r = tool("search", "CFO letter");
check("I2 scanned projects are remembered for the next search", /Annual Report/.test(r.out), r.out);
r = tool("projects");
check("I3 projects lists the known projects", r.out.includes(proj2), r.out);

// A HANDOFF.md written by another tool is not treated as a handoff.
const mem = path.join(tmp, "Mem");
w(path.join(mem, "HANDOFF.md"), "# Handoff\n");
r = tool("status", mem);
check("J  status ignores a lone HANDOFF.md from another tool", /no handoff yet/.test(r.out), r.out);

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\nhandoff-status.js: ${count - failures}/${count} passed\n`);
process.exit(failures ? 1 : 0);
