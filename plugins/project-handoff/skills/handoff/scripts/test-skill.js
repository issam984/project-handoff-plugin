#!/usr/bin/env node
// Checks the plugin's skills and manifests against Anthropic's skill guidance and Claude Code's
// plugin rules. Run by test-hooks.js, or on its own:  node test-skill.js
const fs = require("fs");
const path = require("path");

const PLUGIN = path.resolve(__dirname, "..", "..", "..");
const MARKET = path.resolve(PLUGIN, "..", "..");
let failures = 0, count = 0;
function check(name, cond, detail) {
  count++;
  if (cond) console.log(`  pass  ${name}`);
  else { failures++; console.log(`  FAIL  ${name}\n        ${detail}`); }
}
const read = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } };

console.log("Skill and manifest checks\n");

// Frontmatter keys Claude Code accepts for skills (plugin skills may use them all).
const ALLOWED = new Set(["name", "description", "when_to_use", "argument-hint", "arguments", "disable-model-invocation", "user-invocable",
  "allowed-tools", "disallowed-tools", "model", "effort", "context", "agent", "background", "hooks", "paths", "shell", "license", "compatibility", "metadata"]);
const MAX_TOKENS = 4500; // after a compact Claude Code re-injects at most 5,000 tokens of a skill

const skillsDir = path.join(PLUGIN, "skills");
const skills = fs.readdirSync(skillsDir).filter((d) => fs.existsSync(path.join(skillsDir, d, "SKILL.md")));
check("skills found: " + skills.join(", "), skills.includes("handoff") && skills.includes("handoff-search") && skills.includes("handoff-resume"), skills.join(","));

for (const s of skills) {
  const file = path.join(skillsDir, s, "SKILL.md");
  const text = read(file).replace(/\r/g, "");
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  check(`${s}: has frontmatter`, !!m, "no --- block at the top");
  if (!m) continue;
  const fm = {};
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (kv) fm[kv[1]] = kv[2].replace(/^"(.*)"$/, "$1");
  }
  const unknown = Object.keys(fm).filter((k) => !ALLOWED.has(k));
  check(`${s}: only known frontmatter keys`, !unknown.length, unknown.join(", "));
  check(`${s}: name matches its folder and is lowercase-hyphen`, fm.name === s && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(fm.name || "") && fm.name.length <= 64, fm.name);
  const d = fm.description || "";
  check(`${s}: description 1-1024 characters, no angle brackets`, d.length > 0 && d.length <= 1024 && !/[<>]/.test(d), `${d.length} chars`);
  check(`${s}: manual only (disable-model-invocation: true)`, fm["disable-model-invocation"] === "true", fm["disable-model-invocation"]);
  const lines = text.split("\n").length;
  const tokens = Math.round(text.length / 4);
  check(`${s}: ${lines} lines (max 500), about ${tokens} tokens (max ${MAX_TOKENS})`, lines <= 500 && tokens <= MAX_TOKENS, `${lines} lines, ${tokens} tokens`);
  // Every bundled file the skill points to must exist.
  const refs = [...text.matchAll(/`(references\/[^`]+\.md)`/g)].map((x) => path.join(skillsDir, s, x[1]));
  const scripts = [...text.matchAll(/\$\{CLAUDE_SKILL_DIR\}\/([^"`\s]+)/g)].map((x) => path.join(skillsDir, s, x[1]))
    .concat([...text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^"`\s]+)/g)].map((x) => path.join(PLUGIN, x[1])));
  const missing = [...refs, ...scripts].filter((p) => !fs.existsSync(p));
  check(`${s}: every referenced file exists (${refs.length + scripts.length} references)`, !missing.length, missing.join("; "));
  check(`${s}: no "<this skill's folder>" placeholders left`, !/this skill's folder>/.test(text), "found");
}

// Reference files over 300 lines need a table of contents.
for (const s of skills) {
  const dir = path.join(skillsDir, s, "references");
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    const t = read(path.join(dir, f));
    const n = t.split("\n").length;
    check(`${s}/references/${f}: ${n} lines${n > 300 ? ", has contents list" : ""}`, n <= 300 || /contents/i.test(t.slice(0, 800)), "long file without contents");
  }
}

// Manifests.
const plugin = JSON.parse(read(path.join(PLUGIN, ".claude-plugin", "plugin.json")) || "{}");
const market = JSON.parse(read(path.join(MARKET, ".claude-plugin", "marketplace.json")) || "{}");
const entry = (market.plugins || []).find((p) => p.name === plugin.name) || {};
check(`plugin.json version ${plugin.version} matches marketplace.json ${entry.version}`, plugin.version && plugin.version === entry.version, "");
const opts = plugin.userConfig || {};
const badOpt = Object.entries(opts).filter(([, o]) => !o.type || !o.title || !o.description || "options" in o);
check("userConfig options are complete and avoid 'options' (needs Claude Code 2.1.271+)", !badOpt.length, badOpt.map(([k]) => k).join(","));

const hooks = JSON.parse(read(path.join(PLUGIN, "hooks", "hooks.json")) || "{}").hooks || {};
const KNOWN = new Set(["SessionStart", "UserPromptSubmit", "Stop", "PreCompact", "PostCompact", "SessionEnd", "PreToolUse", "PostToolUse"]);
check("hooks.json uses known events only: " + Object.keys(hooks).join(", "), Object.keys(hooks).every((e) => KNOWN.has(e)), "");
const hookScripts = Object.values(hooks).flat().flatMap((g) => g.hooks).flatMap((h) => h.args || [])
  .filter((a) => a.includes("${CLAUDE_PLUGIN_ROOT}")).map((a) => path.join(PLUGIN, a.replace("${CLAUDE_PLUGIN_ROOT}/", "")));
check("every hook script exists", hookScripts.length > 0 && hookScripts.every((p) => fs.existsSync(p)), hookScripts.join("; "));

console.log(`\nSkill and manifest checks: ${count - failures}/${count} passed\n`);
process.exit(failures ? 1 : 0);
