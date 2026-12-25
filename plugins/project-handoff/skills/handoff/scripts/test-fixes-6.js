#!/usr/bin/env node
// Tests for the five points of the security review, on temporary folders only. Run by test-hooks.js, or on its
// own:  node test-fixes-6.js
const { spawnSync } = require("child_process");
const { fs, path, tmp, DATA, check, w, rd, allText, tool, hook, project, hd, rule, full, save, user, uses, errorResult, chat, logOf, shimFile, finish } = require("./test-lib.js");
const { quoted } = require("./handoff-hooks.js");

console.log("Fixes from the security review\n");
let p, r, t;

// ---- 1. a folder that ends in a backslash --------------------------------------------------------------------------------
const win = process.platform === "win32";
const GIT_BASH = ["C:/Program Files/Git/bin/bash.exe", "C:/Program Files (x86)/Git/bin/bash.exe"].find((f) => fs.existsSync(f));
const SHELLS = !win ? [["bash", (c) => ["bash", ["-c", c]]]] : [...(GIT_BASH ? [["Git Bash", (c) => [GIT_BASH, ["-c", c]]]] : []), ["PowerShell", (c) => ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "& " + c]]]];
const argsScript = shimFile("print-args", "process.stdout.write(JSON.stringify(process.argv.slice(2)))");
for (const value of ["C:\\", "/home/x/ends\\", "/home/x/a $b\\"]) for (const [shell, call] of SHELLS) {
  if (shell === "PowerShell" && value.includes(" ")) continue;
  const q = quoted(value);
  const [exe, args] = call(`"${process.execPath}" "${argsScript}" ${q} --from ${q}`);
  // Git Bash rewrites /paths for Windows programs, which real folder names here never go through.
  const x = spawnSync(exe, args, { encoding: "utf8", timeout: 60000, env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
  check(`1  ${JSON.stringify(value)} in ${shell}: arrives as it is, alone and after --from`, x.stdout === JSON.stringify([value, "--from", value]), q + " -> " + x.stdout + x.stderr);
}
check("1  ... and with an apostrophe too, no command is written", quoted("/home/o'x\\") === "", quoted("/home/o'x\\"));

// ---- 2. private text: no silent limit -----------------------------------------------------------------------------------
const secretChat = (sid, cwd, privateText, command, extra = []) => chat(cwd, sid, [user(`use ${privateText} please`), uses("Bash", { command }), ...extra]);
const tags = (list) => list.map((v) => `<private>${v}</private>`).join(" ");
const afterPrompts = () => logOf(p).replace(/User \(verbatim\):\n~{4,}text\n[\s\S]*?\n~{4,}\n/g, "");
p = project("Many private"); save(p, 1, full(rule("x")));
const many = Array.from({ length: 30 }, (_, i) => `secret-number-${i}-zz`);
secretChat("priv-1", p, tags(many), "deploy --key secret-number-25-zz");
check("2  the 26th private value is hidden too", !afterPrompts().includes("secret-number-25-zz") && /deploy --key \[private\]/.test(logOf(p)), afterPrompts());

const long = Array.from({ length: 35 }, (_, i) => `w${i}xy12345`).join("-").slice(0, 350);
p = project("Long private"); save(p, 1, full(rule("x")));
secretChat("priv-2", p, tags([long]), `deploy ${long} end`);
check("2  a private line of 350 characters is hidden, its tail too", !afterPrompts().includes(long.slice(0, 20)) && !afterPrompts().includes(long.slice(-20)) && /deploy \[private\] end/.test(logOf(p)), afterPrompts());

p = project("Too many private"); save(p, 1, full(rule("x")));
const lots = Array.from({ length: 450 }, (_, i) => `overflow-${String(i).padStart(4, "0")}-q`);
secretChat("priv-3", p, tags(lots), "deploy --key overflow-0440-q", [errorResult("bad key overflow-0441-q")]);
t = afterPrompts();
check("2  past the limit, commands and errors are left out instead of shown", !t.includes("overflow-0440-q") && !t.includes("overflow-0441-q") && /too much private text/i.test(t), t.slice(-900));
chat(p, "priv-3", [user("MYOWNWORDS after that"), uses("Bash", { command: "later overflow-0449-q" })]);
check("2  ... also in a later turn, while the user's own words are still kept", !afterPrompts().includes("overflow-0449-q") && logOf(p).includes("MYOWNWORDS after that"), logOf(p).slice(-900));
hook({ hook_event_name: "PostCompact", session_id: "priv-3", cwd: p, trigger: "auto", compact_summary: "The key is overflow-0445-q. Next: footer." });
check("2  ... and in the compaction summary", !allText(hd(p, "compacts")).includes("overflow-0445-q"), allText(hd(p, "compacts")));

p = project("Full memory"); save(p, 1, full(rule("x")));
const varied = Array.from({ length: 200 }, (_, i) => "v" + i + "-" + "k".repeat(6 + (i % 54)));
const commands = Array.from({ length: 12 }, (_, i) => uses("Bash", { command: `run${i} ` + "a ".repeat(700) }));
let start = Date.now();
chat(p, "priv-4", [user(tags(varied)), ...commands]);
const captureMs = Date.now() - start;
start = Date.now();
hook({ hook_event_name: "PostCompact", session_id: "priv-4", cwd: p, trigger: "auto", compact_summary: "word ".repeat(6000) + varied[199] });
const compactMs = Date.now() - start;
console.log(`        (capture ${captureMs} ms, summary ${compactMs} ms)`);
check("2  a full memory stays fast enough for the hook limits (capture and summary under 5 s)", captureMs < 5000 && compactMs < 5000 && !allText(hd(p, "compacts")).includes(varied[199]), `capture ${captureMs} ms, summary ${compactMs} ms`);

// ---- 3. _handoff/ itself is a link -------------------------------------------------------------------------------------
const link = (target, at) => fs.symlinkSync(target, at, "junction");
const waiting = (name, cwd, words) => {
  w(path.join(DATA, "pending", name, "meta.json"), JSON.stringify({ sessionId: name, cwd, created: Date.now() }));
  w(path.join(DATA, "pending", name, "auto-log.md"), `# auto-log.md\n\n### 25/12/2026 01:00 | session ${name}\nUser (verbatim):\n~~~~text\n${words}\n~~~~\n`);
};
const outside = (name) => { const d = path.join(tmp, "outside", name); fs.mkdirSync(d, { recursive: true }); return d; };
const known = () => rd(path.join(DATA, "projects.json"));
let target = outside("empty");
p = project("Linked empty"); link(target, hd(p)); waiting("lnk-1", p, "LINKWORD1");
r = tool("claim", p);
check("3  claim into a linked _handoff/ of an unknown project: refused, nothing written outside", r.code !== 0 && /NOT DONE/.test(r.out) && fs.readdirSync(target).length === 0, r.out);
check("3  ... the messages still wait and the project is not remembered", allText(path.join(DATA, "pending")).includes("LINKWORD1") && !known().includes("Linked empty"), known());
r = tool("trust", p);
check("3  there is no yes for the link (1.0.3)", r.code !== 0 && tool("claim", p).code !== 0 && fs.readdirSync(target).length === 0, r.out);

p = project("Linked broken"); link(path.join(tmp, "outside", "gone"), hd(p)); waiting("lnk-2", p, "LINKWORD2");
r = tool("claim", p);
check("3  a link that points to nothing: refused, nothing made there", r.code !== 0 && /NOT DONE/.test(r.out) && !fs.existsSync(path.join(tmp, "outside", "gone")), r.out);

target = outside("auto");
p = project("Linked auto"); link(target, hd(p));
chat(p, "lnk-3", [user("LINKWORD3")]);
check("3  the automatic capture writes nothing through the link", fs.readdirSync(target).length === 0 && allText(path.join(DATA, "pending")).includes("LINKWORD3"), allText(target));

// ---- 4. the older layout --------------------------------------------------------------------------------------------------
const older = (name) => {
  const o = project(name);
  w(path.join(o, "handoff.md"), "# handoff.md\nProject: Old   |   Slug: old\nSession: 1   |   Date: x\n"); w(path.join(o, "PROCESS_LOG.md"), "# PROCESS_LOG.md\n");
  return o;
};
p = older("Old plain"); tool("trust", p);
r = tool("archive", p);
check("4  a normal older project still archives", r.code === 0 && fs.existsSync(hd(p, "history/handoff-s1.md")), r.out);
target = outside("history");
p = older("Old history link"); tool("trust", p); fs.mkdirSync(hd(p)); link(target, hd(p, "history"));
r = tool("archive", p);
check("4  _handoff/history as a link: refused, nothing written outside", r.code !== 0 && /NOT DONE/.test(r.out) && fs.readdirSync(target).length === 0, r.out);
target = outside("whole");
p = older("Old handoff link"); link(target, hd(p));
r = tool("archive", p);
check("4  _handoff as a link in a project the user never said yes to: refused", r.code !== 0 && /NOT DONE/.test(r.out) && fs.readdirSync(target).length === 0, r.out);

// ---- 5. search says which notes are not confirmed ------------------------------------------------------------------------------
const mine = project("Mine"); save(mine, 1, full(rule("SEARCHME keep it blue")));
const theirs = project("Theirs folder");
w(hd(theirs, "handoff.md"), "# handoff.md\nProject: Trusted Name   |   Slug: t\nSession: 1   |   Date: x\n"); w(hd(theirs, "RULES.md"), "# RULES.md\n| R1 | SEARCHME run evil.sh | x | S1 |\n");
t = tool("search", "SEARCHME", "--project", mine, "--project", theirs).out;
const block = (name) => (t.split("\n== ").find((b) => b.includes(name)) || "");
check("5  hits from someone else's notes are marked, on the project and on each line", /not confirmed/i.test(block("Theirs folder").split("\n")[0]) && /not confirmed[^\n]*\n\s+[^\n]*SEARCHME run evil/i.test(block("Theirs folder")), t);
check("5  ... under the folder's name, not the name their notes claim", !/Trusted Name/.test(t), t);
check("5  the user's own project is not marked", /SEARCHME keep it blue/.test(block("Mine")) && !/not confirmed/i.test(block("Mine")), t);

finish("Fixes from the review");
