#!/usr/bin/env node
// Tests that the folder with waiting messages is private to the user on Mac and Linux, on temporary folders only.
// Run by test-hooks.js, or on its own:  node test-private.js
// Windows has no such file modes, so there the system is played by a stand-in that records what is asked for.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-private-test-"));
const DATA = path.join(tmp, "data");
const CALLS = path.join(tmp, "calls.txt");
let failures = 0, count = 0;
function check(name, cond, detail) {
  count++;
  if (cond) console.log(`  pass  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}\n        ${String(detail).slice(0, 700)}`); }
}
const w = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
const standIn = path.join(tmp, "stand-in.js");
w(standIn, `
const fs = require("fs");
Object.defineProperty(process, "platform", { value: process.env.TEST_PLATFORM });
const mk = fs.mkdirSync, ch = fs.chmodSync, note = (t) => fs.appendFileSync(${JSON.stringify(CALLS)}, t + "\\n");
fs.mkdirSync = (p, o) => { note("mkdir " + ((o && o.mode) || 0).toString(8) + " " + p); return mk(p, o); };
fs.chmodSync = (p, m) => { note("chmod " + m.toString(8) + " " + p); if (process.env.TEST_CHMOD_FAILS) throw new Error("not the owner"); return ch(p, m); };
`);
function run(file, args, input, extra = {}) {
  fs.writeFileSync(CALLS, "");
  const env = { ...process.env, HANDOFF_DATA_DIR: DATA, CLAUDE_CONFIG_DIR: path.join(tmp, "cfg"), HANDOFF_HOOKS_STATE: path.join(tmp, "state.json"), TEST_PLATFORM: "linux", ...extra };
  delete env.CLAUDE_PLUGIN_DATA;
  const r = spawnSync(process.execPath, ["-r", standIn, path.join(__dirname, file), ...args], { encoding: "utf8", env, input: input && JSON.stringify(input) });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || ""), calls: fs.readFileSync(CALLS, "utf8") };
}
const compact = (cwd) => ({ session_id: "P1", cwd, hook_event_name: "PostCompact", trigger: "manual", compact_summary: "private words" });
const saved = (dir) => { try { return fs.readdirSync(path.join(dir, "compacts")).length; } catch { return 0; } };

console.log("Private folder tests\n");
const fresh = path.join(tmp, "New project"); fs.mkdirSync(fresh);
let r = run("handoff-hooks.js", [], compact(fresh));
check("1  the folder is made for the user only, before anything is put in it", r.calls.split("\n")[0] === `mkdir 700 ${DATA}` && saved(path.join(DATA, "pending", "P1")) === 1, r.calls + r.out);

const posix = process.platform !== "win32";
if (posix) fs.chmodSync(DATA, 0o755);
r = run("handoff-hooks.js", [], compact(fresh));
check("2  a folder made by an older version is closed to others", r.calls.includes(`chmod 700 ${DATA}\n`), r.calls);
if (posix) check("2b ... and really is", (fs.statSync(DATA).mode & 0o777) === 0o700, fs.statSync(DATA).mode.toString(8));
if (posix) fs.chmodSync(DATA, 0o755);
r = run("handoff-hooks.js", [], compact(fresh), { TEST_CHMOD_FAILS: "1" });
check("3  if that is refused, the message is still saved", r.code === 0 && saved(path.join(DATA, "pending", "P1")) >= 1 && r.calls.includes("chmod 700"), r.calls + r.out);
r = run("handoff-hooks.js", [], compact(fresh), { TEST_PLATFORM: "win32" });
check("4  on Windows nothing is changed", !/chmod/.test(r.calls), r.calls);

const proj = path.join(tmp, "Shared project");
w(path.join(proj, "_handoff", "handoff.md"), "# handoff.md\nProject: Shared project   |   Slug: sh\n");
run("handoff-status.js", ["trust", proj]); // written by hand here, so it needs the yes
r = run("handoff-hooks.js", [], compact(proj));
check("5  a project's own _handoff folder keeps the access it has, so teams can share it",
  saved(path.join(proj, "_handoff")) === 1 && !r.calls.split("\n").some((l) => /(chmod|mkdir) 700/.test(l) && l.includes("Shared project")), r.calls);

fs.rmSync(DATA, { recursive: true, force: true });
r = run("handoff-status.js", ["trust", proj]);
check("6  the helper makes the folder the same way", r.calls.includes(`mkdir 700 ${DATA}\n`) && fs.existsSync(path.join(DATA, "projects.json")), r.calls);

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\nPrivate folder: ${count - failures}/${count} passed\n`);
process.exit(failures ? 1 : 0);
