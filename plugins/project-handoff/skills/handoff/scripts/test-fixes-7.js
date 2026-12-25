#!/usr/bin/env node
// Tests for the three points of the security review of 1.0.0, on temporary folders only. Run by test-hooks.js, or on its
// own:  node test-fixes-7.js
const { fs, path, tmp, DATA, check, w, rd, allText, tool, hook, project, hd, rule, full, save, user, uses, errorResult, chat, logOf, finish } = require("./test-lib.js");

console.log("Fixes from the security review of 1.0.0\n");
let p, r, t;
const link = (target, at) => fs.symlinkSync(target, at, "junction");
const outside = (name) => { const d = path.join(tmp, "outside", name); fs.mkdirSync(d, { recursive: true }); return d; };
const known = () => rd(path.join(DATA, "projects.json"));
const waiting = (name, cwd, words) => {
  w(path.join(DATA, "pending", name, "meta.json"), JSON.stringify({ sessionId: name, cwd, created: Date.now() }));
  w(path.join(DATA, "pending", name, "auto-log.md"), `# auto-log.md\n\n### 25/12/2026 01:00 | session ${name}\nUser (verbatim):\n~~~~text\n${words}\n~~~~\n`);
};
const notes = (dir, mark, name = "N") => { w(path.join(dir, "handoff.md"), `# handoff.md\nProject: ${name}   |   Slug: s\nSession: 1   |   Date: x\n\n## 06 Next Step\n${mark}\n`); w(path.join(dir, "RULES.md"), `# RULES.md\n| R1 | ${mark} | x | S1 |\n`); };

// ---- 1. a yes for the project is not a yes for a link added later -------------------------------------------------------
p = project("Trusted then linked"); save(p, 1, full(rule("x")));
let target = outside("later"); notes(target, "OUTSIDEMARK");
fs.rmSync(hd(p), { recursive: true }); link(target, hd(p)); waiting("t1", p, "WAIT1");
r = tool("claim", p);
check("1  a link added after the yes: nothing is written through it", r.code !== 0 && /NOT DONE/.test(r.out) && !allText(target).includes("WAIT1"), r.out);
t = tool("start", p, "--for", "resume").out;
check("1  ... its notes are not read, and there is no offer to say yes", !t.includes("OUTSIDEMARK") && /is a link/.test(t) && !/handoff-status\.js" trust/.test(t), t);
const transcript = path.join(tmp, "lnk.jsonl"); w(transcript, JSON.stringify({ type: "user", timestamp: new Date().toISOString(), message: { role: "user", content: "hi" } }) + "\n");
t = hook({ hook_event_name: "PreCompact", session_id: "lnk-pc", cwd: p, transcript_path: transcript, trigger: "manual" }).out;
check("1  ... compacting does not call them the source of truth", !/source of truth/.test(t) && /not confirmed/.test(t), t);
t = hook({ hook_event_name: "SessionStart", session_id: "lnk-ss", cwd: p, source: "startup" }).out;
check("1  ... and a new chat is told to ask before using them", /not used/.test(t), t);
r = tool("trust", p);
check("1  there is no yes for the link (1.0.3)", r.code !== 0 && tool("claim", p).code !== 0 && !allText(target).includes("WAIT1"), r.out);

p = project("Older trusted then linked"); w(path.join(p, "handoff.md"), "# handoff.md\nProject: Old   |   Slug: old\nSession: 1   |   Date: x\n"); w(path.join(p, "PROCESS_LOG.md"), "# PROCESS_LOG.md\n");
tool("trust", p); target = outside("older"); link(target, hd(p));
r = tool("archive", p);
check("1  older layout: the same for a _handoff link added after the yes", r.code !== 0 && /NOT DONE/.test(r.out) && fs.readdirSync(target).length === 0, r.out);

// ---- 2. the yes goes to the folder that was asked about -----------------------------------------------------------------
let parent = project("Parent"); notes(hd(parent), "PARENTMARK", "Parent");
let child = path.join(parent, "child"); fs.mkdirSync(child); target = outside("childlink"); link(target, hd(child));
r = tool("trust", child);
check("2  a linked folder inside another project: no yes, and the parent gets none either", r.code !== 0 && !/Parent"?\s*:/.test(known()) && !/child"\s*:/.test(known()), r.out + known());
parent = project("Parent two"); notes(hd(parent), "PARENTMARK", "Parent two");
child = path.join(parent, "plain"); fs.mkdirSync(child);
r = tool("trust", child);
check("2  yes for a folder without notes of its own: nothing is trusted, the parent is named", r.code !== 0 && r.out.includes("Parent two") && !/Parent two/.test(known()), r.out + known());

// ---- 3. private text is hidden before anything is cut --------------------------------------------------------------------
const secret = Array.from({ length: 300 }, (_, i) => `k${i}z${(i * 7919) % 1000}`).join(".").slice(0, 1800);
const leaks = (text) => { for (let i = 0; i + 14 <= secret.length; i += 3) if (text.includes(secret.slice(i, i + 14))) return secret.slice(i, i + 14); return ""; };
const claudePart = () => logOf(p).replace(/User \(verbatim\):\n~{4,}text\n[\s\S]*?\n~{4,}\n/g, "");
const run = (name, ...entries) => { p = project(name); save(p, 1, full(rule("x"))); chat(p, name.replace(/ /g, "-"), [user(`use <private>${secret}</private> please`), ...entries]); return claudePart(); };
t = run("Cut command", uses("Bash", { command: `deploy ${secret}` }));
check("3  a very long private line in a command leaves no piece behind", !leaks(t) && /deploy \[private\]/.test(t), leaks(t) + "\n" + t.slice(-600));
t = run("Cut error", uses("Bash", { command: "go" }), errorResult(`bad ${secret}`));
check("3  ... nor in an error", !leaks(t) && /bad \[private\]/.test(t), leaks(t) + "\n" + t.slice(-600));
t = run("Cut late error", uses("Bash", { command: "go" }), errorResult("bad\n" + "\n".repeat(3960) + secret));
check("3  ... nor in an error whose second line comes after many empty ones", !leaks(t) && /bad \/ \[private\]/.test(t), leaks(t) + "\n" + t.slice(-600));
t = run("Cut after text", uses("Bash", { command: "deploy " + "a ".repeat(20) + secret + " tail" }));
check("3  ... nor when it starts further in", !leaks(t), leaks(t) + "\n" + t.slice(-600));

// ---- after a second look ------------------------------------------------------------------------------------------------
const phrase = "login password: hunter2xyz then the zebra clause";
p = project("Masked inside"); save(p, 1, full(rule("x")));
chat(p, "msk-1", [user(`use <private>${phrase}</private> please`), uses("Bash", { command: "go" }), errorResult(`rejected: ${phrase}`)]);
check("3  private text that also looks like a password leaves nothing in an error", !claudePart().includes("zebra clause") && /rejected: \[private\]/.test(claudePart()), claudePart().slice(-600));
p = project("Big errors"); save(p, 1, full(rule("x")));
let began = Date.now();
chat(p, "big-1", [user("go"), ...Array.from({ length: 10 }, () => [uses("Bash", { command: "go" }), errorResult("trace line at x.js password policy token count\n".repeat(4500))]).flat()]);
check("3  ten errors of 200 KB are logged quickly", Date.now() - began < 2000 && /trace line/.test(claudePart()), `${Date.now() - began} ms`);

parent = project("Parent three"); notes(hd(parent), "PARENTMARK", "Parent three");
child = path.join(parent, "rulesonly"); fs.mkdirSync(child); w(hd(child, "RULES.md"), "# RULES.md\n"); waiting("ro-1", child, "ROWAIT");
r = tool("trust", child);
check("2  a folder with only rules can get its own yes, and the parent doesn't", r.code === 0 && /rulesonly"\s*:/.test(known()) && !/Parent three"\s*:/.test(known()), r.out);
r = tool("claim", child);
check("2  ... and claim then works there", r.code === 0 && logOf(child).includes("ROWAIT"), r.out);
p = project("Dead link"); link(path.join(tmp, "outside", "nothing-here"), hd(p));
r = tool("trust", p);
check("2  a link that points to nothing can't be approved", r.code !== 0 && !/Dead link"\s*:/.test(known()), r.out);

finish("Fixes from the review of 1.0.0");
