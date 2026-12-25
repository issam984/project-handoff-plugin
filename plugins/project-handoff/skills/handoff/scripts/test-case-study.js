#!/usr/bin/env node
// Tests for the case-study switch (/handoff case-study on|off), on temporary folders only.
// Run by test-hooks.js, or on its own:  node test-case-study.js
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const TOOL = path.join(__dirname, "handoff-status.js");
const HOOK = path.join(__dirname, "handoff-hooks.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-case-test-"));
let failures = 0, count = 0;
const env = { ...process.env, HANDOFF_DATA_DIR: path.join(tmp, "data"), CLAUDE_CONFIG_DIR: path.join(tmp, "cfg"), HANDOFF_HOOKS_STATE: path.join(tmp, "state.json") };
delete env.CLAUDE_PLUGIN_DATA;
delete env.CLAUDE_PLUGIN_OPTION_CASE_STUDY;
delete env.CLAUDE_PROJECT_DIR;
function node(file, args, extra, input) {
  const r = spawnSync(process.execPath, [file, ...args], { encoding: "utf8", env: { ...env, ...extra }, input });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const tool = (...args) => node(TOOL, args);
const note = (cwd, extra) => node(HOOK, [], extra, JSON.stringify({ session_id: "C", cwd, hook_event_name: "SessionStart", source: "startup" })).out;
function check(name, cond, detail) {
  count++;
  if (cond) console.log(`  pass  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}\n        ${String(detail).slice(0, 700)}`); }
}
const w = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
const HANDOFF = (name) => `# handoff.md\nProject: ${name}   |   Slug: demo   |   Folder: x\nSession: 1   |   Date: 01/12/2026 10:00\n\n## 01 The Goal\nDemo.\n`;
function project(name, withFolder) {
  const dir = path.join(tmp, name), h = path.join(dir, "_handoff");
  w(path.join(h, "handoff.md"), HANDOFF(name));
  w(path.join(h, "FILES.md"), "# FILES.md\n");
  w(path.join(h, "PROCESS_LOG.md"), "---\n## Session 1 | 01/12/2026 10:00\n");
  if (withFolder) w(path.join(h, "case-study", "session-1", "demo_s01_after_cover.png"), "image");
  return { dir, h, settings: path.join(h, "settings.json"), image: path.join(h, "case-study", "session-1", "demo_s01_after_cover.png") };
}

console.log("Case-study switch tests\n");
let r;

// On
const a = project("Plain", false);
const before = fs.statSync(path.join(a.h, "handoff.md")).mtimeMs;
r = tool("case-study", a.dir, "on");
check("1  on: says so, with the project name and folder", r.code === 0 && /Case study: ON/.test(r.out) && r.out.includes("Plain") && r.out.includes(a.dir), r.out);
r = tool("start", a.dir);
check("2  start then says ON, with no folder and no plugin setting", /^Case study: ON \(turned on for this project\)/m.test(r.out), r.out);
r = tool("start", a.dir, "--case-study", "false");
check("3  on for the project wins over the plugin setting being off", /^Case study: ON/m.test(r.out), r.out);
check("4  handoff.md is untouched, so the last save time stays right",
  fs.statSync(path.join(a.h, "handoff.md")).mtimeMs === before && fs.readFileSync(path.join(a.h, "handoff.md"), "utf8") === HANDOFF("Plain"), "");
check("5  ... and no case-study folder is made", !fs.existsSync(path.join(a.h, "case-study")), "");

// Off
const b = project("Folder", true);
r = tool("start", b.dir);
check("6  no switch: an existing folder still means ON, as before", /^Case study: ON \(this project already has/m.test(r.out), r.out);
r = tool("case-study", b.dir, "OFF");
check("7  off (any letter case) says so and that saved images are kept", r.code === 0 && /Case study: OFF/.test(r.out) && /kept/.test(r.out), r.out);
r = node(TOOL, ["status", b.dir, "--case-study", "true"], { CLAUDE_PLUGIN_OPTION_CASE_STUDY: "true" });
check("8  off wins over the folder, the plugin setting and its variable", /^Case study: OFF/m.test(r.out) && !/^Case study: ON/m.test(r.out), r.out);
check("9  off: the count of saved images is not mentioned", !/Case-study files already saved/.test(r.out), r.out);
check("10 off: saved images are untouched", fs.readFileSync(b.image, "utf8") === "image", "");
r = tool("verify", b.dir);
check("11 off: the check after saving does not mention it", !/case-study/i.test(r.out), r.out);
r = tool("case-study", b.dir, "on");
r = tool("status", b.dir);
check("12 on again: ON, with the saved images counted", /^Case study: ON/m.test(r.out) && /Case-study files already saved: 1/.test(r.out), r.out);

// The note at the start of a chat (only for notes the user trusts)
for (const d of fs.readdirSync(path.dirname(b.dir))) if (fs.existsSync(path.join(path.dirname(b.dir), d, "_handoff", "handoff.md"))) tool("trust", path.join(path.dirname(b.dir), d));
check("13 start note mentions ASSETS.md while on", /case-study\/ASSETS\.md/.test(note(b.dir)), note(b.dir));
tool("case-study", b.dir, "off");
let n = note(b.dir, { CLAUDE_PLUGIN_OPTION_CASE_STUDY: "true" });
check("14 start note is silent about it when off, and still points to the other files", !/case-study/i.test(n) && /FILES\.md and PROCESS_LOG\.md are in/.test(n), n);
const c = project("Default", false);
n = note(c.dir);
check("15 start note is silent about it by default", n.includes("handoff.md") && !/case-study/i.test(n), n);

// Where it may write
fs.mkdirSync(path.join(c.dir, "exports"));
r = tool("case-study", path.join(c.dir, "exports"), "on");
check("16 from a subfolder it switches the project", fs.existsSync(c.settings) && !fs.existsSync(path.join(c.dir, "exports", "_handoff")), r.out);
const none = path.join(tmp, "New"); fs.mkdirSync(none);
r = tool("case-study", none, "on");
check("17 no handoff yet: writes nothing and says to run /handoff first", r.code !== 0 && /\/handoff/.test(r.out) && !/Usage/.test(r.out) && !fs.readdirSync(none).length, r.out);
const older = path.join(tmp, "Older");
w(path.join(older, "handoff.md"), HANDOFF("Older")); w(path.join(older, "FILES.md"), "# FILES.md\n");
r = tool("case-study", older, "on");
check("18 older layout: writes nothing and says why", r.code !== 0 && /_handoff/.test(r.out) && !/Usage/.test(r.out) && fs.readdirSync(older).length === 2, r.out);
const d = project("Bad", false);
r = tool("case-study", d.dir, "maybe");
check("19 anything but on or off: refused, nothing written", r.code !== 0 && /on or off/.test(r.out) && !fs.existsSync(d.settings), r.out);

// The settings file
w(d.settings, "\uFEFF" + JSON.stringify({ other: 5, case_study: true }));
r = tool("status", d.dir);
check("20 a settings file saved by Notepad (with a BOM) is read", /^Case study: ON \(turned on/m.test(r.out), r.out);
r = tool("case-study", d.dir, "off");
const kept = JSON.parse(fs.readFileSync(d.settings, "utf8").replace(/^\uFEFF/, ""));
check("21 other settings in the file are kept", kept.other === 5 && kept.case_study === false, JSON.stringify(kept));
w(d.settings, "{ broken");
r = tool("status", d.dir);
check("22 a broken settings file counts as no switch", r.code === 0 && /^Case study: OFF/m.test(r.out), r.out);
r = tool("case-study", d.dir, "on");
check("23 a broken settings file is not overwritten", r.code !== 0 && /settings\.json/.test(r.out) && fs.readFileSync(d.settings, "utf8") === "{ broken", r.out);

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\nCase-study switch: ${count - failures}/${count} passed\n`);
process.exit(failures ? 1 : 0);
