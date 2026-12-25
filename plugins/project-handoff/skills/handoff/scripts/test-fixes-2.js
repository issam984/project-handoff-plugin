#!/usr/bin/env node
// Tests for the second review, on temporary folders only. Each name starts with the number of the
// point in that review. Run by test-hooks.js, or on its own:  node test-fixes-2.js
const { fs, os, path, tmp, DATA, check, w, rd, allText, toolWith, tool, hook, project, hd, SID, SID2, rule, full, draftPath, save, ts, user, uses, errorResult, chat, logOf, shimFile, finish } = require("./test-lib.js");
const { redact, maskSecrets } = require("./handoff-hooks.js");

console.log("Fixes from the second review\n");
let p, r, t;

// ---- 1. ordinary words are never changed ---------------------------------------------------------------
const ORDINARY = [
  // design and web work
  "Always use a two-pass render", "Design token: primary-blue, never the hex", "Never touch the per-token pricing table", "Use single-pass encoding for the video", "Keep the boarding-pass design as it is",
  "Follow the design-token names in Figma", "Design token: blue-500 for links", "token: color.primary.500", "--brand-token: #ff6600;", "token = theme.primary", "Colour token: gray-100, spacing token: space-4", "\"token\": \"color.brand.primary\"",
  "tokens: 190000 of 400000", "input_token: 12000000", "max_tokens: 4000", "The token budget is 400K", "session token: ask the developer", "const token = getToken();", "token: string", "secondary: #0F7C80",
  // talking about passwords and access
  "Send one-time-password emails from the shop address", "Leave the non-secret files in the repo", "Credentials: the user keeps them", "credentials: see the client's vault", "api key: the user has it", "API key: ask Lina first", "Secret: Santa theme for December",
  "password: client types it himself", "password: must be at least 12 characters", "password: always ask me first", "Password: 8 characters or more", "password = process.env.DB_PASS", "password: ${DB_PASSWORD}", "The password is required on the form",
  "the password is wrong on the staging page", "The password is client2 folder", "Password Reset2026 is the campaign name", "password-protected PDF only", "the pass: 260 of 260 tests", "first pass: layout, second pass: colours", "pass: yes", "pw: see the vault",
  "Pin the header to the top", "pin: top right", "map pin: 24px", "PIN code field: 4 boxes",
  // names, code and paths
  "sk-learn-tutorial-2026-notes", "class sk-loading-indicator-wrapper-large", "Basic typography2026 course", "basic responsibilities of the bearer", "pwd: C:/Projects/site", "PRIMARY_KEY=id", "SORT_KEY = last_name", "key: value", "key=primary-blue",
  "commit 047681e4a9b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5", "https://site.com/a:b/c", "https://site.com:8080/x@y", "email lina@site.com at 10:30", "ratio 16:9 @ 25 fps", "mysql -u root -p shop", "curl -u https://x.io", "git log --author Lina --token-limit 5",
  "Write <private> tags in `backticks`, like `<private>`",
  // Arabic
  "كلمة السر admin panel", "كلمة السر يجب أن تكون طويلة", "كلمة المرور: يكتبها العميل بنفسه", "الرقم السري في ملف العميل", "لا تستخدم token جديد",
];
let changed = ORDINARY.filter((x) => !/<private> tags/.test(x) && maskSecrets(x) !== x);
check(`1  ${ORDINARY.length} ordinary lines: hiding secrets changes none of them`, !changed.length, "changed: " + changed.map((x) => `${x} -> ${maskSecrets(x)}`).join(" | "));
p = project("Ordinary rules");
r = save(p, 1, full(ORDINARY.filter((x) => !x.includes('"')).map(rule).join("\n")));
t = rd(hd(p, "RULES.md"));
changed = ORDINARY.filter((x) => !x.includes('"') && !t.includes(`"${x}"`));
check("1  ... and as rules they are saved word for word", r.code === 0 && !changed.length, r.out.slice(0, 300) + " changed: " + changed.join(" | "));
p = project("Certain secret");
const ghp = ["ghp", "_1234567890abcdefghijABCDEFGHIJ123456"].join("");
r = save(p, 1, full(rule("staging uses " + ghp + " for deploys")));
check("1  a key with a known form in a rule is hidden, the other words stay", r.code === 0 && /staging uses \[REDACTED\] for deploys/.test(rd(hd(p, "RULES.md"))), r.out);
p = project("Unsure");
r = save(p, 1, full(rule("DB_PASSWORD=Hunter2xyz is only for staging")));
check("1  something that may be a password in the draft: not saved, not changed, and it asks", r.code === 1 && /DB_PASSWORD/.test(r.out) && !/Hunter2xyz/.test(r.out) && /--not-secret/.test(r.out) && !fs.existsSync(hd(p, "RULES.md")), r.out);
r = tool("save", p, "--session", SID, "--handoff", "1", "--confirmed", "--not-secret");
check("1  ... and once it is known to be ordinary text it is saved word for word", r.code === 0 && /DB_PASSWORD=Hunter2xyz is only for staging/.test(rd(hd(p, "RULES.md"))), r.out);
r = save(p, 2, full('D|Colour token: Zx9Yw8Vu7Ts2Qr4|brand book'));
check("1  a value never swallows the next column", !/\[REDACTED\] book/.test(rd(hd(p, "RULES.md"))), r.out);

// ---- 11. the clear ones that still showed ------------------------------------------------------------------
const STILL = [["password Hunter2x9 for the panel", "Hunter2x9"], ["pass: Hunter2x9", "Hunter2x9"], ["PASS=Hunter2x9", "Hunter2x9"], ["pw: Hunter2x9", "Hunter2x9"], ["PIN: 4821", "4821"], ["AZURE_KEY=abcd1234efgh5678abcd", "abcd1234efgh"],
  ["password: admin(Hunter)", "Hunter"], ["DB_PASS=sunshine", "sunshine"], ["password=sunshine", "sunshine"], ["password: sunshine", "sunshine"], ["Authorization: Basic bGluYTpIdW50ZXIyeHl6", "bGluYTpI"], ["كلمة السر: Hunter2xyz", "Hunter2xyz"], ["the password is Hunter2x9", "Hunter2x9"]];
let leaks = STILL.filter(([x, v]) => maskSecrets(x).includes(v)).map(([x]) => x);
check("11 passwords written in other common ways are hidden", !leaks.length, "in clear: " + leaks.join(" | "));
let t0 = Date.now(); maskSecrets("-----BEGIN PRIVATE KEY-----\n".repeat(20000));
check("10 20,000 key headers without an end: hidden within a second", Date.now() - t0 < 1000, `${Date.now() - t0} ms`);

// ---- 2. a blocked or cut-off capture never costs other messages -----------------------------------------------
const stop = (sid, tp, cwd, shim) => hook({ hook_event_name: "Stop", session_id: sid, transcript_path: tp, cwd }, ["capture"], shim ? { NODE_OPTIONS: `--require ${JSON.stringify(shim.replace(/\\/g, "/"))}` } : {});
p = project("Blocked log");
save(p, 1, full(rule("x")));
const blocked = shimFile("blocked", `const fs=require("fs"),o=fs.appendFileSync;fs.appendFileSync=function(f){if(String(f).endsWith("auto-log.md")){const e=new Error("EBUSY");e.code="EBUSY";throw e}return o.apply(this,arguments)};`);
let tp;
for (const x of ["MSGONE", "MSGTWO", "MSGTHREE", "MSGFOUR"]) { tp = chat(p, "blk-1", [user(x)], { only: true }); stop("blk-1", tp, p, x === "MSGFOUR" ? "" : blocked); }
t = logOf(p);
check("2  the log is blocked three times in a row: every message is logged later, once", ["MSGONE", "MSGTWO", "MSGTHREE", "MSGFOUR"].every((x) => t.split(x).length === 2), t);
p = project("Cut off");
save(p, 1, full(rule("x")));
// The process dies whenever it works on this one message, as if it ran out of time.
const deadly = shimFile("deadly", `const o=JSON.parse;JSON.parse=function(s){if(String(s).length>20000&&String(s).includes("DEADLY"))process.exit(1);return o.apply(this,arguments)};`);
tp = chat(p, "cut-1", [user("GOODONE"), user("DEADLY " + "x".repeat(30000)), user("GOODTWO")], { only: true });
const cutLock = path.join(DATA, "capture", "cut-1.lock"); // a killed process leaves it; it counts as old after a minute
for (let i = 0; i < 5; i++) { stop("cut-1", tp, p, deadly); fs.rmSync(cutLock, { force: true }); }
tp = chat(p, "cut-1", [user("GOODTHREE")], { only: true }); stop("cut-1", tp, p, deadly);
t = logOf(p);
check("2  one message that can't be handled: only that one is left out, the others are logged once", ["GOODONE", "GOODTWO", "GOODTHREE"].every((x) => t.split(x).length === 2) && !/DEADLY/.test(t), t.slice(-900));
check("2  ... and the log says that something is missing", /could not be logged/.test(t) && /could not be logged/.test(tool("start", p, "--session", SID).out), t.slice(-500));

// ---- 3 and 4. whose notes are these ------------------------------------------------------------------------------
const stranger = (cwd) => { const x = hook({ hook_event_name: "SessionStart", session_id: "who", cwd, source: "startup" }); return /not made on this computer/.test(x.out); };
for (const layout of ["older", "current"]) {
  p = project("Whose " + layout);
  const at = layout === "older" ? p : hd(p);
  w(path.join(at, "handoff.md"), `# handoff.md\nProject: Whose ${layout}   |   Slug: w\nSession: 1   |   Date: 01/12/2026\n`); w(path.join(at, "PROCESS_LOG.md"), "## Session 1 | 01/12/2026\nx\n"); w(path.join(at, "FILES.md"), "# FILES.md\n");
  const first = stranger(p);
  r = tool("start", p, "--for", "resume");
  check(`4  ${layout} layout: reading the notes is not the same as a yes`, first && stranger(p) && /trust "/.test(r.out), r.out.slice(0, 500));
  r = tool("trust", p);
  check(`3  ${layout} layout: after the yes the project is remembered`, r.code === 0 && !stranger(p) && !/not made on this computer/.test(tool("start", p, "--for", "resume").out), r.out);
}
p = project("Scanned");
w(hd(p, "handoff.md"), "# handoff.md\nProject: Scanned   |   Slug: s\nSession: 1\n"); w(hd(p, "RULES.md"), "SCANWORD here\n");
tool("search", "SCANWORD", "--scan", path.dirname(p));
check("4  a folder found by a scan can be searched, but is not trusted by it", /SCANWORD here/.test(tool("search", "SCANWORD").out) && stranger(p), "");
p = project("Saved here");
save(p, 1, full(rule("x")));
check("3  a project saved on this computer is trusted", !stranger(p), "");

// ---- 5. one failure, one row --------------------------------------------------------------------------------------------
p = project("One failure");
["Export with Chrome", "Export with Chrome.", "export with chrome"].forEach((x, i) => { r = save(p, i + 1, full(rule("rule number " + i), { fail: `| ${x} | it crashed (again) | - | Do not retry |` })); });
t = rd(hd(p, "RULES.md"));
check("5  the same failure with another full stop or capital is not added again", (t.match(/^\| F\d+ /gm) || []).length === 1 && /Already in RULES\.md/.test(r.out), t);
r = save(p, 4, full(rule("Rule Number 1")));
check("5  ... while a rule that differs in its capitals is still a rule of its own", /"Rule Number 1"/.test(rd(hd(p, "RULES.md"))), r.out);

// ---- 6 and 7. private tags ---------------------------------------------------------------------------------------------------
p = project("Private");
save(p, 1, full(rule("x")));
chat(p, "prv-1", [user("Add a <private> tag to the docs. Never delete the masters.")]);
r = tool("start", p, "--session", SID);
check("6  a message cut at an open private tag is pointed out at the next /handoff", /private tag that was never closed/.test(r.out), r.out);
chat(p, "prv-2", [user("log in with <private>zebra-lamp-77</private>"), uses("Bash", { command: "deploy --login zebra-lamp-77" })]);
chat(p, "prv-2", [user("again please"), uses("Bash", { command: "deploy2 --login zebra-lamp-77 --now" }), errorResult("no user zebra-lamp-77 here"), uses("Write", { file_path: path.join(p, "zebra-lamp-77.txt") })]);
hook({ hook_event_name: "PostCompact", session_id: "prv-2", cwd: p, trigger: "auto", compact_summary: "The login zebra-lamp-77 works. Next: footer." });
t = allText(hd(p));
check("7  a private value stays hidden for the whole chat, also in the compaction summary", !t.includes("zebra-lamp-77") && /deploy2 --login/.test(t) && /Next: footer/.test(t), t.slice(-900));
check("7  ... and is not kept anywhere as text", !allText(DATA).includes("zebra-lamp-77"), "");

// ---- 8. old drafts ----------------------------------------------------------------------------------------------------------------
p = project("Old draft");
save(p, 1, full(rule("x")));
const shared = hd(p, ".handoff-draft.md");
w(shared, full(rule("STALEDRAFT from another chat")));
fs.utimesSync(shared, new Date(Date.now() - 7200e3), new Date(Date.now() - 7200e3));
tool("start", p, "--session", SID);
r = tool("save", p, "--session", SID, "--handoff", "2", "--confirmed");
check("8  a leftover draft from before is never saved", r.code === 1 && !/STALEDRAFT/.test(rd(hd(p, "RULES.md"))) && /older/.test(r.out), r.out);
w(shared, full(rule("FRESHDRAFT")));
r = tool("save", p, "--session", SID, "--handoff", "2", "--confirmed");
check("8  ... a new one under the old name still works", r.code === 0 && /FRESHDRAFT/.test(rd(hd(p, "RULES.md"))), r.out);

// ---- 9. a handoff.md edited by hand ---------------------------------------------------------------------------------------------------
p = project("By hand");
save(p, 1, full(rule("x"), { state: "OLDSTATE [verified]" }));
t = rd(hd(p, "handoff.md")).replace("OLDSTATE [verified]", "OLDSTATE [verified]\n\n---\nOLDTAIL after the line").replace(/^## 05 .*$/m, "## 5. Failures").replace(/^## 06 .*$/m, "## Next Step");
w(hd(p, "handoff.md"), t);
check("9  start shows the text after a line inside a section too", /OLDTAIL/.test(tool("start", p, "--session", SID).out), "");
r = save(p, 1, "@@ HANDOFF\n## 02 Current State\nNEWSTATE [verified]\n## 05 What Failed\n| New try | broke | - | Do not retry |\n## 06 Next Step\nNEWSTEP\n", { amend: true });
t = rd(hd(p, "handoff.md"));
check("9  adding to it: no old text stays next to the new", r.code === 0 && /NEWSTATE/.test(t) && !/OLDSTATE|OLDTAIL/.test(t) && /NEWSTEP/.test(t) && !/^Go on$/m.test(t), t);
check("9  ... and a renamed heading doesn't give a second section", (t.match(/^## .*(Failures|What Failed)/gm) || []).length === 1 && (t.match(/^## .*Next Step/gm) || []).length === 1 && /New try/.test(t) && /### Open Items/.test(t), t);
t = t.replace(/^## 04 [\s\S]*?(?=^## )/m, "");
w(hd(p, "handoff.md"), t);
save(p, 1, "@@ HANDOFF\n## 04 Changes Made\n- b.md: made [verified]\n", { amend: true });
t = rd(hd(p, "handoff.md"));
check("9  a section that is not there is added before the open items", t.indexOf("b.md: made") > 0 && t.indexOf("b.md: made") < t.indexOf("### Open Items"), t);

// ---- 10. rare moments -----------------------------------------------------------------------------------------------------------------------
p = project("Killed claim");
chat(p, "kil-1", [user("KILLEDONCE please")]);
toolWith(shimFile("kill", `const fs=require("fs"),o=fs.renameSync;fs.renameSync=function(a,b){if(/\\.done-/.test(String(b)))process.exit(9);return o.apply(this,arguments)};`), "claim", p);
for (const d of fs.readdirSync(path.join(DATA, "pending"))) if (/\.claiming-/.test(d)) fs.renameSync(path.join(DATA, "pending", d), path.join(DATA, "pending", d.replace(/\d+$/, String(Date.now() - 120000))));
tool("claim", p);
check("10 moving messages in was cut off right after adding them: they are not added twice", logOf(p).split("KILLEDONCE").length === 2 && !allText(path.join(DATA, "pending")).includes("KILLEDONCE"), logOf(p));
p = project("Short hint");
r = save(p, 1, full('R | "a real rule" | <who>, chat'));
check("10 a short hint left in a rule line is refused too", r.code === 1 && /a real rule/.test(r.out), r.out);
r = save(p, 1, full(rule("use <who> as the placeholder"), { state: "The path is built from <path> and <file> [verified]" }));
check("10 ... but such words in your own text are fine", r.code === 0 && /use <who> as the placeholder/.test(rd(hd(p, "RULES.md"))) && /from <path> and <file>/.test(rd(hd(p, "handoff.md"))), r.out);
const lock = hd(p, ".handoff-save.lock");
w(lock, ""); fs.utimesSync(lock, new Date(Date.now() - 5000), new Date(Date.now() - 5000));
r = save(p, 2, full(rule("after an empty lock")));
check("10 an empty lock file left by a crash doesn't block a save", r.code === 0, r.out);

// ---- links at the notes themselves (security check after the second review) ------------------------------------------------
const away = path.join(tmp, "away"); fs.mkdirSync(away, { recursive: true });
p = project("Linked history");
save(p, 1, full(rule("x")));
fs.rmSync(hd(p, "history"), { recursive: true, force: true }); fs.symlinkSync(away, hd(p, "history"), "junction");
r = save(p, 2, full(rule("LINKRULE")));
check("L  history/ is a link out of the project: save writes nothing, there or here", r.code === 1 && /history/.test(r.out) && /link/.test(r.out) && !fs.readdirSync(away).length && !/LINKRULE/.test(rd(hd(p, "RULES.md"))), r.out);
r = tool("archive", p);
check("L  ... and neither do the other commands", r.code === 1 && !fs.readdirSync(away).length, r.out);
check("L  ... and start stops and asks", /STOP AND ASK/.test(tool("start", p, "--session", SID).out) && /history/.test(tool("start", p, "--session", SID).out), "");
// Links to a file need special rights on Windows, so here the computer only says that RULES.md is one.
p = project("Linked rules");
save(p, 1, full(rule("x")));
const pretend = shimFile("pretend", `const fs=require("fs"),o=fs.realpathSync.native;const f=function(q,...a){return String(q).endsWith("RULES.md")?${JSON.stringify(path.join(away, "victim.txt"))}:o.call(this,q,...a)};fs.realpathSync.native=f;`);
r = save(p, 2, full(rule("LINKRULE")), { shim: pretend });
check("L  RULES.md is a link out of the project: save refuses", r.code === 1 && /RULES\.md/.test(r.out) && /link/.test(r.out), r.out);
p = project("Prepared temporary file");
save(p, 1, full(rule("x")));
const written = shimFile("written", `const fs=require("fs"),o=fs.writeFileSync;fs.writeFileSync=function(f,d,x){if(/(\\.tmp|\\.handoff-commit\\.json)$/.test(String(f))&&!(x&&x.flag==="wx"))fs.appendFileSync(${JSON.stringify(path.join(tmp, "unsafe.txt"))},f+"\\n");return o.apply(this,arguments)};`);
w(hd(p, "RULES.md.tmp"), "left over");
r = save(p, 2, full(rule("after a leftover")), { shim: written });
check("L  temporary files are always made new, never written through something that is already there", r.code === 0 && !fs.existsSync(path.join(tmp, "unsafe.txt")) && /after a leftover/.test(rd(hd(p, "RULES.md"))), r.out + rd(path.join(tmp, "unsafe.txt")));

// A link inside those folders, also one that points to nothing yet.
const nowhere = path.join(tmp, "nowhere");
const deadLink = (at) => { fs.mkdirSync(nowhere, { recursive: true }); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(nowhere, at, "junction"); fs.rmdirSync(nowhere); };
p = project("Link in history");
save(p, 1, full(rule("x"), { state: "STATEONE [verified]" }));
deadLink(hd(p, "history/handoff-s1.md"));
r = save(p, 2, full(rule("y")));
check("L  a link in history/ at the name of the next copy: another name is used, nothing is written through it", r.code === 0 && !fs.existsSync(nowhere) && /STATEONE/.test(rd(hd(p, "history/handoff-s1-2.md"))), r.out);
p = project("Link in case study");
save(p, 1, full(rule("x"))); w(path.join(tmp, "shot.png"), "PNGDATA");
const away2 = path.join(tmp, "away2"); fs.mkdirSync(away2); fs.mkdirSync(hd(p, "case-study"), { recursive: true }); fs.symlinkSync(away2, hd(p, "case-study/session-1"), "junction");
r = tool("snapshot", p, "1", path.join(tmp, "shot.png"), "a.png");
check("L  a linked session folder in case-study/: the image is not copied to that place", r.code === 1 && !fs.readdirSync(away2).length && /link/.test(r.out), r.out);
const flags = shimFile("flags", `const fs=require("fs"),o=fs.copyFileSync;fs.copyFileSync=function(a,b,m){if(!(m&fs.constants.COPYFILE_EXCL))fs.appendFileSync(${JSON.stringify(path.join(tmp, "overwrites.txt"))},b+"\\n");return o.apply(this,arguments)};`);
p = project("Copies");
chat(p, "cpy-1", [user("hello")]);
hook({ hook_event_name: "PostCompact", session_id: "cpy-1", cwd: p, trigger: "auto", compact_summary: "COPIEDSUMMARY" });
save(p, 1, full(rule("x")), { shim: flags }); save(p, 2, full(rule("y")), { shim: flags }); toolWith(flags, "snapshot", p, "1", path.join(tmp, "shot.png"), "b.png");
check("L  every copy is made as a new file, never over something that is there", /COPIEDSUMMARY/.test(allText(hd(p, "compacts"))) && rd(hd(p, "case-study/session-1/b.png")) === "PNGDATA" && !fs.existsSync(path.join(tmp, "overwrites.txt")), rd(path.join(tmp, "overwrites.txt")));

finish("Fixes from the second review");
