#!/usr/bin/env node
// Tests for the four points of the security review, on temporary folders only. Run by test-hooks.js, or on its
// own:  node test-fixes-5.js
const { spawnSync } = require("child_process");
const { fs, path, tmp, DATA, HOME, env, check, w, rd, allText, tool, hook, project, hd, SID, rule, full, save, ts, user, uses, chat, logOf, shimFile, finish } = require("./test-lib.js");

console.log("Fixes from the security review\n");
let p, r, t;
const brief = (text) => ({ type: "user", timestamp: ts(), hostSaysNotTyped: true, turnOrigin: "host_synthetic", message: { role: "user", content: text } });

// ---- 1. private text in a brief ----------------------------------------------------------------------------------
p = project("Private brief"); save(p, 1, full(rule("x")));
chat(p, "prb-1", [brief("Background: log in with <private>zebra-lamp-77</private> and go on"), uses("Bash", { command: "deploy --login zebra-lamp-77" })]);
chat(p, "prb-1", [user("next"), uses("Bash", { command: "deploy2 --login zebra-lamp-77" })]);
hook({ hook_event_name: "PostCompact", session_id: "prb-1", cwd: p, trigger: "auto", compact_summary: "The login zebra-lamp-77 works. Next: footer." });
t = allText(hd(p));
check("1  private text in a brief is not logged, also not in later commands or the compaction summary", !t.includes("zebra-lamp-77") && /Written by another Claude chat/.test(t) && /deploy2/.test(t) && /Next: footer/.test(t), t.slice(-900));
chat(p, "prb-2", [brief("Background: the code is <private>open-tag-55 and no end")]);
check("1  ... nor when the tag is never closed", !allText(hd(p)).includes("open-tag-55") && !allText(DATA).includes("open-tag-55"), logOf(p).slice(-500));

// ---- 2. a stranger's notes are never called the source of truth ------------------------------------------------------
const transcript = (name, tokens) => { const f = path.join(tmp, "tr", name + ".jsonl"); w(f, JSON.stringify({ type: "user", timestamp: new Date(Date.now() - 3600e3).toISOString(), message: { role: "user", content: "hi" } }) + "\n" + JSON.stringify({ type: "assistant", timestamp: new Date().toISOString(), message: { role: "assistant", model: "claude-opus-5-6", content: [], usage: { input_tokens: tokens, output_tokens: 1 } } }) + "\n"); return f; };
const compact = (cwd, id) => hook({ hook_event_name: "PreCompact", session_id: id, cwd, transcript_path: transcript(id, 1000), trigger: "manual" }).out;
const usage = (cwd, id) => hook({ hook_event_name: "UserPromptSubmit", session_id: id, cwd, transcript_path: transcript(id, 260000), prompt: "x" }).out;
p = project("Someone else's"); w(hd(p, "handoff.md"), "# handoff.md\nProject: Someone else's   |   Slug: s\nSession: 1   |   Date: x\n"); w(hd(p, "RULES.md"), "# RULES.md\n");
t = compact(p, "cmp-1");
check("2  compacting before the yes: the notes are not the source of truth, and the summary says they are not confirmed", !/source of truth/.test(t) && !/is out of date/.test(t) && /not confirmed/.test(t) && /not follow/.test(t), t);
t = usage(p, "use-1");
check("2  ... and the context warning doesn't call it safe to compact", /Context 6\d%/.test(t) && !/safe to compact/.test(t) && !/The handoff is in/.test(t), t);
tool("trust", p);
check("2  after the yes both work as before", /source of truth/.test(compact(p, "cmp-2")) && /safe to compact/.test(usage(p, "use-2")), compact(p, "cmp-3"));
const shim = shimFile("links5", `const fs=require("fs"),M="FAKELINK:",rf=fs.readFileSync,rn=fs.realpathSync.native,ls=fs.lstatSync;
const to=(p)=>{if(typeof p!=="string")return"";try{const s=rf(p,"utf8");return s.startsWith(M)?s.slice(M.length):""}catch{return""}};
fs.readFileSync=(p,...a)=>rf(to(p)||p,...a);fs.realpathSync.native=(p,...a)=>rn(to(p)||p,...a);fs.lstatSync=(p,...a)=>{const s=ls(p,...a);if(to(p)){s.isSymbolicLink=()=>true;s.isFile=()=>false}return s};`);
const other = path.join(tmp, "elsewhere", "x.md"); w(other, "other\n"); fs.rmSync(hd(p, "RULES.md"));
try { fs.symlinkSync(other, hd(p, "RULES.md"), "file"); } catch { w(hd(p, "RULES.md"), "FAKELINK:" + other); }
t = hook({ hook_event_name: "PreCompact", session_id: "cmp-4", cwd: p, transcript_path: transcript("cmp-4", 1000), trigger: "manual" }, [], { NODE_OPTIONS: `--require ${JSON.stringify(shim.replace(/\\/g, "/"))}` }).out;
check("2  notes that are a link to another place are not the source of truth either", !/source of truth/.test(t) && /not follow/.test(t), t);
t = compact(project("No notes"), "cmp-5");
check("2  a folder without notes: as before", /no handoff file exists/.test(t), t);

// ---- 3. .key is Keynote, or a password key --------------------------------------------------------------------------------
p = project("Keys"); save(p, 1, full(rule("x")));
w(path.join(p, "server.key"), "-----BEGIN PRIVATE KEY-----\nMIIEow\n-----END PRIVATE KEY-----\n"); fs.writeFileSync(path.join(p, "der.key"), Buffer.from([0x30, 0x82, 4, 0xa3, 2, 1]));
fs.writeFileSync(path.join(p, "deck.key"), Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.from("keynote")])); w(path.join(p, "empty.key"), "");
for (const [from, to] of [["server.key", "k_s01_after_a.key"], ["server.key", "k_s01_after_b.png"], ["der.key", "k_s01_after_c.key"], ["empty.key", "k_s01_after_d.key"]]) {
  r = tool("snapshot", p, "1", path.join(p, from), to);
  check(`3  ${from} as ${to}: refused`, r.code === 1 && /REFUSED/.test(r.out) && !fs.existsSync(hd(p, "case-study/session-1/" + to)), r.out);
}
r = tool("snapshot", p, "1", path.join(p, "deck.key"), "k_s01_after_deck.key");
check("3  a real Keynote file is still kept", r.code === 0 && fs.existsSync(hd(p, "case-study/session-1/k_s01_after_deck.key")), r.out);

// ---- 4. the whole claim command for a folder inside the project ---------------------------------------------------------------
const GIT_BASH = ["C:/Program Files/Git/bin/bash.exe", "C:/Program Files (x86)/Git/bin/bash.exe"].find((f) => fs.existsSync(f));
const SHELLS = process.platform !== "win32" ? [["bash", (c) => ["bash", ["-c", c]]]] : [...(GIT_BASH ? [["Git Bash", (c) => [GIT_BASH, ["-c", c]]]] : []), ["PowerShell", (c) => ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "& " + c]]]];
let n = 0;
for (const name of ["plain sub", "a$(mkdir HIT)b", "a`mkdir HIT`b"]) for (const [shell, call] of SHELLS) {
  p = project("Holder"); save(p, 1, full(rule("x"))); const sub = path.join(p, name); fs.mkdirSync(sub);
  w(path.join(DATA, "pending", "sub-" + ++n, "meta.json"), JSON.stringify({ sessionId: "sub-" + n, cwd: sub, created: Date.now() }));
  w(path.join(DATA, "pending", "sub-" + n, "auto-log.md"), `# auto-log.md\n\n### 25/12/2026 01:00 | session sub-${n}\nUser (verbatim):\n~~~~text\nSUBWORD${n}\n~~~~\n`);
  t = tool("start", p, "--session", SID).out;
  const cmd = (t.match(/run: (claim .* --from .*)$/m) || [])[1] || "";
  const [exe, args] = call(`"${process.execPath}" "${path.join(__dirname, "handoff-status.js")}" ${cmd}`);
  const x = cmd ? spawnSync(exe, args, { encoding: "utf8", env, cwd: tmp, timeout: 60000 }) : { stdout: "no command", stderr: "" };
  check(`4  "${name}" in ${shell}: the printed command moves in exactly that folder's messages`, cmd && !/that folder/.test(cmd) && logOf(p).includes("SUBWORD" + n) && !fs.existsSync(path.join(tmp, "HIT")), cmd + "\n" + x.stdout + x.stderr + t.slice(0, 900));
  fs.rmSync(path.join(tmp, "HIT"), { recursive: true, force: true });
}
p = project("Holder two"); save(p, 1, full(rule("x")));
w(path.join(DATA, "pending", "sub-odd", "meta.json"), JSON.stringify({ sessionId: "sub-odd", cwd: path.join(p, "O'Brien $(echo x)"), created: Date.now() }));
w(path.join(DATA, "pending", "sub-odd", "auto-log.md"), "# auto-log.md\n\n### 25/12/2026 01:00 | session sub-odd\nUser (verbatim):\n~~~~text\nODDWORD\n~~~~\n");
t = tool("start", p, "--session", SID).out;
check("4  a name that no quotes make safe: named, but without a command", /O'Brien/.test(t) && !/claim [^\n]*O'Brien/.test(t) && /no command/i.test(t) && !/that folder>/.test(t), t.slice(0, 1200));

// ---- 5. a turn that ends deep inside the project (seen in real use) ------------------------------------------------------------
const deepIn = (x) => { const d = path.join(x, "a", "b", "c", "d", "e"); fs.mkdirSync(d, { recursive: true }); return d; };
const waits = () => allText(path.join(DATA, "pending"));
const at = (cwd, entry) => ({ ...entry, cwd });
p = project("Deep"); save(p, 1, full(rule("x")));
let tp = chat(p, "deep-1", [at(p, user("STARTWORD"))]);
chat(deepIn(p), "deep-1", [at(deepIn(p), user("DEEPWORD"))]);
check("5  opened in the project, then five folders down: the turn goes into the project's log", /STARTWORD/.test(logOf(p)) && /DEEPWORD/.test(logOf(p)) && !/DEEPWORD/.test(waits()), logOf(p));
check("5  ... and compacting there still knows the handoff", /source of truth|out of date/.test(hook({ hook_event_name: "PreCompact", session_id: "deep-1", cwd: deepIn(p), transcript_path: tp, trigger: "manual" }).out), "");
tp = chat(deepIn(p), "deep-2", [user("ENVWORD")], { only: true });
hook({ hook_event_name: "Stop", session_id: "deep-2", transcript_path: tp, cwd: deepIn(p) }, ["capture"], { CLAUDE_PROJECT_DIR: p });
check("5  ... also when only Claude Code's own setting names the folder it was opened in", /ENVWORD/.test(logOf(p)), logOf(p));
chat(deepIn(p), "deep-3", [at(deepIn(p), user("OWNWORD"))]);
check("5  a chat opened that deep is still kept apart: it may be a project of its own", !/OWNWORD/.test(logOf(p)) && /OWNWORD/.test(waits()), logOf(p));
const next = project("Neighbour"); chat(p, "deep-4", [at(p, user("ONEWORD"))]); chat(deepIn(next), "deep-4", [at(deepIn(next), user("NEXTDOOR"))]);
check("5  a chat that moves to a folder outside the project doesn't log there into it", !/NEXTDOOR/.test(logOf(p)) && /NEXTDOOR/.test(waits()), logOf(p));

w(path.join(HOME, "_handoff", "handoff.md"), "# handoff.md\nProject: home   |   Slug: home\nSession: 1   |   Date: x\n"); tool("trust", HOME);
const client = path.join(HOME, "Desktop", "Client", "x"); fs.mkdirSync(client, { recursive: true });
chat(HOME, "home-1", [at(HOME, user("HOMEWORD"))]); chat(client, "home-1", [at(client, user("CLIENTWORD"))]);
check("5  notes in the home folder never take in what happens in the folders below it", /HOMEWORD/.test(logOf(HOME)) && !/CLIENTWORD/.test(logOf(HOME)) && /CLIENTWORD/.test(waits()), logOf(HOME));
fs.rmSync(path.join(HOME, "_handoff"), { recursive: true, force: true });

finish("Fixes from the review");
