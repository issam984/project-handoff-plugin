// Helpers for test-fixes.js and test-fixes-2.js: temporary folders, drafts, chats and forced faults. Not a test by itself.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync, spawn } = require("child_process");

const TOOL = path.join(__dirname, "handoff-status.js");
const HOOK = path.join(__dirname, "handoff-hooks.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-fixes-test-"));
const DATA = path.join(tmp, "data");
const HOME = path.join(tmp, "home");
fs.mkdirSync(path.join(HOME, ".claude"), { recursive: true });
const env = { ...process.env, HOME, USERPROFILE: HOME, HANDOFF_DATA_DIR: DATA, HANDOFF_HOOKS_STATE: path.join(tmp, "state.json"), CLAUDE_CONFIG_DIR: path.join(HOME, ".claude") };
for (const k of ["CLAUDE_PLUGIN_DATA", "CLAUDE_PLUGIN_OPTION_CASE_STUDY", "CLAUDE_PLUGIN_OPTION_COMPACT_WINDOW_TOKENS", "CLAUDE_CODE_AUTO_COMPACT_WINDOW", "CONTEXT_REMINDER_WINDOW", "CLAUDE_PROJECT_DIR", "CLAUDE_CODE_DISABLE_1M_CONTEXT"]) delete env[k];

let failures = 0, count = 0;
function check(name, cond, detail) {
  count++;
  if (cond) console.log(`  pass  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}\n        ${String(detail === undefined ? "" : detail).slice(0, 900)}`); }
}
const w = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
const rd = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } };
const allText = (d) => { let s = ""; try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); s += e.isDirectory() ? allText(p) : rd(p); } } catch {} return s; };
// `shim` = a small script loaded first, to force a fault that is hard to cause on demand.
function toolWith(shim, ...args) {
  const r = spawnSync(process.execPath, [...(shim ? ["-r", shim] : []), TOOL, ...args], { encoding: "utf8", env, cwd: tmp, timeout: 60000 });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const tool = (...args) => toolWith(null, ...args);
function hook(input, args = [], extraEnv = {}) {
  const r = spawnSync(process.execPath, [HOOK, ...args], { input: JSON.stringify(input), encoding: "utf8", env: { ...env, ...extraEnv }, timeout: 60000 });
  let json = null; try { json = JSON.parse(r.stdout); } catch {}
  return { code: r.status, out: r.stdout || "", json };
}
let n = 0;
const project = (name) => { const p = path.join(tmp, "w" + (++n), name); fs.mkdirSync(p, { recursive: true }); return p; };
const hd = (p, f = "") => path.join(p, "_handoff", f);
const SID = "aaaa1111-0000-1111-2222-333344445555";
const SID2 = "bbbb2222-0000-1111-2222-333344445555";
const rule = (t) => `R | "${t}" | Lina, 02/12/2026, chat`;
const full = (rules, o = {}) => `@@ RULES\n${rules}\n\n@@ HANDOFF\n## 01 The Goal\nBuild it\n## 02 Current State\n${o.state || "Works [verified]"}\n## 04 Changes Made\n- a.md: made -> asked [verified] (by Claude)\n## 05 What Failed\n${o.fail || "None"}\n## 06 Next Step\nGo on\n### Open Items\n${o.open || "- [ ] one"}\n\n@@ LOG\n### Conversation summary\n${o.log || "Did things."}\n`;
// Writes the draft where `start` says and saves it.
const draftPath = (p, sid) => (tool("start", p, "--session", sid).out.match(/Write it to: (.*)/) || [, hd(p, ".handoff-draft.md")])[1].trim();
function save(p, num, text, o = {}) {
  const sid = o.sid || SID;
  w(o.at || draftPath(p, sid), text);
  return toolWith(o.shim, "save", p, "--session", sid, "--confirmed", ...(o.amend ? ["--amend"] : ["--handoff", String(num)]));
}
let clock = Date.parse("2026-12-24T01:00:00.000Z");
const ts = () => new Date(clock += 60000).toISOString();
const user = (text, more = {}) => ({ type: "user", timestamp: ts(), origin: { kind: "human" }, message: { role: "user", content: text }, ...more });
const uses = (name, input) => ({ type: "assistant", timestamp: ts(), message: { role: "assistant", content: [{ type: "tool_use", id: "t" + clock, name, input }] } });
const errorResult = (text) => ({ type: "user", timestamp: ts(), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t" + clock, is_error: true, content: text }] } });
// Appends to the chat's transcript and runs the capture.
function chat(cwd, sid, entries, o = {}) {
  const tp = path.join(tmp, "transcripts", sid + ".jsonl");
  fs.mkdirSync(path.dirname(tp), { recursive: true });
  fs.appendFileSync(tp, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
  if (o.only) return tp;
  hook({ hook_event_name: o.event || "Stop", session_id: sid, transcript_path: tp, cwd }, o.event ? [] : ["capture"]);
  return tp;
}
const logOf = (p) => rd(hd(p, "auto-log.md"));
const shimFile = (name, code) => { const f = path.join(tmp, name + ".js"); fs.writeFileSync(f, code); return f; };
function finish(title) {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  console.log(`\n${title}: ${count - failures}/${count} passed\n`);
  process.exit(failures ? 1 : 0);
}

module.exports = { fs, os, path, spawn, tmp, DATA, HOME, env, check, w, rd, allText, toolWith, tool, hook, project, hd, SID, SID2, rule, full, draftPath, save, ts, user, uses, errorResult, chat, logOf, shimFile, finish };
