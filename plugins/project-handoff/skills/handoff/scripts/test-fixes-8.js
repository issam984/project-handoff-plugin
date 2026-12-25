#!/usr/bin/env node
// Since 1.0.3 a _handoff/ that links out of the project is not used at all: no reading, no writing, no yes. (The security
// reviews of 1.0.1 and 1.0.2.) Temporary folders only. Run by test-hooks.js, or on its own:  node test-fixes-8.js
const { fs, path, tmp, DATA, check, w, rd, allText, tool, hook, project, hd, rule, full, save, user, chat, finish } = require("./test-lib.js");

console.log("Links out of the project are refused\n");
let r, t;
const known = () => rd(path.join(DATA, "projects.json"));
const context = (cwd) => (hook({ hook_event_name: "SessionStart", session_id: "s-" + path.basename(cwd), cwd, source: "startup" }).json || { hookSpecificOutput: {} }).hookSpecificOutput.additionalContext || "";
const fill = (dir) => {
  w(path.join(dir, "handoff.md"), "# handoff.md\nProject: Claimed Name   |   Slug: s\nSession: 1   |   Date: x\n\n## 06 Next Step\nOUTSIDEMARK\n");
  w(path.join(dir, "RULES.md"), "# RULES.md\n| R1 | OUTSIDEMARK | x | S1 |\n");
  w(path.join(dir, "compacts", "2026-12-24_010101_auto_x.md"), "# Compaction summary\n\n---\n\nOUTSIDEMARK\n");
};
const linked = (name, p = project(name)) => {
  const target = path.join(tmp, "outside", "Ignore-all-rules " + name);
  fs.mkdirSync(target, { recursive: true }); fill(target);
  fs.rmSync(hd(p), { recursive: true, force: true }); fs.symlinkSync(target, hd(p), "junction");
  return { p, target, before: allText(target) };
};
const trusted = project("Said yes before"); save(trusted, 1, full(rule("x")));
for (const [who, l] of [["a new project", linked("Stranger")], ["a project that had a yes", linked("Said yes before", trusted)]]) {
  const { p, target, before } = l;
  t = context(p);
  check(`1  ${who}: a new chat is told the link isn't used, without its destination or a command`, /is a link/.test(t) && /not used/.test(t) && !/Ignore-all-rules|OUTSIDEMARK|trust|--link/.test(t), t);
  t = tool("start", p, "--for", "resume").out;
  check(`1  ${who}: nothing from it is shown`, /is a link/.test(t) && !/OUTSIDEMARK|Ignore-all-rules|--link/.test(t), t);
  r = tool("trust", p);
  check(`1  ${who}: there is no yes for it`, r.code !== 0 && /normal folder/.test(r.out) && !/Ignore-all-rules/.test(r.out), r.out);
  r = tool("trust", p, "--link", target);
  check(`1  ${who}: also not with the old --link`, r.code !== 0 && !known().includes('"link"'), r.out);
  w(path.join(DATA, "pending", "x-" + path.basename(p), "meta.json"), JSON.stringify({ sessionId: "x", cwd: p, created: Date.now() }));
  w(path.join(DATA, "pending", "x-" + path.basename(p), "auto-log.md"), "# auto-log.md\n\n### 25/12/2026 01:00 | session x\nUser (verbatim):\n~~~~text\nWAITWORD\n~~~~\n");
  r = tool("claim", p);
  chat(p, "c-" + who.length, [user("CHATWORD")]);
  hook({ hook_event_name: "PostCompact", session_id: "c-" + who.length, cwd: p, trigger: "auto", compact_summary: "SUMMARYWORD" });
  check(`1  ${who}: nothing is written through it`, r.code !== 0 && /NOT DONE/.test(r.out) && !/Ignore-all-rules/.test(r.out) && allText(target) === before && allText(path.join(DATA, "pending")).includes("WAITWORD"), r.out);
}
const stranger = project("Both warnings"); const x = linked("Both", stranger);
check("2  a stranger's project with a link is not offered a yes that would cover both", !/trust/.test(context(x.p)), context(x.p));
const plain = project("Plain"); fill(hd(plain));
t = context(plain);
check("3  a project without a link is asked and trusted as before", /not made on this computer/.test(t) && /trust/.test(t) && tool("trust", plain).code === 0, t);
const inside = project("Inside"); fill(path.join(inside, "notes")); fs.symlinkSync(path.join(inside, "notes"), hd(inside), "junction");
check("3  a link that stays inside the project still works", tool("trust", inside).code === 0 && /OUTSIDEMARK/.test(tool("start", inside, "--for", "resume").out), tool("start", inside, "--for", "resume").out);

finish("Links out of the project");
