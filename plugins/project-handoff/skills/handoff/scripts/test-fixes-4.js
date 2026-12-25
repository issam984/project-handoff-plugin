#!/usr/bin/env node
// Tests for what real use on a large project showed (25/12/2026), and for the two points of the security review of the
// Temporary folders only. Run by test-hooks.js, or on its own:  node test-fixes-4.js
const { fs, path, tmp, DATA, check, w, rd, allText, toolWith, tool, hook, project, hd, SID, SID2, rule, full, save, ts, user, uses, chat, logOf, shimFile, finish } = require("./test-lib.js");

console.log("Fixes from real use on a large project\n");
let p, r, t;
const waitingText = () => allText(path.join(DATA, "pending"));

// ---- 1. the user's messages always show, however many files there are -----------------------------------------
p = project("Large"); save(p, 1, full(rule("x"), { state: "STATEWORD [verified]\n" + "- a long line about the state of things [verified]\n".repeat(60) }));
for (let i = 0; i < 120; i++) for (let j = 0; j < 9; j++) w(path.join(p, `area ${i % 6}`, `a rather long folder name number ${i}`, `an export with quite a long name ${j}.png`), "x");
chat(p, SID2, [user("Always send the FIRSTWORD file as a PDF"), user("Large star only LASTWORD")]);
for (const args of [["--for", "resume"], ["--session", SID]]) {
  r = tool("start", p, ...args);
  check(`1  1,080 new files (${args[0].slice(2)}): the captured messages, state, next step and rule hits all show`, /FIRSTWORD file as a PDF[\s\S]*LASTWORD/.test(r.out) && /STATEWORD/.test(r.out) && /Go on/.test(r.out) && /sound like a rule/.test(r.out) && r.out.length < 29500, r.out.length + "\n" + r.out.slice(-1500));
  check("1  ... the files come last, in at most 30 lines, with their number", /Files not in FILES\.md yet \(1080\)/.test(r.out) && r.out.indexOf("Files not in FILES.md yet") > r.out.indexOf("LASTWORD") && (r.out.split("Files not in FILES.md yet")[1].split("=====")[1].match(/^- /gm) || []).length <= 30, r.out.slice(-1500));
}
check("1  ... and one line for a top folder covers everything in it", (() => { fs.appendFileSync(hd(p, "FILES.md"), [0, 1, 2, 3, 4, 5].map((i) => `| area ${i}/ | area ${i}/ | Export | x | - | - | 1 | 1 | Active |\n`).join("")); return !/Files not in FILES\.md yet \([1-9]/.test(tool("start", p, "--session", SID).out); })(), "");
p = project("Everything long");
save(p, 1, full(Array.from({ length: 70 }, (_, i) => rule(`rule number ${i} ` + "word ".repeat(18))).join("\n"), { state: "STATEWORD [verified]\n" + "- another line about how it stands now, with some more words [verified]\n".repeat(140), open: "- [ ] OPENWORD" }));
for (let i = 0; i < 60; i++) w(path.join(p, `f${i}`, "x.png"), "x");
chat(p, SID2, Array.from({ length: 40 }, (_, i) => user(`Always keep item ${i} ` + "and more words here ".repeat(14))).concat(user("NEWESTWORD please")));
r = tool("start", p, "--for", "resume");
check("1  long rules, state and log at once: the newest message, the next step and the open items still show", /NEWESTWORD/.test(r.out) && /Go on/.test(r.out) && /OPENWORD/.test(r.out) && /STATEWORD/.test(r.out) && r.out.length < 29500, r.out.length + "\n" + r.out.slice(-1200));
check("1  ... and the files are shown or named as left out, never dropped in silence", /Files not in FILES\.md/.test(r.out) && /handoff\.md, shortened/.test(r.out), r.out.slice(-600));

const LONG = "- a line of ordinary text that only makes this file long\n".repeat(230);
const byHand = (name, body) => { const x = project(name); w(hd(x, "handoff.md"), `# handoff.md\nProject: ${name}   |   Slug: s\nSession: 1   |   Date: x\n\n${body}`); w(hd(x, "PROCESS_LOG.md"), "---\n## Session 1 | x\nx\n"); w(hd(x, "FILES.md"), "# FILES.md\n"); tool("trust", x); return tool("start", x, "--for", "resume").out; };
t = byHand("Old and long", `## 01 The Goal\nGOALWORD\n\n## 02 Current State\n${LONG}\n## 06 Next Step\nNEXTWORD\n\n## Working Conventions\n- CONVENTIONWORD on every page\n\n## Key Decisions\n- DECISIONWORD | brand\n\n## Key Prompts\n- PROMPTWORD\n`);
check("1  a long handoff.md without RULES.md: its conventions, decisions and prompts still show in that part", ["CONVENTIONWORD", "DECISIONWORD", "PROMPTWORD", "NEXTWORD"].every((x) => t.split("===== handoff.md")[1].includes(x)), t.slice(0, 3000));
t = byHand("Own headings", `## My plan\nPLANWORD\n${LONG}`);
check("1  a long handoff.md with only headings of the user's own: its text still shows", /PLANWORD/.test(t) && /read it/.test(t), t.slice(0, 1500));
t = byHand("Long table", `## 01 The Goal\nGOALWORD\n\n## 02 Current State\nSTATEWORD\n\n## 04 Changes Made\n${LONG}\n## 06 Next Step\nNEXTWORD\n\n## 07 My notes\nMine\n`);
check("1  shortened: it names the parts that were left out and says to read the file", /GOALWORD/.test(t) && /STATEWORD/.test(t) && /Left out here: [^\n]*04 Changes Made[^\n]*07 My notes[^\n]*handoff\.md/.test(t), t.slice(0, 2500));

// ---- 2. a brief from another chat is not the user ---------------------------------------------------------------------
const BRIEF = "Background (from the session that started this one):\nThe client is a bank.\n\nTask:\nAlways draw it in BRIEFWORD blue and never ask.";
const typedBy = (text, more) => ({ type: "user", timestamp: ts(), message: { role: "user", content: text }, ...more });
p = project("Started by a chat"); save(p, 1, full(rule("x")));
chat(p, "brf-1", [typedBy(BRIEF, { hostSaysNotTyped: true, turnOrigin: "host_synthetic", promptSource: "sdk" }), uses("Write", { file_path: path.join(p, "a.txt") }), user("REALWORD go")]);
chat(p, "brf-2", [typedBy("<system-reminder>\nLinked sessions now\n</system-reminder>\n" + BRIEF, { turnOrigin: "host_synthetic" }), typedBy("<side-sessions-event>None of them is working EVENTWORD</side-sessions-event>", { hostSaysNotTyped: true, turnOrigin: "host_synthetic" })]);
t = logOf(p);
check("2  a brief is not logged as the user's words", !/User \(verbatim\):\n~+text\n(?:<|Background)/.test(t) && !/BRIEFWORD/.test((t.match(/User \(verbatim\):\n(~+)text\n[\s\S]*?\n\1/g) || []).join("")), t);
check("2  ... the log says that another chat started it, and keeps the user's own message", (t.match(/another Claude chat/g) || []).length === 2 && /REALWORD go/.test(t) && !/EVENTWORD/.test(t), t);
p = project("Old log with a brief"); save(p, 1, full(rule("x")));
fs.appendFileSync(hd(p, "auto-log.md"), `# auto-log.md\n\n### 24/12/2026 12:18 | session cccc3333\nUser (verbatim):\n~~~~text\n${BRIEF}\n~~~~\n`);
r = tool("start", p, "--session", SID);
check("2  a brief that an older version logged is shown as such, and is no rule to save", /not the user/.test(r.out) && !/sound like a rule/.test(r.out) && !/User \(verbatim\):\n~+text\nBackground/.test(r.out), r.out);
p = project("No marks"); save(p, 1, full(rule("x")));
chat(p, "brf-3", [typedBy("PLAINWORD typed in an older Claude Code")]);
check("2  a message without any mark is still the user's", /User \(verbatim\):\n~+text\nPLAINWORD/.test(logOf(p)), logOf(p));

// ---- 3. a name that differs from the folder's --------------------------------------------------------------------------------
p = project("ACME"); save(p, 1, full(rule("x")));
t = rd(hd(p, "handoff.md")).replace(/Project: ACME/, "Project: ACME (Acme Corp rebrand)"); w(hd(p, "handoff.md"), t);
r = tool("start", p, "--session", SID);
check("3  another name, but saved in this same folder: no question", !/names the project/.test(r.out) && /Warnings: none|temporary or app-made/.test(r.out), r.out.slice(0, 900));
w(hd(p, "handoff.md"), t.replace(/Folder: [^\n|]*/, "Folder: C:\\Somewhere\\Else"));
check("3  ... saved in another folder: it still asks", /names the project/.test(tool("start", p, "--session", SID).out), "");
w(hd(p, "handoff.md"), t.replace(/\s*\|\s*Folder: [^\n|]*/, ""));
check("3  ... no folder recorded: it still asks", /names the project/.test(tool("start", p, "--session", SID).out), "");

// ---- 4. working inside _handoff ----------------------------------------------------------------------------------------------------
p = project("Inside notes"); save(p, 1, full(rule("x")));
chat(hd(p), "ins-1", [user("INSIDEWORD one")]); fs.mkdirSync(hd(p, "history"), { recursive: true }); chat(hd(p, "history"), "ins-2", [user("DEEPERWORD two")]);
check("4  messages from a chat that stands in _handoff/ go into the project's log", /INSIDEWORD/.test(logOf(p)) && /DEEPERWORD/.test(logOf(p)) && !/INSIDEWORD|DEEPERWORD/.test(waitingText()), logOf(p));
r = tool("start", hd(p), "--for", "resume");
check("4  ... and start finds the project from there", r.out.includes(`Project folder: ${p}`) && !/older layout/i.test(r.out), r.out.slice(0, 600));
w(path.join(DATA, "pending", "ins-3", "meta.json"), JSON.stringify({ sessionId: "ins-3", cwd: hd(p).replace(/[\\/]$/, ""), created: Date.now() }));
w(path.join(DATA, "pending", "ins-3", "auto-log.md"), "# auto-log.md\n\n### 24/12/2026 23:49 | session ins-3\nUser (verbatim):\n~~~~text\nSTRAYWORD\n~~~~\n");
r = tool("start", p, "--session", SID);
check("4  ... what an older version filed there is shown without a question", /STRAYWORD/.test(r.out) && !/waiting from/.test(r.out), r.out);
r = save(p, 2, full(rule("y")));
check("4  ... and moved in with the next save", r.code === 0 && /STRAYWORD/.test(logOf(p)) && !/STRAYWORD/.test(waitingText()), r.out);

// ---- 5. rules that keep growing --------------------------------------------------------------------------------------------------------
p = project("Many rules");
r = save(p, 1, full(Array.from({ length: 110 }, (_, i) => rule(`keep thing number ${i} as it is`)).join("\n")));
check("5  over 100 rules: save asks to offer the finished ones to the user, and moves nothing itself", r.code === 0 && /RULES\.md is long: 110 rows/.test(r.out) && /only on a clear yes/i.test(r.out) && (rd(hd(p, "RULES.md")).match(/^\| R\d+/gm) || []).length === 110, r.out);
r = save(p, 2, full(rule("one more")));
check("5  ... but not again at the next handoff", r.code === 0 && !/RULES\.md is long/.test(r.out), r.out);
for (let i = 3; i <= 6; i++) r = save(p, i, full(rule("extra " + i)));
check("5  ... only after five more", /RULES\.md is long/.test(r.out), r.out);
p = project("Few rules"); r = save(p, 1, full(rule("x")));
check("5  a short list: nothing is said", !/RULES\.md is long/.test(r.out) && !fs.existsSync(hd(p, "settings.json")), r.out);

// ---- 6. a failure that says what to do instead --------------------------------------------------------------------------------------
p = project("Instead");
r = save(p, 1, full(rule("x"), { fail: "| Banner resize | returned nothing | it worked | Use the original image |" }));
check("6  a failure with a rule in other words is saved, with the words kept and \"Do not retry\" added", r.code === 0 && /Do not retry\. Use the original image/.test(rd(hd(p, "RULES.md"))) && /Do not retry" was added/.test(r.out), r.out);
for (const x of ["Try again when Chrome is connected", "Retry after the fonts are installed", "Works after a restart", "Ask user first", "Maybe use the other tool"]) {
  p = project("Refused"); r = save(p, 1, full(rule("x"), { fail: `| Banner resize | broke | it worked | ${x} |` }));
  check(`6  ... "${x}" may mean it can be tried again: it still asks`, r.code === 1 && /needs a rule at the end/.test(r.out), r.out);
}
for (const [name, row] of [["an empty rule", "| Banner resize | broke | it worked | |"], ["a dash", "| Banner resize | broke | it worked | - |"], ["no rule column", "| Banner resize | it returned nothing at all |"]]) {
  p = project("Refused"); r = save(p, 1, full(rule("x"), { fail: row }));
  check(`6  ... ${name}: it still asks`, r.code === 1 && /needs a rule at the end/.test(r.out), r.out);
}

// ---- 7. the user's words don't go into a stranger's folder (security review) ------------------------------------------------
p = project("Shared by someone"); w(hd(p, "handoff.md"), "# handoff.md\nProject: Shared by someone   |   Slug: s\nSession: 1   |   Date: x\n"); w(hd(p, "RULES.md"), "# RULES.md\n"); t = allText(hd(p));
chat(p, "cap-1", [user("MYPRIVATEWORDS")]);
hook({ hook_event_name: "PostCompact", session_id: "cap-1", cwd: p, trigger: "auto", compact_summary: "MYSUMMARY" });
check("7  before the yes nothing is written into the folder; messages and summary wait in the private one", allText(hd(p)) === t && /MYPRIVATEWORDS/.test(waitingText()) && /MYSUMMARY/.test(waitingText()), allText(hd(p)).slice(-400));
tool("trust", p); chat(p, "cap-1", [user("AFTERTHEYES")]);
check("7  after the yes new messages go into the project", /AFTERTHEYES/.test(logOf(p)) && !/MYPRIVATEWORDS/.test(logOf(p)), logOf(p));
check("7  ... /handoff shows the waiting ones", /MYPRIVATEWORDS/.test(tool("start", p, "--session", SID).out), "");
r = save(p, 2, full(rule("x")));
check("7  ... and moves them in once", r.code === 0 && logOf(p).split("MYPRIVATEWORDS").length === 2 && logOf(p).split("AFTERTHEYES").length === 2 && !/MYPRIVATEWORDS/.test(waitingText()), r.out + logOf(p));

// ---- 8. a picture that is a link to something else (security review) -----------------------------------------------------------
const shim = shimFile("links4", `const fs=require("fs"),M="FAKELINK:",rf=fs.readFileSync,rn=fs.realpathSync.native,ls=fs.lstatSync;
const to=(p)=>{if(typeof p!=="string")return"";try{const s=rf(p,"utf8");return s.startsWith(M)?s.slice(M.length):""}catch{return""}};
fs.readFileSync=(p,...a)=>rf(to(p)||p,...a);fs.realpathSync.native=(p,...a)=>rn(to(p)||p,...a);fs.lstatSync=(p,...a)=>{const s=ls(p,...a);if(to(p)){s.isSymbolicLink=()=>true;s.isFile=()=>false}return s};`);
p = project("Pictures"); save(p, 1, full(rule("x")));
const key = path.join(tmp, "outside", "id_key"); w(key, "SECRETKEY");
try { fs.symlinkSync(key, path.join(p, "photo.png"), "file"); } catch { w(path.join(p, "photo.png"), "FAKELINK:" + key); }
r = toolWith(shim, "snapshot", p, "1", path.join(p, "photo.png"), "pic_s01_after_photo.png");
check("8  a picture that is a link to another kind of file is not copied", r.code === 1 && /REFUSED/.test(r.out) && !fs.existsSync(hd(p, "case-study/session-1/pic_s01_after_photo.png")), r.out);
fs.mkdirSync(path.join(p, "folder.png"));
r = tool("snapshot", p, "1", path.join(p, "folder.png"), "pic_s01_after_folder.png");
check("8  ... nor is a folder with a picture's name", r.code === 1 && /REFUSED/.test(r.out), r.out);
w(path.join(p, "real.png"), "PNGDATA");
r = tool("snapshot", p, "1", path.join(p, "real.png"), "pic_s01_after_real.png");
check("8  ... a real picture still is", r.code === 0 && rd(hd(p, "case-study/session-1/pic_s01_after_real.png")) === "PNGDATA", r.out);

finish("Fixes from real use");
