#!/usr/bin/env node
// Test suite for the handoff plugin. Runs every scenario against a temporary folder, a temporary
// state file and a temporary data folder, so it never touches real sessions or projects.
// Run after any change:
//
//   node test-hooks.js
//
// It tests handoff-hooks.js here, then runs test-status.js and test-save.js (the helper script),
// test-fixes.js, test-fixes-2.js and test-fixes-3.js (the problems found in the first two reviews), test-fixes-4.js (what real use on a large project showed), test-fixes-5.js (a later review), test-fixes-6.js (the review), test-fixes-7.js (the review of 1.0.0), test-fixes-8.js (links out of the project are refused), test-fixes-9.js (the first run on Linux and Mac), test-case-study.js (the case-study switch), test-private.js (the private folder) and test-skill.js (SKILL.md files, manifests). Exit code 0 = all passed.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync, execFile } = require("child_process");

const HOOK = path.join(__dirname, "handoff-hooks.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "handoff-hooks-test-"));
const STATE = path.join(tmp, "state.json");
const DATA = path.join(tmp, "data");
const CFG = path.join(tmp, "claude-config");
fs.mkdirSync(CFG);
// Every hook run below inherits these, so nothing reads or writes the real ~/.claude folder.
process.env.HANDOFF_DATA_DIR = DATA;
process.env.CLAUDE_CONFIG_DIR = CFG;
delete process.env.CLAUDE_PLUGIN_OPTION_COMPACT_WINDOW_TOKENS;
delete process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW;
delete process.env.CLAUDE_PROJECT_DIR;
const WINDOW = 1000000;
let failures = 0, count = 0;

function transcript(name, tokens, model) {
  const p = path.join(tmp, `${name}.jsonl`);
  const lines = [
    JSON.stringify({ type: "user", message: { content: "hi" } }),
    JSON.stringify({ type: "assistant", isSidechain: true, message: { usage: { input_tokens: 999999 } } }),
    JSON.stringify({ type: "assistant", message: { model, usage: { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: tokens - 1000 } } }),
  ];
  fs.writeFileSync(p, lines.join("\n") + "\n");
  return p;
}
function runWith(env, input, rawStdin, args = []) {
  const r = spawnSync(process.execPath, [HOOK, ...args], {
    input: rawStdin !== undefined ? rawStdin : JSON.stringify(input),
    env: { ...process.env, HANDOFF_HOOKS_STATE: STATE, ...env },
    encoding: "utf8",
  });
  let json = null; try { json = JSON.parse(r.stdout); } catch {}
  return { code: r.status, out: r.stdout, json };
}
// v1.0.0 tests run with an explicit 1M window, exactly as before.
const run = (input, rawStdin) => runWith({ CONTEXT_REMINDER_WINDOW: String(WINDOW) }, input, rawStdin);
function check(name, cond, detail) {
  count++;
  if (cond) console.log(`  pass  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}\n        ${String(detail).slice(0, 600)}`); }
}

const project = path.join(tmp, "Project X");
const sub = path.join(project, "exports");
fs.mkdirSync(sub, { recursive: true });
const noHandoff = path.join(tmp, "Project Y");
fs.mkdirSync(noHandoff);
const handoffFile = path.join(project, "_handoff", "handoff.md");
const base = (sid, cwd, tokens, event, model) => ({ session_id: sid, cwd, transcript_path: transcript(`${sid}-${tokens}`, tokens, model), hook_event_name: event });

// As if /handoff had run in the folder on this computer: its notes are then trusted.
function known(folder) {
  const f = path.join(DATA, "projects.json");
  let reg = { projects: {} }; try { reg = JSON.parse(fs.readFileSync(f, "utf8")); } catch {}
  reg.projects[path.resolve(folder)] = { lastSeen: 1 };
  fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(f, JSON.stringify(reg));
}
known(project);

console.log("handoff-hooks.js tests\n");

// ---- v1.0.0 behaviour (unchanged) ----

// A: below the first level: silent.
let r = run(base("A", project, 500000, "UserPromptSubmit"));
check("A  silent below 65%", r.code === 0 && r.out === "", r.out);

// B: Stop at 66%: user warning only.
r = run(base("B", project, 660000, "Stop"));
check("B  Stop at 66% warns the user", r.json && /66%/.test(r.json.systemMessage) && !r.json.hookSpecificOutput, r.out);

// C: next prompt in the same session: Claude is told, user is not warned twice.
r = run(base("B", project, 670000, "UserPromptSubmit"));
check("C  next prompt tells Claude only", r.json && !r.json.systemMessage && /\/handoff/.test(r.json.hookSpecificOutput.additionalContext), r.out);

// D: 75% after a handoff was saved: "safe to compact".
fs.mkdirSync(path.dirname(handoffFile), { recursive: true });
fs.writeFileSync(handoffFile, "# handoff.md\n");
r = run(base("B", project, 760000, "UserPromptSubmit"));
check("D  after /handoff the warning says it is safe to compact", r.json && /^🟢 Context 76% · handoff saved/.test(r.json.systemMessage), r.out);

// E: PreCompact with a fresh handoff: summary note says it was saved.
r = run({ session_id: "B", cwd: project, hook_event_name: "PreCompact" });
check("E  PreCompact notes the saved handoff", /was saved/.test(r.out) && r.out.includes(handoffFile), r.out);

// F: SessionStart after compact from a subfolder: points to the handoff.
r = run({ session_id: "B", cwd: sub, hook_event_name: "SessionStart", source: "compact" });
check("F  SessionStart (compact, subfolder) points to handoff.md", r.json && r.json.hookSpecificOutput.additionalContext.includes(handoffFile), r.out);

// G: after the compact, usage climbs again: the reminder comes back, and the old handoff counts as stale.
r = run(base("B", project, 680000, "Stop"));
check("G  reminder returns after a compact and asks for a new /handoff", r.json && /^🟠 Context 68% · run \/handoff soon/.test(r.json.systemMessage), r.out);

// H: PreCompact with a stale handoff: summary must say /handoff was NOT run.
r = run({ session_id: "B", cwd: project, hook_event_name: "PreCompact" });
check("H  PreCompact with a stale handoff says NOT run", /NOT run/.test(r.out) && /out of date/.test(r.out), r.out);

// I: folder with no handoff: PreCompact says none exists; SessionStart is silent.
r = run({ session_id: "I", cwd: noHandoff, hook_event_name: "PreCompact" });
check("I1 PreCompact without any handoff says none exists", /no handoff file exists/.test(r.out), r.out);
r = run({ session_id: "I", cwd: noHandoff, hook_event_name: "SessionStart", source: "startup" });
check("I2 SessionStart without a handoff is silent", r.out === "", r.out);

// J: garbage input never breaks anything.
r = run(null, "this is not json");
check("J1 invalid input exits 0 silently", r.code === 0 && r.out === "", r.out);
r = run({ session_id: "J", cwd: project, transcript_path: path.join(tmp, "missing.jsonl"), hook_event_name: "Stop" });
check("J2 missing transcript exits 0 silently", r.code === 0 && r.out === "", r.out);

// K: urgent level at 75% without a handoff.
r = run(base("K", noHandoff, 800000, "Stop"));
check("K  80% without a handoff says run /handoff now", r.json && /^🔴 Context 80% · run \/handoff now/.test(r.json.systemMessage), r.out);

// L: first prompt right after a compact: the transcript's last usage is from before the
// compact (74%), so the hook must stay silent instead of firing a stale reminder.
const lPath = path.join(tmp, "L.jsonl");
fs.writeFileSync(lPath, [
  JSON.stringify({ type: "assistant", message: { usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 740000 } } }),
  JSON.stringify({ type: "system", subtype: "compact_boundary" }),
  JSON.stringify({ type: "user", isCompactSummary: true, message: { content: "Summary" } }),
  JSON.stringify({ type: "user", message: { content: "next prompt" } }),
].join("\n") + "\n");
r = run({ session_id: "L", cwd: project, transcript_path: lPath, hook_event_name: "UserPromptSubmit" });
check("L  no stale reminder on the first prompt after a compact", r.code === 0 && r.out === "", r.out);

// M: new PC: the state folder does not exist yet. The hook must create it, so the
// reminder shows once and not again on the next reply.
const freshState = path.join(tmp, "new-pc", "plugin-data", "state.json");
const runFresh = (input) => {
  const res = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify(input),
    env: { ...process.env, HANDOFF_HOOKS_STATE: freshState, CONTEXT_REMINDER_WINDOW: String(WINDOW) },
    encoding: "utf8",
  });
  return res.stdout;
};
const m1 = runFresh(base("M", noHandoff, 660000, "Stop"));
const m2 = runFresh(base("M", noHandoff, 670000, "Stop"));
check("M  new PC: state folder is created and the reminder does not repeat",
  /66%/.test(m1) && m2 === "" && fs.existsSync(freshState), `first: ${m1} | second: ${m2}`);

// N: plugin install: state goes to CLAUDE_PLUGIN_DATA when no override is set.
const pluginData = path.join(tmp, "plugin-data-dir");
const envN = { ...process.env, CLAUDE_PLUGIN_DATA: pluginData, CONTEXT_REMINDER_WINDOW: String(WINDOW) };
delete envN.HANDOFF_HOOKS_STATE;
spawnSync(process.execPath, [HOOK], { input: JSON.stringify(base("N", noHandoff, 660000, "Stop")), env: envN, encoding: "utf8" });
check("N  plugin install keeps state in the plugin data folder",
  fs.existsSync(path.join(pluginData, "handoff-hooks-state.json")), "state file not found in CLAUDE_PLUGIN_DATA");

// ---- v1.1.0: the auto-compact window ----
console.log("");
const auto = (input, env = {}) => runWith(env, input);
const MODEL = "claude-opus-5-5";

r = auto(base("O", noHandoff, 210000, "Stop", MODEL));
check("O1 nothing configured: 400K default, 210K tokens stays silent", r.code === 0 && r.out === "", r.out);
r = auto(base("O2", noHandoff, 660000, "Stop", MODEL));
check("O2 nothing configured, 660K used: the window must be 1M, warns at 66%", r.json && /66%/.test(r.json.systemMessage), r.out);

fs.writeFileSync(path.join(CFG, "settings.json"), JSON.stringify({ modelSettings: { [MODEL]: { autoCompactWindow: 400000 } } }));
r = auto(base("P1", noHandoff, 270000, "Stop", MODEL));
check("P1 /autocompact 400k saved in settings: 270K warns at 68%", r.json && /68%/.test(r.json.systemMessage), r.out);
fs.writeFileSync(path.join(CFG, "settings.json"), JSON.stringify({ modelSettings: { [MODEL]: { autoCompactWindow: 300000 } } }));
r = auto(base("P3", noHandoff, 180000, "Stop", "claude-sonnet-5-5"));
check("P3 a window saved for another model does not apply (180K is 60% of that one, 45% of the default)", r.code === 0 && r.out === "", r.out);
fs.writeFileSync(path.join(CFG, "settings.json"), JSON.stringify({ modelSettings: { [MODEL]: { autoCompactWindow: 400000 } } }));

r = auto(base("Q", noHandoff, 140000, "Stop", MODEL), { CLAUDE_PLUGIN_OPTION_COMPACT_WINDOW_TOKENS: "200000" });
check("Q  the plugin setting beats the saved /autocompact window", r.json && /70%/.test(r.json.systemMessage), r.out);
r = auto(base("Q2", noHandoff, 270000, "Stop", MODEL), { CLAUDE_PLUGIN_OPTION_COMPACT_WINDOW_TOKENS: "0", CLAUDE_CODE_AUTO_COMPACT_WINDOW: "400k" });
check("Q2 setting 0 means automatic; CLAUDE_CODE_AUTO_COMPACT_WINDOW=400k is read", r.json && /68%/.test(r.json.systemMessage), r.out);
fs.unlinkSync(path.join(CFG, "settings.json"));

const R4 = { CLAUDE_PLUGIN_OPTION_COMPACT_WINDOW_TOKENS: "400000" };
r = auto(base("R", noHandoff, 270000, "Stop", MODEL), R4);
const rFirst = r.json && /68%/.test(r.json.systemMessage);
r = auto(base("R", noHandoff, 500000, "Stop", MODEL), R4);
check("R1 usage past the assumed 400K steps up to 1M instead of reporting 125%", rFirst && r.out === "", r.out);
r = auto(base("R", noHandoff, 660000, "Stop", MODEL), R4);
check("R2 after the step-up, reminders fire again at 65% of 1M", r.json && /66%/.test(r.json.systemMessage), r.out);

// ---- v1.2.0: coloured warnings ----
r = auto(base("LV", noHandoff, 560000, "Stop", MODEL));
check("LV1 55%: yellow warning for the user", r.json && /^🟡 Context 56% · plan a \/handoff$/.test(r.json.systemMessage), r.out);
r = auto(base("LV", noHandoff, 570000, "UserPromptSubmit", MODEL));
check("LV2 55%: Claude is told to start its reply with the yellow line (no second hook line)",
  r.json && !r.json.systemMessage && /Start THIS reply with this exact line, on its own line.*\n🟡 Context 57% · plan a \/handoff\n/.test(r.json.hookSpecificOutput.additionalContext), r.out);
r = auto(base("LV", noHandoff, 660000, "UserPromptSubmit", MODEL));
const firstLine = (ctx) => (/exact line, on its own line[^\n]*\n([^\n]+)\n/.exec(ctx || "") || [])[1];
check("LV3 65%: orange warning, and Claude's first line is the same line",
  r.json && /^🟠 Context 66% · run \/handoff soon/.test(r.json.systemMessage) && firstLine(r.json.hookSpecificOutput.additionalContext) === r.json.systemMessage, r.out);
r = auto(base("LV", noHandoff, 760000, "Stop", MODEL));
check("LV4 75%: red warning", r.json && /^🔴 Context 76% · run \/handoff now, then compact \(same task\) or open a new chat \(new task\)$/.test(r.json.systemMessage), r.out);
r = auto(base("LV", noHandoff, 770000, "UserPromptSubmit", MODEL));
check("LV5 75%: Claude starts its reply with the red line", r.json && /^🔴 Context 77% · run \/handoff now/.test(firstLine(r.json.hookSpecificOutput.additionalContext)), r.out);
r = auto(base("LV", noHandoff, 910000, "UserPromptSubmit", MODEL));
check("LV6 90%: new level 'auto-compact is close', same line for the user and as Claude's first line",
  r.json && r.json.systemMessage === "🔴 Context 91% · auto-compact is close · run /handoff now" && firstLine(r.json.hookSpecificOutput.additionalContext) === r.json.systemMessage, r.out);
r = auto(base("LV", noHandoff, 920000, "UserPromptSubmit", MODEL));
check("LV7 90%: told once only (no repeat on the next message)", r.code === 0 && r.out === "", r.out);

// ---- v1.1.0: which handoff file counts ----
const memProject = path.join(tmp, "Mem Project");
fs.mkdirSync(memProject);
fs.writeFileSync(path.join(memProject, "HANDOFF.md"), "# Handoff\nWritten by another tool\n");
r = run({ session_id: "S", cwd: memProject, hook_event_name: "SessionStart", source: "startup" });
check("S1 a lone HANDOFF.md from another tool is ignored at SessionStart", r.out === "", r.out);
r = run({ session_id: "S", cwd: memProject, hook_event_name: "PreCompact" });
check("S2 ... and PreCompact still says no handoff exists", /no handoff file exists/.test(r.out), r.out);

const oldLayout = path.join(tmp, "Old Layout");
fs.mkdirSync(oldLayout);
fs.writeFileSync(path.join(oldLayout, "handoff.md"), "# handoff.md\n");
fs.writeFileSync(path.join(oldLayout, "PROCESS_LOG.md"), "## Session 1 | 01/01/2026\n");
known(oldLayout);
r = run({ session_id: "T", cwd: oldLayout, hook_event_name: "SessionStart", source: "startup" });
check("T  older layout (handoff.md + PROCESS_LOG.md) is still found", r.json && r.json.hookSpecificOutput.additionalContext.includes(path.join(oldLayout, "handoff.md")), r.out);

// ---- v1.1.0: capture ----
const capProject = path.join(tmp, "Harbor Deck");
fs.mkdirSync(path.join(capProject, "_handoff"), { recursive: true });
fs.writeFileSync(path.join(capProject, "_handoff", "handoff.md"), "# handoff.md\nProject: Harbor Deck   |   Slug: harbor\n");
require("child_process").spawnSync(process.execPath, [path.join(__dirname, "handoff-status.js"), "trust", capProject], { env: process.env }); // written by hand here, so it needs the yes
const capT = path.join(tmp, "cap.jsonl");
const ts = "2026-12-01T10:00:00.000Z";
const L = (o) => JSON.stringify({ timestamp: ts, ...o });
const feedback = 'Sara (email 03/12): "Make the teal darker, #0F7C80, and never use the old logo."';
fs.writeFileSync(capT, [
  L({ type: "user", message: { content: [
    { type: "text", text: "<system-reminder>\nInternal app note that must not be logged\n</system-reminder>" },
    { type: "text", text: `<pasted_content id="x1">\n${feedback}\nMy key is sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUVWXYZ and <private>salary 9000</private>\n</pasted_content>` },
  ] } }),
  L({ type: "assistant", message: { content: [
    { type: "tool_use", id: "t1", name: "Write", input: { file_path: path.join(capProject, "slides_v2.md"), content: "x" } },
    { type: "tool_use", id: "t2", name: "Edit", input: { file_path: path.join(capProject, "brief.md") } },
    { type: "tool_use", id: "t3", name: "Bash", input: { command: "node export.js --pdf" } },
    { type: "tool_use", id: "t4", name: "Bash", input: { command: 'cd "C:/x" && ls -la' } },
  ] } }),
  L({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t3", is_error: true, content: "Error: fonts not embedded\nat line 3" }] } }),
  L({ type: "user", isMeta: true, message: { content: "Base directory for this skill: should not be logged" } }),
  L({ type: "user", message: { content: "<command-name>/compact</command-name>\n<command-args>focus on fonts</command-args>" } }),
  L({ type: "user", message: { content: "<task-notification>agent finished</task-notification>" } }),
  L({ type: "assistant", isSidechain: true, message: { content: [{ type: "tool_use", id: "t9", name: "Write", input: { file_path: path.join(capProject, "subagent.md") } }] } }),
].join("\n") + "\n");
const capInput = { session_id: "cap-session-1", cwd: capProject, transcript_path: capT, hook_event_name: "Stop" };
r = runWith({}, capInput, undefined, ["capture"]);
const logFile = path.join(capProject, "_handoff", "auto-log.md");
const log1 = fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8") : "";
check("U1 capture is silent and writes _handoff/auto-log.md", r.code === 0 && r.out === "" && log1.length > 0, r.out);
check("U2 the user's message is logged word for word", log1.includes(feedback), log1);
check("U3 app text (system reminders, skill bodies, task notifications) is left out",
  !log1.includes("Internal app note") && !log1.includes("should not be logged") && !log1.includes("agent finished") && !log1.includes("pasted_content"), log1);
check("U4 files, changing commands and tool errors are listed; read-only commands are not",
  /Created or overwrote: `slides_v2\.md`/.test(log1) && /Edited: `brief\.md`/.test(log1) && /Ran \(Bash\): `node export\.js --pdf`/.test(log1) &&
  /Tool error \(Bash\): Error: fonts not embedded/.test(log1) && !/ls -la/.test(log1), log1);
check("U5 typed commands are logged; subagent edits are not", /Command typed: `\/compact focus on fonts`/.test(log1) && !log1.includes("subagent.md"), log1);
check("W  secrets and private text are redacted", !log1.includes("ABCDEFGHIJKLMNOP") && !log1.includes("salary 9000") && log1.includes("[REDACTED]") && log1.includes("[private text not logged]"), log1);
runWith({}, capInput, undefined, ["capture"]);
check("U6 a second capture adds nothing new (no duplicates)", fs.readFileSync(logFile, "utf8") === log1, "log changed");
fs.appendFileSync(capT, L({ type: "user", message: { content: "Second message" } }) + "\n");
runWith({}, { ...capInput, hook_event_name: "SessionEnd" });
const log2 = fs.readFileSync(logFile, "utf8");
check("U7 SessionEnd captures only the new turn", log2.startsWith(log1) && (log2.match(/Second message/g) || []).length === 1, log2.slice(log1.length));

// Y: SessionStart mentions what was captured after the last handoff.
fs.utimesSync(path.join(capProject, "_handoff", "handoff.md"), new Date(Date.now() - 3600e3), new Date(Date.now() - 3600e3));
known(capProject);
r = run({ session_id: "Y", cwd: capProject, hook_event_name: "SessionStart", source: "startup" });
check("Y  SessionStart mentions turns captured after the handoff", r.json && /3 conversation turn\(s\) in auto-log\.md/.test(r.json.hookSpecificOutput.additionalContext), r.out);

// V: no _handoff yet: captures wait in the plugin's data folder.
const vT = path.join(tmp, "v.jsonl");
fs.writeFileSync(vT, L({ type: "user", message: { content: "Brand new project, client wants 12 slides" } }) + "\n");
runWith({}, { session_id: "pend-1", cwd: noHandoff, transcript_path: vT, hook_event_name: "Stop" }, undefined, ["capture"]);
const pendLog = path.join(DATA, "pending", "pend-1", "auto-log.md");
const pendMeta = JSON.parse(fs.readFileSync(path.join(DATA, "pending", "pend-1", "meta.json"), "utf8"));
check("V  without _handoff/ the capture waits in the data folder, not in the project",
  fs.existsSync(pendLog) && /12 slides/.test(fs.readFileSync(pendLog, "utf8")) && path.resolve(pendMeta.cwd) === path.resolve(noHandoff) &&
  !fs.existsSync(path.join(noHandoff, "_handoff")), JSON.stringify(pendMeta));

// X: PostCompact saves the summary.
r = run({ session_id: "cap-session-1", cwd: capProject, hook_event_name: "PostCompact", trigger: "auto", compact_summary: "Summary: client wants darker teal. token sk-ant-api03-ZZZZZZZZZZZZZZZZZZZZ" });
const cDir = path.join(capProject, "_handoff", "compacts");
const cFiles = fs.existsSync(cDir) ? fs.readdirSync(cDir) : [];
const cText = cFiles[0] ? fs.readFileSync(path.join(cDir, cFiles[0]), "utf8") : "";
check("X1 PostCompact saves the summary to _handoff/compacts/", r.out === "" && cFiles.length === 1 && /_auto_cap-sess\.md$/.test(cFiles[0]) && /darker teal/.test(cText) && /claude --resume cap-session-1/.test(cText), cFiles.join(",") + " " + cText);
check("X2 ... with secrets redacted", !cText.includes("ZZZZZZZZ"), cText);
run({ session_id: "pend-1", cwd: noHandoff, hook_event_name: "PostCompact", trigger: "manual", compact_summary: "Pending summary" });
check("X3 without _handoff/ the summary waits in the data folder", fs.readdirSync(path.join(DATA, "pending", "pend-1", "compacts")).length === 1 && !fs.existsSync(path.join(noHandoff, "_handoff")), "");

// Z: PreCompact captures first, and its note is unchanged.
fs.appendFileSync(capT, L({ type: "user", message: { content: "Third message before compact" } }) + "\n");
r = run({ ...capInput, hook_event_name: "PreCompact" });
check("Z  PreCompact brings the auto-log up to date and still writes its note", /Third message before compact/.test(fs.readFileSync(logFile, "utf8")) && /NOT run|was saved/.test(r.out), r.out);

// ---- v1.2.1: captures live outside the plugin's data folder ----
const pd = path.join(tmp, "plugin-data-121");
const envSafe = { ...process.env, CLAUDE_PLUGIN_DATA: pd, CLAUDE_CONFIG_DIR: CFG, HANDOFF_HOOKS_STATE: STATE };
delete envSafe.HANDOFF_DATA_DIR;
const dsT = path.join(tmp, "ds.jsonl");
fs.writeFileSync(dsT, L({ type: "user", message: { content: "Keep me safe" } }) + "\n");
spawnSync(process.execPath, [HOOK, "capture"], { input: JSON.stringify({ session_id: "ds-1", cwd: noHandoff, transcript_path: dsT, hook_event_name: "Stop" }), env: envSafe, encoding: "utf8" });
check("DS waiting captures go to .claude/project-handoff-data, not the plugin's data folder (deleted on uninstall)",
  fs.existsSync(path.join(CFG, "project-handoff-data", "pending", "ds-1", "auto-log.md")) && !fs.existsSync(path.join(pd, "pending")), "");

// ---- v1.2.1: "saved" comes from the chat's own record, not only the state file ----
const fsProject = path.join(tmp, "Saved Check");
fs.mkdirSync(path.join(fsProject, "_handoff"), { recursive: true });
const fsHandoff = path.join(fsProject, "_handoff", "handoff.md");
fs.writeFileSync(fsHandoff, "# handoff.md\n");
const giveYes = (folder) => spawnSync(process.execPath, [path.join(__dirname, "handoff-status.js"), "trust", folder], { env: process.env });
giveYes(fsProject); // written by hand here, so it needs the yes
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();
function fsTranscript(name, withCompactMsAgo) {
  const p = path.join(tmp, name + ".jsonl");
  const lines = [JSON.stringify({ type: "user", timestamp: iso(2 * 3600e3), message: { content: "start" } })];
  if (withCompactMsAgo) lines.push(JSON.stringify({ type: "system", subtype: "compact_boundary", timestamp: iso(withCompactMsAgo) }));
  lines.push(JSON.stringify({ type: "assistant", timestamp: iso(0), message: { model: MODEL, usage: { input_tokens: 1000, cache_read_input_tokens: 659000 } } }));
  fs.writeFileSync(p, lines.join("\n") + "\n");
  return p;
}
const fresh = (n) => ({ HANDOFF_HOOKS_STATE: path.join(tmp, "fresh-state-" + n + ".json") });
const setAge = (msAgo) => fs.utimesSync(fsHandoff, new Date(Date.now() - msAgo), new Date(Date.now() - msAgo));
setAge(30 * 60e3);
r = runWith(fresh(1), { session_id: "FS1", cwd: fsProject, transcript_path: fsTranscript("fs1"), hook_event_name: "Stop" });
check("FS1 state file lost, handoff saved earlier in this chat: green, not orange", r.json && /^🟢 Context 66%/.test(r.json.systemMessage), r.out);
setAge(3 * 3600e3);
r = runWith(fresh(2), { session_id: "FS2", cwd: fsProject, transcript_path: fsTranscript("fs2"), hook_event_name: "Stop" });
check("FS2 handoff saved before this chat started: orange (this chat's work is not in it)", r.json && /^🟠 Context 66%/.test(r.json.systemMessage), r.out);
setAge(90 * 60e3);
r = runWith(fresh(3), { session_id: "FS3", cwd: fsProject, transcript_path: fsTranscript("fs3", 60 * 60e3), hook_event_name: "Stop" });
check("FS3 handoff saved before the last compaction: orange", r.json && /^🟠 Context 66%/.test(r.json.systemMessage), r.out);
setAge(30 * 60e3);
r = runWith(fresh(4), { session_id: "FS4", cwd: fsProject, transcript_path: fsTranscript("fs4", 60 * 60e3), hook_event_name: "PreCompact" });
check("FS4 PreCompact also reads the chat's record: handoff saved after the last compaction counts as saved", /was saved/.test(r.out), r.out);

// ---- v1.3.0: the start-of-chat note points to RULES.md ----
const rulesProject = path.join(tmp, "Rules Project");
fs.mkdirSync(path.join(rulesProject, "_handoff"), { recursive: true });
fs.writeFileSync(path.join(rulesProject, "_handoff", "handoff.md"), "# handoff.md\n");
known(rulesProject);
r = run({ session_id: "RS0", cwd: rulesProject, hook_event_name: "SessionStart", source: "startup" });
check("RS0 no RULES.md yet: the note is as before (no rules sentence)", r.json && !/RULES\.md/.test(r.json.hookSpecificOutput.additionalContext), r.out);
fs.writeFileSync(path.join(rulesProject, "_handoff", "RULES.md"), "# RULES.md\n## Standing instructions\n");
r = run({ session_id: "RS1", cwd: rulesProject, hook_event_name: "SessionStart", source: "startup" });
check("RS1 RULES.md exists: the note says to read it in full first", r.json && /Read .*RULES\.md in full first/.test(r.json.hookSpecificOutput.additionalContext), r.out);
fs.writeFileSync(path.join(rulesProject, "CLAUDE.md"), "# Project\n\n@_handoff/RULES.md\n");
r = run({ session_id: "RS2", cwd: rulesProject, hook_event_name: "SessionStart", source: "compact" });
check("RS2 CLAUDE.md loads RULES.md: the note says it is already loaded (no second read)", r.json && /already loaded through CLAUDE\.md/.test(r.json.hookSpecificOutput.additionalContext), r.out);

// ---- v1.3.3: a chat opened in a subfolder may not get the rules through CLAUDE.md ----
const rulesSub = path.join(rulesProject, "Sub Folder");
fs.mkdirSync(rulesSub, { recursive: true });
r = run({ session_id: "RS3", cwd: rulesSub, hook_event_name: "SessionStart", source: "startup" });
check("RS3 chat opened in a subfolder: the note never claims the rules are already loaded", r.json && !/already loaded through CLAUDE/.test(r.json.hookSpecificOutput.additionalContext), r.out);
check("RS4 chat opened in a subfolder: the note says to read RULES.md unless its text is already in the chat", r.json && /not already in this conversation, read .*RULES\.md in full first/.test(r.json.hookSpecificOutput.additionalContext), r.out);
r = run({ session_id: "RS5", cwd: rulesProject + path.sep, hook_event_name: "SessionStart", source: "startup" });
check("RS5 project folder itself, with a trailing slash: still says already loaded", r.json && /already loaded through CLAUDE\.md/.test(r.json.hookSpecificOutput.additionalContext), r.out);

// ---- v1.3.0: a handoff stops being "green" once many turns came after it ----
const staleProject = path.join(tmp, "Stale Check");
fs.mkdirSync(path.join(staleProject, "_handoff"), { recursive: true });
fs.writeFileSync(path.join(staleProject, "_handoff", "handoff.md"), "# handoff.md\n");
giveYes(staleProject);
let turns13 = "# auto-log.md\n\n<!-- handoff: read by /handoff up to here --> Session 1\n";
for (let i = 0; i < 13; i++) turns13 += `\n### 01/12/2026 10:${String(i).padStart(2, "0")} | session x\nUser (verbatim):\n~~~~text\nturn ${i}\n~~~~\n`;
fs.writeFileSync(path.join(staleProject, "_handoff", "auto-log.md"), turns13);
fs.utimesSync(path.join(staleProject, "_handoff", "handoff.md"), new Date(Date.now() - 30 * 60e3), new Date(Date.now() - 30 * 60e3));
r = runWith(fresh(5), { session_id: "ST1", cwd: staleProject, transcript_path: fsTranscript("st1"), hook_event_name: "Stop" });
check("ST1 handoff saved in this chat but 13 turns ago: orange, says it is 13 turns old", r.json && /^🟠 Context 66% · last handoff .* is 13 turns old · run \/handoff again/.test(r.json.systemMessage), r.out);
fs.writeFileSync(path.join(staleProject, "_handoff", "auto-log.md"), turns13.split("\n### ").slice(0, 4).join("\n### "));
r = runWith(fresh(6), { session_id: "ST2", cwd: staleProject, transcript_path: fsTranscript("st2"), hook_event_name: "Stop" });
check("ST2 only 3 turns since the handoff: still green", r.json && /^🟢 Context 66%/.test(r.json.systemMessage), r.out);

// Registry: opening a folder doesn't add it to /handoff-search; a known project's date is kept up to date.
const opened = path.join(tmp, "Only Opened");
fs.mkdirSync(path.join(opened, "_handoff"), { recursive: true });
fs.writeFileSync(path.join(opened, "_handoff", "handoff.md"), "# handoff.md\n");
run({ session_id: "OO", cwd: opened, hook_event_name: "SessionStart", source: "startup" });
const regOf = () => JSON.parse(fs.readFileSync(path.join(DATA, "projects.json"), "utf8")).projects;
check("AA a project with a _handoff/ folder that no command ran in is not added to the search list", !Object.keys(regOf()).some((k) => path.resolve(k) === path.resolve(opened)), JSON.stringify(regOf()));
check("AB a known project's last-seen date is updated", regOf()[path.resolve(rulesProject)].lastSeen > 1, JSON.stringify(regOf()));

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\nhandoff-hooks.js: ${count - failures}/${count} passed\n`);

// ---- The other suites, at the same time (each has its own temporary folder); "--only" leaves them out ----
const others = process.argv.includes("--only") ? [] : ["test-status.js", "test-save.js", "test-fixes.js", "test-fixes-2.js", "test-fixes-3.js", "test-fixes-4.js", "test-fixes-5.js", "test-fixes-6.js", "test-fixes-7.js", "test-fixes-8.js", "test-fixes-9.js", "test-case-study.js", "test-private.js", "test-skill.js"];
Promise.all(others.map((t) => new Promise((done) => {
  execFile(process.execPath, [path.join(__dirname, t)], { encoding: "utf8", env: process.env, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => done({ text: stdout + stderr, bad: !!err }));
}))).then((all) => {
  for (const o of all) process.stdout.write(o.text);
  process.exitCode = failures || all.some((o) => o.bad) ? 1 : 0;
});
