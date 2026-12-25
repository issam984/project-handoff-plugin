// The short way through a handoff. Used by handoff-status.js; not run on its own.
//
//   brief(...)  what `start` prints: only what this chat cannot already see, within a size limit
//   save(...)   turns one draft file (_handoff/.handoff-draft-<chat>.md) into RULES.md, RULES-history.md,
//               handoff.md, FILES.md and PROCESS_LOG.md
//
// Why: every extra step of /handoff re-sends the whole conversation, which is most of its cost. So the
// draft holds only what needs judgement; numbers, dates, headers, tables and copies are made here.
// Nothing is written until every check has passed, and if a write fails the old files are put back.
const fs = require("fs");
const path = require("path");
const os = require("os");

const DRAFT = ".handoff-draft.md"; // when the chat's ID is not known; otherwise every chat has its own
const LOCK = ".handoff-save.lock";
const MAX_BRIEF = 28000;  // characters; Claude Code cuts command output at about 30,000
const MAX_RULES = 9000;   // longer than this, Claude reads RULES.md itself: rules are never cut
const MAX_HANDOFF = 7000;
const MAX_DIARY = 7000;
const LONG_HANDOFF = 900; // words
const MAX_SUMMARY = 6000;
const JOURNAL = ".handoff-commit.json";
const GROUP_FILES_ABOVE = 40;
const MAX_GROUPS = 25; // lines for one list of files
const MAX_CANDIDATES = 9000;

module.exports = (h) => {
  const { read, raw, exists, fmt, rel, norm, cells, sectionLines, CONSUMED_MARK } = h;
  const lines = (t) => String(t || "").replace(/\r/g, "").split("\n");
  const pad = (n) => String(n).padStart(2, "0");
  const cut = (t, max, where) => (t.length <= max ? t : t.slice(0, max).replace(/\n[^\n]*$/, "") + `\n[... cut here; the rest is in ${where}]`);
  // Text in a table cell: a bare | or a line break would break the table.
  const cell = (t) => String(t || "").trim().replace(/\r?\n/g, " ").replace(/(?<!\\)\|/g, "\\|");
  // Splits "a | b | c" and "| a | b | c |"; \| stays inside a cell.
  const splitRow = (row) => row.trim().replace(/^\|/, "").replace(/([^\\])\|\s*$/, "$1").split(/(?<!\\)\|/);
  const tidy = (c) => c.trim().replace(/\\\|/g, "|");
  const fields = (row) => splitRow(row).map(tidy);
  // A line that still holds one of the form's own <hints>. Any other <tag> is the user's text.
  const FORM = read(path.join(__dirname, "..", "references", "draft.md"));
  const HINTS = [...new Set(FORM.match(/<[^<>\n]{6,}>/g) || [])];
  const FORM_LINES = new Set(FORM.split("\n").map((l) => l.trim()).filter((l) => l.includes("<")));
  // "form" = an untouched line of the form, left out without a word. "left" = a filled-in line that still holds a hint:
  // that needs an answer, never a silent drop. A hint inside quotes or code is the user's own text.
  const SHORT = /^(?:<who>|<file>|<path>)$/;
  function hintState(l) {
    // <who>, <file> and <path> are short enough to be the user's own words, except as a whole field of a line.
    if (/\|/.test(l) && !FORM_LINES.has(l.trim()) && splitRow(l).some((c) => SHORT.test(c.split(",")[0].trim())) && /[\p{L}\d]{3,}/u.test(l.replace(/<[^<>\n]{2,}>/g, ""))) return "left";
    if (!HINTS.some((x) => l.includes(x))) return "";
    if (FORM_LINES.has(l.trim()) || !/[\p{L}\d]{3,}/u.test(l.replace(/<[^<>\n]{2,}>/g, "").replace(/^\s*\|?\s*[RDFP]\d*\s*\|/, ""))) return "form";
    if (HINTS.some((x) => ['"' + x + '"', "“" + x + "”", "«" + x + "»"].some((q) => l.includes(q)))) return "left";
    const bare = l.replace(/"[^"]*"|“[^”]*”|«[^»]*»|`[^`]*`/g, "");
    return HINTS.some((x) => bare.includes(x)) ? "left" : "";
  }
  const isPlaceholder = (row) => hintState(row) === "form";
  // Like fields(), but a | inside "quotes", “quotes” or `code` belongs to the text. Falls back to a plain split
  // when a quote is never closed (5" screens).
  function draftFields(line) {
    const plain = splitRow(line.replace(/^\s*[-*]\s+(?=\|?\s*[RDFP]\d*\s*\|)/, ""));
    const out = [];
    let cur = null;
    for (const p of plain) {
      cur = cur === null ? p : `${cur}|${p}`;
      const n = (re) => (cur.match(re) || []).length;
      if (n(/"/g) % 2 === 0 && n(/`/g) % 2 === 0 && n(/“/g) === n(/”/g) && n(/«/g) === n(/»/g)) { out.push(cur); cur = null; }
    }
    return (cur === null ? out : plain).map(tidy);
  }
  // "| **R1** |" and "| R1 |" are the same rule.
  const ruleId = (l) => { const m = l.match(/^\|\s*[*_`]*([RDFP]\d+)[*_`]*\s*\|/); return m ? m[1] : ""; };
  const isNone = (t) => /^\s*[-*|]*\s*none\b[\s.|]*$/i.test(t);

  // ---- which part of the diary this chat can still see ------------------------------------------

  // "DD/MM/YYYY HH:MM" -> ms
  function logTime(t) {
    const m = String(t).match(/(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})/);
    return m ? new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]).getTime() : 0;
  }
  // When this chat last compacted, from the saved summaries' file names (0 = never).
  // Before a project's first handoff they wait in the plugin's own folder, so every folder is looked at. A typed
  // /compact in the diary counts too, in case its summary was never saved.
  function lastCompactOf(dirs, sid, diary) {
    let last = 0;
    if (!sid) return 0;
    for (const m of diary.matchAll(/^### ([^\n]*)\n(?:- [^\n]*\n)*?- Command typed: `\/compact\b/gm)) if (m[1].includes(`session ${sid}`)) last = Math.max(last, logTime(m[1]));
    for (const dir of dirs) try {
      for (const f of fs.readdirSync(path.join(dir, "compacts"))) {
        const m = f.match(/^(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})_.*_([A-Za-z0-9-]{1,8})\.md$/);
        if (m && m[7] === sid) last = Math.max(last, new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime());
      }
    } catch {}
    return last;
  }
  const logWhen = (block) => (block.match(/^### ([^|\n]*)/) || [, ""])[1].trim();
  const shortId = (sid) => (sid && !/[${}]/.test(sid) && sid !== "true" ? String(sid).slice(0, 8) : "");

  // Unread diary turns, split into those this chat still shows and those it does not.
  function splitDiary(log, sid, compactedAt) {
    const blocks = h.afterMark(log.replace(/\r/g, "")).replace(/^<!-- moved in: [^\n]* -->\n?/gm, "").split(/\n(?=### )/).filter((b) => /^### /.test(b.trim())).map((b) => b.trim());
    const seen = [], unseen = [];
    for (const b of blocks) {
      const head = b.split("\n")[0];
      const mine = sid && head.includes(`session ${sid}`);
      // The diary has minutes only, so a turn in the same minute as the compact counts as not visible.
      (mine && logTime(head) > compactedAt ? seen : unseen).push(b);
    }
    return { seen, unseen };
  }

  // Commands matter less than words: keep two per turn, short.
  function shortActions(block) {
    const all = block.split("\n");
    const runs = all.filter((l) => /^- Ran \(/.test(l));
    let n = 0;
    const kept = all.filter((l) => !/^- Ran \(/.test(l) || ++n <= 2).map((l) => (/^- (Ran|Tool error) \(/.test(l) && l.length > 130 ? l.slice(0, 130) + "..." : l));
    if (runs.length > 2) kept.push(`- ... and ${runs.length - 2} more commands`);
    return kept.join("\n");
  }

  // ---- one draft per chat, one save at a time ------------------------------------------------------

  const draftName = (sid) => (shortId(sid) ? `.handoff-draft-${shortId(sid).replace(/[^A-Za-z0-9_-]/g, "_")}.md` : DRAFT);
  // How long the log was when `start` printed it, so that `save` can show what came after.
  const seenFile = (sid) => path.join(h.dataDir(), "seen", `${shortId(sid).replace(/[^A-Za-z0-9_-]/g, "_")}.json`);
  function remember(hdir, sid) {
    if (!shortId(sid)) return;
    try {
      let size = 0;
      try { size = fs.statSync(path.join(hdir, "auto-log.md")).size; } catch {}
      h.makeDir(path.dirname(seenFile(sid)));
      fs.writeFileSync(seenFile(sid), JSON.stringify({ hdir, size, time: Date.now() }));
    } catch {}
  }
  function arrivedSince(hdir, sid) {
    if (!shortId(sid)) return [];
    let seen = null;
    try { seen = JSON.parse(fs.readFileSync(seenFile(sid), "utf8")); } catch {}
    if (!seen || seen.hdir !== hdir) return [];
    let buf = Buffer.alloc(0);
    try { buf = fs.readFileSync(path.join(hdir, "auto-log.md")); } catch {}
    if (buf.length <= seen.size) return [];
    return buf.subarray(seen.size).toString("utf8").replace(/\r/g, "").split(/\n(?=### )/).map((b) => b.trim())
      .filter((b) => /^### /.test(b) && !b.split("\n")[0].includes(`session ${shortId(sid)}`));
  }
  function lockHolder(file) {
    try {
      const age = Date.now() - fs.statSync(file).mtimeMs;
      let who = {};
      try { who = JSON.parse(fs.readFileSync(file, "utf8")); } catch { if (age > 3000) return "gone"; } // never finished writing it
      if (who.host === os.hostname() && who.pid) { try { process.kill(who.pid, 0); } catch (e) { if (e.code === "ESRCH") return "gone"; } }
      return age > 60 * 1000 ? "gone" : "busy";
    } catch { return ""; }
  }
  const lockedByOther = (hdir) => lockHolder(path.join(hdir, LOCK)) === "busy";
  function takeLock(dir) {
    const file = path.join(dir, LOCK);
    for (let i = 0; i < 15; i++) {
      try {
        fs.writeFileSync(file, JSON.stringify({ pid: process.pid, host: os.hostname() }), { flag: "wx" });
        process.on("exit", () => { try { fs.unlinkSync(file); } catch {} });
        return true;
      } catch (e) {
        if (e.code !== "EEXIST") return e.code === "ENOENT"; // no _handoff/ folder: there is no draft either, which save reports
        if (lockHolder(file) === "gone") { try { fs.unlinkSync(file); } catch {} } else h.pause(200);
      }
    }
    return false;
  }

  // ---- start: the brief ---------------------------------------------------------------------------

  // Many files are shown per folder, and many folders per folder above them, so the list never pushes out what matters.
  function groupFiles(files) {
    if (files.length <= GROUP_FILES_ABOVE) return files.map((f) => `- ${f.rel}`);
    const group = (depth) => {
      const by = new Map();
      for (const f of files) { const d = path.posix.dirname(f.rel).split("/").slice(0, depth).join("/"); by.set(d, [...(by.get(d) || []), f.rel]); }
      return by;
    };
    let depth = Math.max(...files.map((f) => f.rel.split("/").length));
    let by = group(depth);
    while (by.size > MAX_GROUPS && depth > 1) by = group(--depth);
    const all = [...by].map(([d, list]) => {
      const folders = new Set(list.map((f) => path.posix.dirname(f))).size;
      if (folders > 1) return `- ${d}/ (${list.length} files in ${folders} folders)`;
      return `- ${d === "." ? "" : d + "/ "}(${list.length}): ${list.slice(0, 6).map((f) => path.posix.basename(f)).join(", ")}${list.length > 6 ? ", ..." : ""}`;
    });
    return all.length <= MAX_GROUPS ? all : [...all.slice(0, MAX_GROUPS), `... and ${all.length - MAX_GROUPS} more folders`];
  }

  // What `start` prints, most important first. The user's own messages come before any list of files: on a project with a
  // thousand files they were cut off, and the next save then marked them as read.
  const ORDER = [/^(?:Rules$|No RULES\.md)/, /^handoff\.md/, /^Not captured/, /^Captured messages/, /^Messages that sound/, /^Feedback/, /^Last session/, /^Compaction/, /^Files changed/, /^Files not/];
  const LAST_VITAL = 4;
  const titleOf = (part) => (part.match(/^===== (.*?) =====/) || [])[1] || "";
  const placeOf = (part) => (titleOf(part) ? ORDER.findIndex((x) => x.test(titleOf(part))) : /^Captured since/.test(part) ? 3 : -1);
  function fit(parts, max, handoff, hasRules) {
    parts = [...parts].sort((a, b) => placeOf(a) - placeOf(b));
    const NOTE = 700;
    // handoff.md gives way to the rules and the messages: it is a file that can be read, and says so here.
    const i = parts.findIndex((p) => placeOf(p) === 1);
    if (i >= 0) {
      const room = max - NOTE - parts.reduce((n, p, k) => n + (k !== i && placeOf(p) <= LAST_VITAL ? p.length + 2 : 0), 0);
      if (parts[i].length > room || handoff.length > MAX_HANDOFF + 3000) {
        const size = Math.max(2000, Math.min(room, MAX_HANDOFF + 3000) - 600), where = "_handoff/handoff.md: read it";
        const main = ["06", "01", "02"].map((n) => sectionOf(handoff, n));
        if (!main.some(Boolean)) parts[i] = `===== handoff.md =====\n${cut(handoff, size, where)}`; // written by hand
        else {
          // Before RULES.md existed, the rules stood in handoff.md itself, so then those parts come first.
          const old = hasRules ? [] : ["Working Conventions", "Key Decisions", "Key Prompts"].map((n) => { const l = sectionLines(handoff, n); return l && l.join("").trim() ? `## ${n}\n${l.join("\n").trim()}` : ""; });
          const open = openItems(handoff);
          const short = [main[0], open ? "### Open Items\n" + open : "", ...old, main[1], main[2]].filter(Boolean).join("\n\n");
          const left = lines(handoff).filter((l) => /^#{2,3}\s/.test(l) && !short.includes(l.replace(/^#+\s*/, "").trim())).map((l) => l.replace(/^#+\s*/, "").replace(/\s*\(.*$/, "").trim());
          parts[i] = `===== handoff.md, shortened =====\n${cut(short, size, where)}\n[${left.length ? `Left out here: ${left.join(", ").slice(0, 300)}. ` : ""}Read _handoff/handoff.md in full before you rely on this.]`;
        }
      }
    }
    const shown = [], missing = [];
    let left = max - NOTE;
    for (const p of parts) {
      if (p.length + 2 <= left) { shown.push(p); left -= p.length + 2; continue; }
      if (titleOf(p)) missing.push(titleOf(p).slice(0, 80));
      if (left > 1000) { shown.push(cut(p, left - 100, "_handoff/")); left = 0; }
    }
    if (missing.length) shown.push(`[Not shown, or not complete, for lack of room: ${missing.join("; ").slice(0, 500)}. Look in _handoff/auto-log.md, PROCESS_LOG.md or FILES.md if you need it.]`);
    return shown.join("\n\n");
  }
  // Earlier versions logged the brief of another chat as the user's words.
  const notUser = (t) => t.replace(/User \((?:verbatim|start of the message)\):(\n~{4,}text\n| )(?=\s*Background \(from the session that started this one\))/g, "Brief written by another Claude chat, not the user's words:$1");

  function rulesPart(rulesText, loaded, session, file) {
    if (!rulesText) return null;
    const rows = lines(rulesText).filter(ruleId);
    if (!loaded && rulesText.length > MAX_RULES) return `READ THIS FILE IN FULL before anything else: ${file}\nIt holds ${rows.length} rules in force and is too long to print here.`;
    if (!loaded) return `RULES.md (rules in force: read all of it)\n${rulesText.trim()}`;
    // Loaded when the chat opened, so rows added since then may be new to it: repeat the last handoff's.
    const recent = rows.filter((r) => { const n = Number((fields(r).pop().match(/S(\d+)/) || [])[1] || 0); return n >= session - 1; });
    return `RULES.md: ${rows.length} rows, already in this chat through CLAUDE.md, so not printed again.` +
      (recent.length ? ` Added in the last handoff:\n${cut(recent.join("\n"), 3000, "_handoff/RULES.md")}` : "");
  }

  // mode: "handoff" or "resume"
  function brief(st, opts, mode) {
    // First finish a save that was cut off (not one that is running now), then look at everything again. Never in a folder
    // whose notes may not be used yet: the leftovers would be a stranger's.
    let recovered = "";
    if (st.known && !st.stop && !lockedByOther(st.hdir)) { recovered = recover(st.hdir); if (recovered) st = h.collect(st.start, opts); }
    const { proj, hdir, warnings, lastSaved, session, listed, isKnown, header, pending, notes } = st;
    const resume = mode === "resume";
    const sid = resume ? "" : shortId(h.opt1(opts, "session"));

    const parts = [];
    const add = (title, text) => { if (text && text.trim()) parts.push(`===== ${title} =====\n${text.trim()}`); };

    const top = [`Project: ${header ? header.name : path.basename(proj.folder)}`, `Project folder: ${proj.folder}`];
    top.push(resume ? `Last saved: handoff ${session - 1}${lastSaved ? `, ${fmt(lastSaved)}` : ""}` : `This is handoff ${session}${lastSaved ? `; the last one was saved ${fmt(lastSaved)}` : ", the project's first"}`);
    if (!st.known && !h.linkedAway(proj.folder)) top.push(h.notMadeHere(proj.folder)); // a link gets no yes (1.0.3)
    for (const n of notes) top.push(n);
    if (recovered) top.push(recovered);
    top.push(warnings.length ? (h.linkedAway(proj.folder) ? "STOP AND TELL THE USER: nothing can be saved here:\n- " : "STOP AND ASK THE USER before writing (once they confirm the folder, add --confirmed to the save command):\n- ") + warnings.join("\n- ") : "Warnings: none");
    if (!resume) top.push(st.caseLine);
    if (st.stop) { console.log([...top, h.WITHHELD].join("\n")); return; }
    parts.push(top.join("\n"));

    const handoff = read(path.join(hdir, "handoff.md")).replace(/\r/g, "");
    const savedBy = (handoff.match(/^Transcript:\s*claude --resume (\S+)/m) || [])[1];
    if (sid && savedBy && shortId(savedBy) !== sid) parts.push("ANOTHER CHAT saved the last handoff. Its state, next step and open items below are not yours to drop: carry over everything that is still true or open, next to your own.");
    const log = read(path.join(hdir, "PROCESS_LOG.md")).replace(/\r/g, "");
    const rulesText = read(path.join(hdir, "RULES.md")).replace(/\r/g, "");
    add("Rules", rulesPart(rulesText, st.rulesLoaded, session, path.join(hdir, "RULES.md")));
    if (proj.layout !== "none" && !rulesText) {
      const cands = h.ruleCandidates(handoff, log, true);
      add(`No RULES.md yet: rule-like lines from the whole history (${cands.length})`,
        (cut(cands.map((c) => `- "${c.text}"   (${c.where})`).join("\n"), MAX_CANDIDATES, "_handoff/PROCESS_LOG.md and handoff.md: read them") || "none found") +
        (resume ? "\nTreat them as in force unless a later session ended them." : "\nPut every one that still applies under @@ RULES, with its session as a last field, e.g. | S1. Do the same for the Key Decisions, Working Conventions and Key Prompts below."));
    }
    if (handoff) {
      if (resume || !rulesText) add("handoff.md", handoff); // shortened below when it is too long
      else add("handoff.md as last saved (goal, state, next step, open items)",
        ["01", "02", "06"].map((n) => sectionOf(handoff, n)).filter(Boolean).join("\n\n") + "\n\n### Open Items\n" + (openItems(handoff) || "None"));
    }
    const notOpened = "If you never opened one, say so (\"not opened\"); don't open files just for this.";

    const changed = listed.filter((f) => isKnown(f) && lastSaved && f.mtime > lastSaved);
    const fresh = listed.filter((f) => !isKnown(f) && f.rel !== "CLAUDE.md");
    add(`Files changed since the last handoff (${changed.length})`, changed.length ? groupFiles(changed).join("\n") + (resume ? "" : "\nTheir dates in FILES.md are updated for you; add a @@ FILES line only if the description or status changed.") : "");
    add(`Files not in FILES.md yet (${fresh.length})`, fresh.length ? groupFiles(fresh).join("\n") + (resume ? "" : "\nGive each a @@ FILES line, or one line for a whole folder: folder/ | ... " + notOpened) : "");

    const last = log.split(/^---\s*$/m).filter((s) => /^##\s*Session\s+\d+/m.test(s)).pop() || "";
    const open = (sectionLines(last, "Feedback received") || []).filter((l) => /^\|/.test(l) && /\|\s*open\b/i.test(l));
    if (resume) add("Last session in short", (sectionLines(last, "Conversation summary") || []).join("\n"));
    add("Feedback still open from the last session", open.join("\n"));

    // What was captured but is not visible in this chat.
    const pendingLog = pending.map((p) => read(path.join(p.dir, "auto-log.md"))).join("\n");
    const diary = read(path.join(hdir, "auto-log.md")) + "\n" + pendingLog;
    const compactedAt = lastCompactOf([hdir, ...pending.map((p) => p.dir)], sid, diary);
    const d = splitDiary(read(path.join(hdir, "auto-log.md")), sid, compactedAt);
    const p2 = splitDiary(pendingLog, sid, compactedAt);
    const unseen = [...d.unseen, ...p2.unseen], seen = d.seen.length + p2.seen.length;
    const summaries = [hdir, ...pending.map((p) => p.dir)].flatMap((dir) => h.compactsSince(dir, dir === hdir ? lastSaved : 0).map((f) => ({ f, dir })))
      .filter((x) => !sid || !x.f.includes(`_${sid}.md`)).sort((a, b) => (a.f < b.f ? -1 : 1)).slice(-1);
    for (const { f, dir } of summaries) add(`Compaction summary ${f} (a paraphrase, not exact words)`, cut(read(path.join(dir, "compacts", f)).split(/^---$/m).slice(1).join("---").replace(/<\/?summary>/g, "").trim(), resume ? MAX_SUMMARY : 2000, `_handoff/compacts/${f}`));

    const cutOff = d.seen.concat(d.unseen, p2.seen, p2.unseen).filter((b) => b.includes("[private text not logged: the tag was not closed")).map((b) => logWhen(b));
    add("Not captured", [...new Set(h.afterMark(diary).match(/^_\((?:Earlier turns of session|A part of session)[^\n]*\)_$/gm) || []),
      ...(cutOff.length ? [`The rest of ${cutOff.length} message(s) is not in the log, because of a private tag that was never closed: ${cutOff.slice(0, 8).join("; ")}. If a rule may stand after the tag, look in the chat or ask the user.`] : [])].join("\n"));
    if (!resume) remember(hdir, h.opt1(opts, "session"));

    const hits = h.unsavedRules(hdir, pendingLog);
    // Newest first when it has to be cut.
    add(`Messages that sound like a rule and are not in RULES.md (${hits.length})`, hits.length
      ? cut([...hits].reverse().map((u) => `- ${u.when}: "${u.text.slice(0, 400)}"`).join("\n"), 4500, "_handoff/auto-log.md") + "\nOnly a word search: it holds one-off requests, and it misses rules. The conversation itself is what counts."
      : "");
    if (unseen.length) {
      // Too much to print: keep the newest turns.
      const shown = [];
      let size = 0;
      for (const b of [...unseen].reverse()) { const t = notUser(h.digest([shortActions(b)])); size += t.length + 2; if (shown.length && size > MAX_DIARY) break; shown.unshift(t.length > MAX_DIARY ? cut(t, MAX_DIARY, "_handoff/auto-log.md") : t); }
      const older = unseen.length - shown.length;
      add(`Captured messages this chat cannot see: ${unseen.length} turn(s)${seen ? ` (${seen} more are still visible above and left out)` : ""}`,
        (older ? `[The ${older} oldest are not printed. Read them in _handoff/auto-log.md, below the last "read by /handoff" line, before relying on this list.]\n\n` : "") + shown.join("\n\n"));
    } else if (seen) parts.push(`Captured since the last handoff: ${seen} turn(s), all still visible in this chat, so not printed.`);

    let tail = "";
    if (!resume) {
      const long = tooLong(handoff);
      tail = `\n\n===== Your draft =====\nWrite it to: ${path.join(proj.folder, "_handoff", draftName(h.opt1(opts, "session")))}\nThis is handoff ${session}: give save --handoff ${session}.\nLeave out every part and line with nothing to say. Write a | inside a text as \\|. Never write the < > hints.${long ? `\nTHE LAST ${long} Write this one shorter: one short line per open item, and in the other parts only what is true now. Keep every item that is still open. The old version stays word for word in _handoff/history/.` : ""}\n\n${read(path.join(__dirname, "..", "references", "draft.md")).trim()}`;
    }
    console.log(fit(parts, MAX_BRIEF - tail.length, handoff, !!rulesText) + tail);
  }

  // ---- how long handoff.md is ----------------------------------------------------------------------

  // Every new chat reads handoff.md, so say when it has grown and which parts make it long. "" = fine.
  function tooLong(text) {
    const count = (t) => t.split(/\s+/).filter(Boolean).length;
    const words = count(text);
    if (words <= LONG_HANDOFF) return "";
    const parts = text.split(/^(?=#{2,3} )/m).slice(1).map((p) => ({ name: p.split("\n")[0].replace(/^#+\s*/, "").replace(/\s*\(.*$/, ""), n: count(p) }));
    return `handoff.md is ${words} words; about 700 is the aim. Longest parts: ${parts.sort((a, b) => b.n - a.n).slice(0, 3).map((p) => `${p.name} ${p.n}`).join(", ")}.`;
  }

  // ---- reading a handoff.md ------------------------------------------------------------------------

  const HEADINGS = {
    "01": "## 01 The Goal", "02": "## 02 Current State", "03": "## 03 Active Files (this session only; full list in FILES.md)",
    "04": "## 04 Changes Made (this session)", "05": "## 05 What Failed + Why", "06": "## 06 Next Step",
  };
  // "## 02 Current State", but also "## 2. State" or "## Current State" in a file the user edited by hand.
  const NAMES = { "01": /goal/i, "02": /current state/i, "03": /active files/i, "04": /changes/i, "05": /fail/i, "06": /next step/i };
  function headingIndex(all, n) {
    const at = (test) => { let code = false; return all.findIndex((l) => { if (/^\s*(```|~~~)/.test(l)) code = !code; return !code && /^##\s/.test(l) && test(l.replace(/^##\s*/, "")); }); };
    const exact = at((t) => new RegExp(`^${n}\\b`).test(t));
    if (exact >= 0) return exact;
    const number = at((t) => new RegExp(`^${Number(n)}(?:[.):]|\\s)`).test(t));
    return number >= 0 ? number : at((t) => !/^0?\d/.test(t) && NAMES[n].test(t) && t.split(/\s+/).length <= 4);
  }
  // Where a numbered section ends: the next heading of the same kind, or a --- line that closes it. A --- line in the
  // middle of the user's text does not.
  function sectionEnd(all, i) {
    let fenced = false;
    for (let j = i + 1; j < all.length; j++) {
      if (/^\s*(```|~~~)/.test(all[j])) fenced = !fenced;
      if (fenced) continue;
      if (/^##?\s/.test(all[j]) || /^###\s*(Open Items|Rules in force)/i.test(all[j])) return j;
      if (/^---\s*$/.test(all[j])) { const next = all.slice(j + 1).find((l) => l.trim()); if (next === undefined || /^#{1,3}\s/.test(next)) return j; }
    }
    return all.length;
  }
  // One numbered section with its heading, up to the next ## heading, --- line or Open Items.
  function sectionOf(text, n) {
    const all = lines(text), i = headingIndex(all, n);
    if (i < 0) return "";
    const j = sectionEnd(all, i);
    return [HEADINGS[n], ...all.slice(i + 1, j)].join("\n").trim();
  }
  // The draft's HANDOFF part: known headings start a section; anything else stays in the section it was written in.
  function parseSections(text) {
    const sec = { "01": [], "02": [], "03": [], "04": [], "05": [], "06": [], open: [], force: [], lost: [] };
    let cur = "lost", fenced = false;
    for (const l of lines(text)) {
      if (/^\s*(```|~~~)/.test(l)) fenced = !fenced;
      const m = !fenced && l.match(/^#{1,4}\s*(0[1-6])\b(?![a-z])/i);
      if (m) { cur = m[1]; continue; }
      if (!fenced && /^#{1,4}\s*Open Items/i.test(l)) { cur = "open"; continue; }
      if (!fenced && /^#{1,4}\s*Rules in force/i.test(l)) { cur = "force"; continue; }
      if (!fenced && (/^---\s*$/.test(l) || isPlaceholder(l))) continue;
      sec[cur].push(!fenced && /^#{1,3}\s/.test(l) ? l.replace(/^#+/, "####") : l);
    }
    const out = {};
    for (const [k, v] of Object.entries(sec)) out[k] = v.join("\n").trim();
    return out;
  }
  // Replaces what stands under one heading and leaves every other line of the file alone.
  function replaceSection(text, n, body) {
    const all = lines(text), i = headingIndex(all, n);
    if (i >= 0) return [...all.slice(0, i + 1), body, "", ...all.slice(sectionEnd(all, i))].join("\n");
    // Not there: before the next section that is, or before the open items.
    let to = Object.keys(HEADINGS).filter((k) => k > n).map((k) => headingIndex(all, k)).filter((k) => k >= 0).sort((x, y) => x - y)[0];
    if (to === undefined) {
      to = all.findIndex((l) => /^###\s*(Open Items|Rules in force)/i.test(l));
      if (to > 0 && /^---\s*$/.test(all[to - 1])) to--;
      if (to < 0) to = all.length;
    }
    return [...trimEnd(all.slice(0, to)), "", HEADINGS[n], body, "", ...all.slice(to)].join("\n");
  }
  function replaceUnder(text, heading, isHeading, body) {
    const all = lines(text);
    const i = all.findIndex(isHeading);
    if (i < 0) return [...trimEnd(all), "", heading, body, ""].join("\n");
    let j = i + 1, fenced = false;
    while (j < all.length && (fenced || !ends(all[j]))) { if (/^\s*(```|~~~)/.test(all[j])) fenced = !fenced; j++; }
    return [...all.slice(0, i + 1), body, "", ...all.slice(j)].join("\n");
  }
  const ends = (l) => /^#{1,3}\s/.test(l) || /^---\s*$/.test(l);
  const bodyOf = (sec) => lines(sec).slice(1).join("\n").trim();
  function under(text, title) {
    const all = lines(text);
    const i = all.findIndex((l) => new RegExp(`^###\\s*${title}`, "i").test(l));
    if (i < 0) return "";
    let j = i + 1;
    while (j < all.length && (/^####/.test(all[j]) || !/^#{1,3}\s/.test(all[j])) && !/^---\s*$/.test(all[j])) j++;
    return all.slice(i + 1, j).join("\n").trim();
  }
  const openItems = (t) => under(t, "Open Items");

  // ---- the draft -------------------------------------------------------------------------------------

  function parseDraft(text) {
    const parts = {};
    const before = [];
    const left = [];
    let cur = null, fence = "", swallowed = "";
    for (const l of lines(text.replace(/^\uFEFF/, ""))) {
      const f = l.match(/^\s*(`{3,}|~{3,})/);
      if (f) fence = !fence ? f[1] : l.trim().startsWith(fence) ? "" : fence;
      // "@@ RULES", "## @@ RULES:", "**@@ RULES (2)**": all the same heading. Not inside a code block (a diff has @@ too).
      const m = !fence && l.match(/^[\s#*_>-]*@@\s*([A-Za-z]+)\b/);
      if (m) { cur = m[1].toUpperCase(); parts[cur] = parts[cur] || []; continue; }
      if (!fence) swallowed = "";
      else if (!swallowed && /^\s*@@\s*(RULES|ENDED|HANDOFF|FILES|LOG)\b/.test(l)) swallowed = l.trim();
      if (!fence && hintState(l) === "left") left.push(l.trim());
      if (cur) parts[cur].push(l); else if (l.trim() && !f) before.push(l.trim());
    }
    const rowsOf = (k) => (parts[k] || []).filter((l) => l.trim() && !/^\s*\|?\s*:?-{3,}/.test(l) && !isPlaceholder(l) && !isNone(l));
    return { parts, before, left, swallowed, rows: rowsOf, text: (k) => (parts[k] || []).join("\n").trim() };
  }

  // ---- tables ------------------------------------------------------------------------------------------

  const RULE_TABLES = {
    R: { title: "Standing instructions", head: ["#", "Rule (word for word)", "Who, when, where", "Since"] },
    D: { title: "Decisions", head: ["#", "Decision", "Reason", "Since"] },
    F: { title: "Failure rules (do not retry)", head: ["#", "What failed", "Rule", "Since"] },
    P: { title: "Key prompts", head: ["#", "Label", "Where the full text is", "Since"] },
  };
  const row = (cs) => `| ${cs.join(" | ")} |`;
  const table = (head) => [row(head), `|${head.map(() => "---|").join("")}`];

  // Adds rows at the end of a section's table; makes the section or the table when missing.
  function addRows(all, title, head, rows) {
    if (!rows.length) return all;
    const key = title.split(" (")[0].toLowerCase();
    let i = all.findIndex((l) => /^##\s/.test(l) && l.toLowerCase().includes(key));
    if (i < 0) { return [...trimEnd(all), "", `## ${title}`, ...table(head), ...rows, ""]; }
    let end = i + 1;
    while (end < all.length && !/^##?\s/.test(all[end])) end++;
    let last = -1;
    for (let j = i + 1; j < end; j++) if (/^\s*\|/.test(all[j])) last = j;
    if (last < 0) return [...all.slice(0, i + 1), ...table(head), ...rows, "", ...all.slice(i + 1).filter((l, k) => k > 0 || l.trim())];
    // An old "None" row has done its job.
    const before = all.slice(0, last + 1).filter((l, j) => !(j > i && /^\|\s*(none|-)?\s*\|/i.test(l) && !fields(l).slice(1).some((c) => c && !/^(none|-)$/i.test(c))));
    return [...before, ...rows, ...all.slice(last + 1)];
  }
  const trimEnd = (all) => { const a = [...all]; while (a.length && !a[a.length - 1].trim()) a.pop(); return a; };

  // ---- save ----------------------------------------------------------------------------------------------

  function save(projectFolder, opts) {
    const amend = !!opts.amend, sid = h.opt1(opts, "session");
    const where = h.findProject(projectFolder);
    const FILES = ["RULES.md", "RULES-history.md", "handoff.md", "FILES.md", "PROCESS_LOG.md"];
    const busy = (text) => { console.log("NOT SAVED, nothing was changed. " + text); process.exit(1); };
    if (!takeLock(path.join(where.folder, "_handoff"))) busy("Another chat is saving a handoff of this project right now. Wait a moment, then run start again and save.");
    // A file that can't be read must stop the save: treated as empty, its rules would be gone.
    const bytes = {};
    const dir0 = where.layout === "older" ? where.folder : path.join(where.folder, "_handoff");
    for (const f of [...FILES, "auto-log.md"]) {
      try { bytes[f] = h.readStrict(path.join(dir0, f)); } catch (e) { busy(`${f} can't be read (${e.message}). Another program is probably using it. Close it there or wait a moment, then run save again.`); }
    }
    const st = h.collect(projectFolder, opts);
    const { proj, warnings, lastSaved, listed, header } = st;
    const recovered = recover(st.hdir);
    if (recovered) { console.log(recovered + " Run start again, then save."); process.exit(1); }
    const hdir = proj.layout === "none" ? path.join(proj.folder, "_handoff") : st.hdir;
    const own = path.join(proj.folder, "_handoff", draftName(sid)), shared = path.join(proj.folder, "_handoff", DRAFT);
    const draftFile = exists(own) || !exists(shared) ? own : shared;
    const fail = (list) => {
      console.log("NOT SAVED, nothing was changed. Fix this in the draft and run save again:\n- " + list.join("\n- "));
      process.exit(1);
    };
    if (!exists(draftFile)) fail([`There is no draft at ${draftFile}. Write it first, then run save.`]);
    if (draftFile === shared && shortId(sid)) {
      let since = Date.now() - 3600 * 1000;
      try { const seen = JSON.parse(fs.readFileSync(seenFile(sid), "utf8")); if (seen.hdir === st.hdir && seen.time) since = seen.time - 2000; } catch {}
      if (fs.statSync(shared).mtimeMs < since) fail([`${DRAFT} is older than this /handoff, so it is a leftover of another one. Write your draft to ${own}, then run save.`]);
    }
    if (warnings.length && !opts.confirmed) fail([...warnings, "Ask the user. Once they have confirmed this project folder, run the same command with --confirmed."]);
    if (amend && proj.layout === "none") fail(["There is no saved handoff to add to: run save without --amend."]);

    const startedAs = Number(h.opt1(opts, "handoff")) || 0;
    if (!amend && startedAs && startedAs !== st.session) fail([`This would be handoff ${st.session}, not ${startedAs}: another chat saved in the meantime. Run start again, carry over what it left, and save with the new number.`]);
    // A key with a known form is hidden. Anything that is only likely to be a secret is never changed here: these are the
    // user's own words, so it stops and asks.
    const typed = read(draftFile), masked = h.maskCertain(typed);
    const draft = parseDraft(masked);
    const problems = [], notes = [];
    if (masked !== typed) notes.push("The draft held a password or key in a known form. It was replaced with [REDACTED] in the saved files.");
    if (!opts["not-secret"]) {
      const clean = h.maskGuesses(masked).split("\n");
      const maybe = clean.filter((l, i) => l !== masked.split("\n")[i]);
      if (maybe.length) problems.push(`${maybe.length} line(s) may hold a password, shown here as [REDACTED]: ${maybe.slice(0, 5).map((l) => `"${l.trim().slice(0, 140)}"`).join("; ")}. If it is a real one, write [REDACTED] in the draft yourself. If it is ordinary text, run save again with --not-secret and it is saved word for word. If you are not sure, ask the user.`);
    }
    for (const l of draft.left) problems.push(`A < > hint of the form is still in this line: "${l.slice(0, 160)}". Fill it in. If the user really wrote it, put that text in quotes or \`code\`.`);
    if (draft.swallowed) problems.push(`A code block is never closed, so "${draft.swallowed}" and all after it would become part of it. Close the code block.`);
    if (draft.before.length) problems.push(`There is text before the first @@ part, so it belongs nowhere: "${draft.before[0].slice(0, 80)}".`);
    const known = ["RULES", "ENDED", "HANDOFF", "FILES", "LOG"];
    const odd = Object.keys(draft.parts).filter((k) => !known.includes(k));
    if (odd.length) problems.push(`Unknown part(s): ${odd.map((k) => "@@ " + k).join(", ")}. Use ${known.map((k) => "@@ " + k).join(", ")}.`);

    const session = amend ? st.session - 1 : st.session;
    const now = Date.now(), date = fmt(now).slice(0, 10), since = `S${session}`;
    const name = header ? header.name : path.basename(proj.folder);
    const slug = header ? header.slug : h.suggestSlug(name);
    const old = {}, was0 = {};
    for (const f of FILES) { was0[f] = bytes[f].toString("utf8"); old[f] = was0[f].replace(/\r\n/g, "\n"); }
    const auto = read(path.join(hdir, "auto-log.md")) + "\n" + st.pending.map((p) => read(path.join(p.dir, "auto-log.md"))).join("\n");

    // -- handoff.md sections --
    const dh = (draft.parts.HANDOFF || []).join("\n");
    const mine = parseSections(dh);
    const sec = {};
    for (const n of Object.keys(HEADINGS)) sec[n] = mine[n];
    if (mine.lost) problems.push(`@@ HANDOFF: "${mine.lost.split("\n")[0].slice(0, 80)}" stands before the first section. Put it under a heading such as ## 02 Current State.`);
    const savedBy = (old["handoff.md"].match(/^Transcript:\s*claude --resume (\S+)/m) || [])[1];
    const otherChat = !!(amend && savedBy && shortId(h.opt1(opts, "session")) && shortId(savedBy) !== shortId(h.opt1(opts, "session")));
    if (otherChat && dh.trim()) problems.push(`Handoff ${session} was saved by another chat, so --amend may not change its state. Leave out @@ HANDOFF (rules, files and log can be added), or run start and make a new handoff.`);
    const was = (n) => bodyOf(sectionOf(old["handoff.md"], n));
    if (!amend) {
      if (!sec["01"]) { if (was("01")) sec["01"] = was("01"); else problems.push("@@ HANDOFF: '## 01 The Goal' is missing (this is the first handoff)."); }
      if (!sec["02"]) problems.push("@@ HANDOFF: '## 02 Current State' is missing.");
      if (!sec["06"]) problems.push("@@ HANDOFF: '## 06 Next Step' is missing.");
      if (!draft.text("LOG")) problems.push("@@ LOG is missing: write at least '### Conversation summary'.");
    } else for (const n of Object.keys(HEADINGS)) if (!sec[n]) sec[n] = was(n);
    let open = mine.open;
    if (!open && openItems(old["handoff.md"])) {
      open = openItems(old["handoff.md"]);
      if (!amend && !/###\s*Open Items/i.test(dh)) notes.push("The draft has no Open Items, so the old list was kept.");
      else if (!amend) open = "None";
    }

    // Open items that disappear are either done or forgotten, so they are named and kept in the log.
    const items = (t) => lines(t).filter((l) => /^\s*[-*]\s+(\[[ xX]\]\s*)?\S/.test(l) && !isNone(l)).map((l) => l.replace(/^\s*[-*]\s+(\[[ xX]\]\s*)?/, "").trim());
    const nowOpen = norm(open + "\n" + dh);
    const before = items(openItems(old["handoff.md"])), oldOnes = new Set(before.map(norm));
    // Written a little differently: the same first words in an item that is not itself one of the old ones.
    const fresh = items(open).map(norm).filter((t) => !oldOnes.has(t));
    const dropped = amend && !mine.open ? [] : before.filter((t) => !nowOpen.includes(norm(t)) && !fresh.some((x) => x.includes(norm(t).split(" ").slice(0, 5).join(" "))));

    let untagged = 0;
    const changes = lines(amend && !/^##\s*04/m.test(dh) ? "" : sec["04"]).filter((l) => /^\s*[-*]\s+\S/.test(l) && !isNone(l));
    sec["04"] = lines(sec["04"]).map((l) => {
      if (!/^\s*[-*]\s+\S/.test(l) || isNone(l) || /\[(verified|reported|assumed)\b[^\]]*\]/i.test(l)) return l;
      untagged++; return `${l} [assumed]`;
    }).join("\n");
    if (untagged) notes.push(`${untagged} change(s) had no tag and were marked [assumed].`);

    const failHead = ["Attempt", "Why it failed", "Wrong assumption", "Rule going forward"];
    const failRows = lines(sec["05"]).filter((l) => /\|/.test(l) && !/^\s*\|?\s*:?-{3,}/.test(l) && !isPlaceholder(l) && !isNone(l))
      .map(draftFields).filter((c) => c.length <= 4 || !problems.push(`05 What Failed: too many | in "${c.join(" | ").slice(0, 80)}". Write a | inside a text as \\|.`)).filter((c) => !/^attempt$/i.test(c[0]) && !/^none$/i.test(c[0]) && c[0]);
    // A rule in other words ("Use X instead") is still a rule: the fixed words are put in front, and the report says so.
    // Without all four columns the last one may be the cause, and "Try again when ..." means the opposite: those are asked
    // about, because a wrong ban would stay for good.
    const DOUBT = /\b(?:re-?try|try|again|when|once|until|unless|if|after|before|works?|later|maybe|perhaps|ask|wait|only|except|should)\b/i;
    const completed = [];
    for (const c of failRows) if (c.length === 4 && !/do not retry|retry only if/i.test(c[3]) && !DOUBT.test(c[3]) && (c[3].match(/[\p{L}\d]+/gu) || []).length >= 2 && !/^(?:none|n\/a|not (?:known|sure))\b/i.test(c[3])) { c[3] = `Do not retry. ${c[3]}`; completed.push(c[0].slice(0, 60)); }
    if (completed.length) notes.push(`"Do not retry" was added to ${completed.length} failure(s) whose rule only said what to do instead: ${completed.join("; ")}. If one may be tried again, correct its row in RULES.md to "Retry only if ...".`);
    for (const c of failRows) if (!/do not retry|retry only if/i.test(c[c.length - 1])) problems.push(`05 What Failed: "${c[0].slice(0, 60)}" needs a rule at the end: "Do not retry" or "Retry only if <condition>".`);
    const failText = lines(sec["05"]).filter((l) => l.trim() && !/^\s*\|/.test(l) && !/(?<!\\)\|/.test(l) && !isNone(l)).join("\n");
    sec["05"] = [...table(failHead), ...(failRows.length ? failRows.map((c) => row([c[0], c.length > 2 ? c[1] : "", c.length > 3 ? c[2] : "", c[c.length - 1]].map(cell))) : [row(["None", "", "", ""])]), ...(failText ? [failText] : [])].join("\n");

    // -- rules --
    // "Already there" means the same words in a rule that stays in force: not part of a longer rule, not an ended one.
    const endedIds = draft.rows("ENDED").map((l) => (draftFields(l)[0] || "").replace(/[*_`]/g, "").toUpperCase());
    const inForceCells = lines(old["RULES.md"]).filter((l) => ruleId(l) && !endedIds.includes(ruleId(l))).map((l) => fields(l)[1] || "");
    const quotedPart = (t) => (t.match(/["“«]([\s\S]*)["”»]/) || [, t])[1];
    // A note after the quote doesn't make it another rule; a quote somewhere inside the text doesn't make it the same.
    const core = (t) => (/^\s*["“«]/.test(t) ? norm(quotedPart(t)) : norm(t));
    // The very same words, signs and capitals. "-5" and "5", or "yes, do it" about two different things, are two rules.
    const plain = (t) => t.replace(/[“”«»]/g, '"').replace(/\s+/g, " ").trim();
    const alone = (t) => plain(t).replace(/^"([\s\S]*)"$/, "$1");
    const quote = (t) => { const p = plain(t); return p[0] === '"' && p.lastIndexOf('"') > 0 ? p.slice(1, p.lastIndexOf('"')) : p; };
    const isSame = (x, y) => alone(x) === alone(y) || (quote(x) === quote(y) && (quote(x) === alone(x) || quote(y) === alone(y)));
    // The same attempt, listed again with another full stop or capital, is one failure. The cause stands in ( ) after it.
    const isFailure = (cellText, t) => { const y = norm(t); if (norm(cellText) === y) return true; for (let i = cellText.indexOf(" ("); i >= 0; i = cellText.indexOf(" (", i + 1)) if (norm(cellText.slice(0, i)) === y) return true; return false; };
    const has = (t) => inForceCells.some((x) => isSame(x, t));
    const hasFailure = (t) => inForceCells.some((x) => isFailure(x, t));
    const top = { R: 0, D: 0, F: 0, P: 0 };
    // Without a RULES.md (lost, and the user said to go on) the numbers in the log are still taken.
    if (!old["RULES.md"].trim()) for (const m of old["PROCESS_LOG.md"].matchAll(/^- (?:Added|Ended): (.*)$/gm)) for (const x of m[1].matchAll(/\b([RDFP])(\d+)\b/g)) top[x[1]] = Math.max(top[x[1]], +x[2]);
    for (const m of (old["RULES.md"] + "\n" + old["RULES-history.md"]).matchAll(/^\|\s*[*_`]*([RDFP])(\d+)[*_`]*\s*\|/gm)) top[m[1]] = Math.max(top[m[1]], +m[2]);
    const added = { R: [], D: [], F: [], P: [] }, ids = [], quotes = [];
    const addRule = (type, a, b, s) => {
      if (has(a) || quotes.some((q) => isSame(q, a))) { notes.push(`Already in RULES.md, not added again: ${a.slice(0, 70)}`); return; }
      const id = type + ++top[type];
      const near = lines(old["RULES.md"]).find((l) => ruleId(l) && !endedIds.includes(ruleId(l)) && core(fields(l)[1] || "") === core(a));
      if (near) notes.push(`${id} has nearly the same words as ${ruleId(near)}. Both are kept. If it replaces the old one, end ${ruleId(near)} with --amend.`);
      added[type].push(row([id, cell(a), cell(b), /^S\d+$/.test(s || "") ? s : since]));
      ids.push(id); quotes.push(a);
    };
    const checkWords = [];
    for (const l of draft.rows("RULES")) {
      const c = draftFields(l);
      if (c.length > 4 || (c.length === 4 && c[3] && !/^S\d+$/.test(c[3]))) { problems.push(`@@ RULES: too many | in "${l.slice(0, 90)}". Write a | inside a text as \\|. Form: type | text | who or reason`); continue; }
      const type = (c[0] || "").toUpperCase().replace(/\d+$/, "");
      if (type === "#" || (/^(rule|decision|label)/i.test(c[1] || "") && c[0] === "#")) continue;
      if (!RULE_TABLES[type] || !c[1]) { problems.push(`@@ RULES: cannot read "${l.slice(0, 80)}". Use: R | "exact words" | who, date, where`); continue; }
      if (type === "R" && !/["“«]/.test(c[1])) { problems.push(`@@ RULES: quote the exact words: ${c[1].slice(0, 80)}`); continue; }
      if (type === "F" && !/do not retry|retry only if/i.test(c[2] || "")) { problems.push(`@@ RULES: "${c[1].slice(0, 60)}" needs "Do not retry" or "Retry only if <condition>".`); continue; }
      if (type === "R") checkWords.push(c[1]);
      addRule(type, c[1], c[2] || "", c[3]);
    }
    // A failure in this handoff is a rule for every later one, so it goes to RULES.md by itself.
    for (const c of amend && !/^##\s*05/m.test(dh) ? [] : failRows) {
      const k = norm(c[0]);
      if (hasFailure(c[0])) notes.push(`Already in RULES.md, not added again: ${c[0].slice(0, 70)}`);
      else if (!added.F.some((r) => { const n = norm(fields(r)[1]); return n === k || (k.split(" ").length > 3 && n.startsWith(k)) || (n.split(" ").length > 3 && k.startsWith(n)); })) addRule("F", c[0] + (c.length > 2 && c[1] ? ` (${c[1]})` : ""), c[c.length - 1]);
    }
    const ended = [], endedRows = [], endedText = [];
    let rules = lines(old["RULES.md"]);
    for (const l of draft.rows("ENDED")) {
      const c = draftFields(l), id = (c[0] || "").replace(/[*_`]/g, "").toUpperCase();
      const i = rules.findIndex((r) => id && ruleId(r) === id);
      if (!/^[RDFP]\d+$/.test(id) || i < 0) { problems.push(`@@ ENDED: there is no rule ${c[0]} in RULES.md.`); continue; }
      if (!c[1]) { problems.push(`@@ ENDED: say why ${id} ended.`); continue; }
      let r = fields(rules[i]);
      if (r.length > 4) r = [r[0], r.slice(1, -2).join(" | "), r[r.length - 2], r[r.length - 1]]; // an old row with a bare | in it
      endedRows.push(row([id, cell(r[1]), cell(r[2]), cell(r[r.length - 1]), `${since}, ${date}`, cell(c[1])]));
      ended.push(id); endedText.push(`Ended ${id}: ${r[1].slice(0, 160)}`);
      rules.splice(i, 1);
    }
    if (!old["RULES.md"].trim()) {
      rules = ["# RULES.md", `Project: ${name}   |   Last updated: Session ${session}, ${date}`,
        "Everything here is in force: follow it, and check new requests against it before acting. Rules that no longer apply are in RULES-history.md.", ""];
      for (const t of Object.values(RULE_TABLES)) rules.push(`## ${t.title}`, ...table(t.head), "");
    }
    // A carried-over line that is now a numbered rule has done its job.
    // Only when it is the same rule: "No emojis" is more than "no emojis in slide titles".
    const nowSaved = new Set(Object.values(added).flat().flatMap((r) => { const c = fields(r); return [norm(c[1]), core(c[1]), norm(`${c[1]} ${c[2]}`), norm(c[1].replace(/ \([^()]*\)$/, ""))]; }));
    const sorted = [];
    if (ids.length) rules = rules.filter((l) => {
      const m = l.match(/^- ([\s\S]*?) {3}\((?:handoff\.md|PROCESS_LOG\.md)[^()]*(?:\([^()]*\)[^()]*)?\)$/);
      if (!m || !core(m[1]) || !(nowSaved.has(core(m[1])) || nowSaved.has(norm(m[1])))) return true;
      sorted.push(m[1]); return false;
    });
    // A project from before RULES.md: whatever its old rule sections held and the draft left out is kept word for word.
    const carried = [];
    if (!old["RULES.md"].trim() && old["handoff.md"]) {
      const items2 = ["Working Conventions", "Key Decisions", "Key Prompts"].flatMap((s) => (sectionLines(old["handoff.md"], s) || []).filter((l) => l.trim() && !/^\s*\|?\s*:?-{3,}/.test(l) && !isNone(l)).map((l) => `${l.replace(/^\s*[-*]\s+/, "").trim()}   (handoff.md, ${s})`));
      const fromLog = h.ruleCandidates("", old["PROCESS_LOG.md"]).map((x) => `"${x.text}"   (${x.where})`);
      for (const t of [...items2, ...fromLog]) { const c = core(t.replace(/ {3}\([^()]*\)$/, "")); if (c && !nowSaved.has(c)) carried.push(t); }
      if (carried.length) rules.push("## Carried over from before RULES.md, not sorted yet", "These were rules, decisions or conventions in the old files. They are in force. To sort one, save it as a rule: its line here then goes away.", ...carried.map((t) => `- ${t}`), "");
    }
    for (const [type, t] of Object.entries(RULE_TABLES)) rules = addRows(rules, t.title, t.head, added[type]);
    if (ids.length || ended.length) rules = rules.map((l) => l.replace(/(Last updated:\s*)Session \d+,?\s*[\d/]*/, `$1Session ${session}, ${date}`));
    let history = old["RULES-history.md"];
    if (endedRows.length) {
      history = history.trim() ? trimEnd(lines(history)).join("\n") + "\n" : ["# RULES-history.md", ...table(["#", "Rule or decision (word for word)", "Who, when, where", "Since", "Ended", "Why / replaced by"])].join("\n") + "\n";
      history += endedRows.join("\n") + "\n";
    }

    // Are the quotes really the user's words? Compared with everything captured so far.
    const said = norm(auto + "\n" + old["PROCESS_LOG.md"]);
    const exact = (q) => {
      const ws = norm(q).split(" ").filter(Boolean);
      if (ws.length <= 5) return said.includes(ws.join(" "));
      let hit = 0, n = 0;
      for (let i = 0; i + 5 <= ws.length; i++) { n++; if (said.includes(ws.slice(i, i + 5).join(" "))) hit++; }
      // Numbers and "not" change a rule most, so each has to stand next to the same words.
      const key = ws.every((x, i) => !/\d|^(not|never|no|dont|without|لا)$/.test(x) || said.includes(ws.slice(Math.max(0, i - 2), i + 2).join(" ")) || said.includes(ws.slice(Math.max(0, i - 1), i + 3).join(" ")));
      return key && hit / n >= 0.85;
    };
    const reworded = said.length > 200 ? checkWords.filter((q) => !quotedPart(q).split(/\s*(?:\.{3}|…)\s*/).filter(Boolean).every(exact)) : [];

    // -- FILES.md --
    const FILE_HEAD = ["File", "Path (relative to project folder)", "Type", "What it is / what it contains", "Edit with", "Made or changed by", "First session", "Last changed (session, date)", "Status"];
    let files = old["FILES.md"].trim() ? lines(old["FILES.md"]) : ["# FILES.md", `Project: ${name}   |   Last updated: Session ${session}, ${date}`, "", ...table(FILE_HEAD)];
    const pathKey = (p) => p.replace(/\\/g, "/").replace(/^`|`$/g, "").replace(/^\.\//, "").toLowerCase();
    const rowsBefore = h.countFileRows(old["FILES.md"].replace(/\r/g, ""));
    let fAdded = 0, fUpdated = 0;
    const touched = new Map();
    const newRows = [];
    const findRow = (p) => files.findIndex((l) => /^\|/.test(l) && pathKey(fields(l)[1] || "") === pathKey(p));
    const standard = (i) => fields(files[i]).length === FILE_HEAD.length;
    for (const l of draft.rows("FILES")) {
      const c = draftFields(l);
      if (c.length > 6) { problems.push(`@@ FILES: too many | in "${l.slice(0, 80)}". Write a | inside a text as \\|.`); continue; }
      if (/^(file|path)\b/i.test(c[0]) && /type/i.test(c[1] || "")) continue;
      if (c.length < 3) { problems.push(`@@ FILES: cannot read "${l.slice(0, 80)}". Use: path | type | what it holds | edit with | made by | status`); continue; }
      const p = c[0].replace(/^`|`$/g, "");
      const i = findRow(p);
      if (i >= 0 && standard(i)) {
        const r = fields(files[i]);
        [2, 3, 4, 5].forEach((k, j) => { if (c[j + 1] && c[j + 1] !== "=") r[k] = c[j + 1]; });
        if (c[5] && c[5] !== "=") r[8] = c[5];
        // A change of status only (superseded, deleted) keeps the date the file itself last changed.
        const disk = listed.find((f) => pathKey(f.rel) === pathKey(p));
        if (disk && (!lastSaved || disk.mtime > lastSaved)) r[7] = `${session}, ${date}`;
        files[i] = row(r.map(cell)); fUpdated++;
        touched.set(pathKey(p), r);
      } else if (i >= 0) notes.push(`FILES.md has its own column layout for ${p}: edit that row by hand if needed.`);
      else {
        const r = [p.endsWith("/") ? p : path.posix.basename(p.replace(/\\/g, "/")), p, c[1], c[2], c[3] || "Claude", c[4] || "Claude", String(session), `${session}, ${date}`, c[5] || "Active"];
        newRows.push(row(r.map(cell))); fAdded++;
        touched.set(pathKey(p), r);
      }
    }
    // Files that changed on disk and already have a row: only their date needs updating.
    for (const f of listed) {
      if (!lastSaved || f.mtime <= lastSaved || touched.has(pathKey(f.rel))) continue;
      const i = findRow(f.rel);
      if (i < 0 || !standard(i)) continue;
      const r = fields(files[i]);
      if (!/active/i.test(r[8]) && r[8]) continue;
      r[7] = `${session}, ${date}`; files[i] = row(r.map(cell)); fUpdated++;
      touched.set(pathKey(f.rel), r);
    }
    if (newRows.length) {
      let last = -1;
      files.forEach((l, i) => { if (/^\|/.test(l)) last = i; });
      files.splice(last < 0 ? files.length : last + 1, 0, ...(last < 0 ? table(FILE_HEAD) : []), ...newRows);
    }
    if (fAdded || fUpdated) files = files.map((l) => l.replace(/(Last updated:\s*)Session \d+,?\s*[\d/]*/, `$1Session ${session}, ${date}`));
    const filesText = trimEnd(files).join("\n") + "\n";
    const nowKnown = h.knownIn(filesText, listed);
    const noRow = listed.filter((f) => !nowKnown(f) && f.rel !== "CLAUDE.md");
    if (noRow.length) notes.push(`${noRow.length} project file(s) still have no row in FILES.md: ${noRow.slice(0, 8).map((f) => f.rel).join(", ")}${noRow.length > 8 ? ", ..." : ""}`);

    // -- handoff.md --
    if (!sec["03"] && !amend) {
      const act = [...touched.values()].slice(0, 25).map((r) => row([r[0], r[1], r[7], r[2]].map(cell)));
      sec["03"] = [...table(["File", "Path", "Version / last change", "Role"]), ...(act.length ? act : [row(["None", "", "", ""])])].join("\n");
    }
    const given = shortId(h.opt1(opts, "session")) ? h.opt1(opts, "session") : "";
    const transcript = given && !otherChat ? `claude --resume ${given}` : (old["handoff.md"].match(/^Transcript:\s*(claude --resume \S+)/m) || [])[1] && amend ? old["handoff.md"].match(/^Transcript:\s*(claude --resume \S+)/m)[1] : "session ID not known";
    const inForce = mine.force || (amend ? under(old["handoff.md"], "Rules in force") : "");
    const relevant = lines(inForce).filter((l) => l.trim() && !/All of them, word for word/i.test(l)).join("\n");
    // Adding to a handoff changes only the parts the draft holds. The user may have added notes of their own.
    const patched = () => {
      let t = old["handoff.md"];
      for (const n of Object.keys(HEADINGS)) if (mine[n]) t = replaceSection(t, n, sec[n]);
      if (mine.open) t = replaceUnder(t, "### Open Items", (l) => /^###\s*Open Items/i.test(l), mine.open);
      if (mine.force) t = replaceUnder(t, "### Rules in force", (l) => /^###\s*Rules in force/i.test(l), ["All of them, word for word, are in _handoff/RULES.md: read it in full before any work.", relevant].join("\n"));
      return t;
    };
    const ownParts = amend ? [] : lines(old["handoff.md"]).filter((l, i, all) => /^##\s/.test(l) && !Object.keys(HEADINGS).some((n) => headingIndex(all, n) === i)).map((l) => l.replace(/^##\s*/, "").trim());
    if (ownParts.length) notes.push(`handoff.md had part(s) of the user's own: ${ownParts.join(", ")}. They are word for word in _handoff/history/, not in the new handoff.md. If they still matter, add them to a section with --amend.`);
    const handoffText = amend ? patched() : [
      "# handoff.md",
      `Project: ${name}   |   Slug: ${slug}   |   Folder: ${proj.folder}`,
      `Session: ${session}   |   Date: ${fmt(now)}`,
      `Transcript: ${transcript}   (Claude Code keeps it about 30 days)`,
      "Read this file first. Use _handoff/FILES.md to find any older file. Open _handoff/PROCESS_LOG.md only if more history is needed.", "",
      ...Object.keys(HEADINGS).flatMap((n) => [HEADINGS[n], sec[n] || "None", ""]),
      "---", "### Open Items", open || "None", "",
      "### Rules in force", "All of them, word for word, are in _handoff/RULES.md: read it in full before any work.", ...(relevant ? [relevant] : []), "",
    ].join("\n");
    const long = tooLong(handoffText);
    if (long) notes.push(`${long} Nothing to fix now: the next /handoff is told to write it shorter.`);

    // -- PROCESS_LOG.md --
    const logDraft = draft.text("LOG");
    const fb = (sectionLines(logDraft, "Feedback received") || []).filter((l) => /^\|/.test(l) && !/^\|\s*:?-/.test(l) && !isPlaceholder(l)).map(fields).filter((c) => !/^from$/i.test(c[0]) && !/^none\b/i.test(c[0]) && c[0]);
    for (const c of fb) if (c[3] && !/["“”'‘’«»]/.test(c[3]) && !/^none$/i.test(c[3])) problems.push(`Feedback received: quote the exact words: ${c[3].slice(0, 80)}`);
    if (/^##\s*Session\s+\d+/m.test(logDraft)) problems.push("@@ LOG: leave out the '## Session' line; it is added for you.");
    // Hints left in, and headings with nothing under them, are dropped.
    let inCode = false;
    const cleanLog = dropEmpty(lines(logDraft).filter((l) => { if (/^\s*(```|~~~)/.test(l)) inCode = !inCode; return inCode || !isPlaceholder(l); }));
    const rulesNow = [...added.R, ...added.D, ...added.F, ...added.P].map(fields);
    const auto1 = [];
    if (changes.length) auto1.push("### Edits log", ...changes.map((l) => l.trim()), "");
    const dec = rulesNow.filter((c) => c[0][0] === "D");
    if (dec.length) auto1.push("### Decisions", ...dec.map((c) => `- ${c[1]} | ${c[2]} (${c[0]})`), "");
    const fails = amend && !/^##\s*05/m.test(dh) ? [] : failRows;
    if (fails.length) auto1.push("### Failed attempts", ...fails.map((c) => `- ${c[0]} | ${c.length > 2 ? c[1] : ""} | ${c[c.length - 1]}`), "");
    if (dropped.length) auto1.push("### Open items no longer listed", ...dropped.map((t) => `- ${t}`), "");
    if (ids.length || ended.length) auto1.push("### Rules changed", ...(ids.length ? [`- Added: ${ids.join(", ")}`] : []), ...(ended.length ? [`- Ended: ${ended.join(", ")}`] : []), "");
    const oldLog = was0["PROCESS_LOG.md"];
    const eol = /\r\n/.test(oldLog) ? "\r\n" : "\n";
    const glue = oldLog ? (oldLog.endsWith("\n") ? "" : eol) + eol : "";
    const unread = (h.afterMark(auto.replace(/\r/g, "")).match(/^### /gm) || []).length;
    const sums = h.compactsSince(hdir, lastSaved);
    const entry = amend
      ? [`### Added after saving, ${fmt(now)}`, cleanLog, "", ...auto1.map((l) => l.replace(/^### /, "#### "))]
      : ["---", `## Session ${session} | ${fmt(now)}`, `Claude session: ${given || "not known"}`,
        `Captured automatically since the last handoff: ${unread || sums.length ? `${unread} turn(s) in auto-log.md${sums.length ? `; compaction summaries: ${sums.join(", ")}` : ""}` : "None"}`, "", cleanLog, "", ...auto1];
    const logText = oldLog + glue + entry.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd().replace(/\n/g, eol) + eol;

    // -- safety: nothing may get lost --
    const rulesText = trimEnd(rules).join("\n") + "\n";
    for (const m of old["RULES.md"].replace(/\r/g, "").matchAll(/^\|\s*[*_`]*([RDFP]\d+)[*_`]*\s*\|.*$/gm)) {
      if (!ended.includes(m[1]) && !rulesText.includes(m[0].trimEnd())) problems.push(`Internal check: ${m[1]} would be lost. Nothing was written; tell the user.`);
    }
    if (h.countFileRows(filesText) < rowsBefore) problems.push("Internal check: FILES.md would lose rows. Nothing was written; tell the user.");
    if (!logText.startsWith(oldLog)) problems.push("Internal check: PROCESS_LOG.md would change older sessions. Nothing was written; tell the user.");
    if (problems.length) fail(problems);

    // -- write --
    const out = {};
    if (endedRows.length) out["RULES-history.md"] = history; // first, so an ended rule is never in neither file
    Object.assign(out, { "RULES.md": rulesText, "FILES.md": filesText, ...(amend && !dh.trim() ? {} : { "handoff.md": handoffText }), "PROCESS_LOG.md": logText });
    if (old["handoff.md"] && out["handoff.md"]) { try { h.quiet(() => h.archive(proj.folder)); } catch (e) { busy(`The old handoff.md could not be copied to _handoff/history/ (${e.message}). Try again in a moment.`); } }
    fs.mkdirSync(hdir, { recursive: true });
    const made = [], swapped = [];
    // Always a new file: something left at that name, also a link, is removed first and never written through.
    const writeNew = (file, data) => { try { fs.unlinkSync(file); } catch (e) { if (e.code !== "ENOENT") throw e; } fs.writeFileSync(file, data, { flag: "wx" }); };
    try {
      // Every new file is written next to the old one first; the journal lets the next command finish a save that
      // was cut off while the files were being swapped.
      for (const [f, text] of Object.entries(out)) {
        const p = path.join(hdir, f);
        // Keep Windows line endings where the file had them; the log is only ever added to.
        const crlf = f !== "PROCESS_LOG.md" && /\r\n/.test(was0[f]);
        made.push(f);
        writeNew(p + ".tmp", crlf ? text.replace(/\r?\n/g, "\r\n") : text);
      }
      writeNew(path.join(hdir, JOURNAL), JSON.stringify(Object.keys(out)));
      for (const f of made) { fs.renameSync(path.join(hdir, f + ".tmp"), path.join(hdir, f)); swapped.push(f); }
    } catch (e) {
      try { fs.unlinkSync(path.join(hdir, JOURNAL)); } catch {}
      for (const f of made) try { fs.unlinkSync(path.join(hdir, f + ".tmp")); } catch {}
      // Only files that were already swapped need their old text back. One that existed is never deleted.
      const stuck = [];
      for (const f of swapped) {
        const p = path.join(hdir, f);
        try { if (bytes[f].length) fs.writeFileSync(p, bytes[f]); else fs.unlinkSync(p); } catch {
          let kept = "";
          try { writeNew(p + ".before", bytes[f]); kept = ` (its old text is in ${f}.before)`; } catch {}
          stuck.push(f + kept);
        }
      }
      console.log(`NOT SAVED: a file could not be written (${e.message}). ` + (stuck.length
        ? `These could NOT be put back and now hold the new text: ${stuck.join(", ")}. Tell the user. Close the files if another program has them open, then run save again.`
        : "The old files were put back. Close the file if another program has it open, then run save again."));
      process.exit(1);
    }
    // From here on the handoff is saved. Whatever fails now is reported, and must not look like a failed save.
    const after = [];
    const attempt = (what, fn) => { try { return fn(); } catch (e) { after.push(`${what} (${e.message})`); } };
    attempt("the marker of a finished save could not be removed", () => fs.unlinkSync(path.join(hdir, JOURNAL)));
    const arrived = attempt("new messages could not be checked", () => arrivedSince(hdir, sid)) || [];
    if (st.pending.length) after.push(...(attempt("the waiting messages could not be moved in", () => h.quiet(() => h.claim(proj.folder, opts))) || []));
    const left = attempt("the search for unsaved rules failed", () => h.unsavedRules(hdir, "")) || [];
    attempt("auto-log.md could not be marked as read, so the next handoff shows the same messages again", () => h.quiet(() => h.markConsumed(proj.folder, session)));
    attempt("the draft could not be removed", () => fs.unlinkSync(draftFile));
    if (shortId(sid)) { try { fs.unlinkSync(seenFile(sid)); } catch {} }
    h.register(proj.folder);
    const git = attempt("the git check failed", () => h.gitNote(proj.folder));

    // -- report --
    const say = [`${amend ? "ADDED to" : "SAVED"} handoff ${session} for ${name}, in ${hdir}`,
      `Rules added: ${ids.length ? `${ids.length} (${ids.join(", ")})` : "0"}; moved to RULES-history.md: ${ended.length ? ended.join(", ") : "0"}. FILES.md: ${fAdded} added, ${fUpdated} updated.`,
      `Next step: ${lines(sec["06"]).find((l) => l.trim()) || ""}`];
    if (after.length) say.push("The handoff is saved, but:", ...after.map((x) => `- ${x}`));
    say.push(...endedText);
    if (sorted.length) say.push(`Carried-over line(s) that are now numbered rules: ${sorted.map((x) => x.slice(0, 120)).join("; ")}`);
    if (arrived.length) say.push(cutList(`Written in another chat while you were saving (${arrived.length} turn(s)), so not in this handoff. If something in them matters, add it with --amend:`, arrived.map((x) => shortActions(x))));
    if (carried.length) say.push(`${carried.length} old rule-like line(s) were not in the draft. They are kept in RULES.md under "Carried over ... not sorted yet", so nothing is lost.`);
    for (const n of notes) say.push(`Note: ${n}`);
    if (dropped.length) say.push(`Open items no longer listed (${dropped.length}; also kept in the log). If one is not done, put it back with --amend:`, ...dropped.slice(0, 15).map((t) => `- ${t.slice(0, 160)}`));
    if (reworded.length) say.push(`Check the wording: ${reworded.length} rule(s) do not match any captured message word for word. If you reworded them, correct the row in RULES.md. If they are exact but come from the user's latest message, a file or an email, leave them:`, ...reworded.map((q) => `- ${q.slice(0, 160)}`));
    if (left.length) say.push(`Not saved, but sounds like a rule (${left.length}). If one still applies, add it with a small draft and save --amend; leave one-off requests alone:`, ...left.slice(0, 12).map((u) => `- ${u.when}: "${u.text.slice(0, 200)}"`), ...(left.length > 12 ? [`... and ${left.length - 12} more in auto-log.md`] : []));
    if (!h.claudeMdImportsRules(proj.folder)) say.push(`CLAUDE.md does not load RULES.md. Ask the user once; only on a yes, ${h.runFor("load-rules", proj.folder)}`);
    if (git) say.push(git);
    const grown = amend ? "" : attempt("the length of RULES.md could not be checked", () => h.rulesNote(proj.folder, session, rulesText));
    if (grown) say.push(grown);
    console.log(say.join("\n"));
  }
  const cutList = (title, list) => title + "\n" + cut(list.join("\n\n"), 4000, "_handoff/auto-log.md, above the last marker line");

  // Finishes a save that was cut off between two files (crash, power cut).
  function recover(hdir) {
    const j = path.join(hdir, JOURNAL);
    if (!exists(j)) return "";
    let list = null;
    try { list = JSON.parse(read(j)); } catch {}
    if (!Array.isArray(list)) list = [];
    let n = 0;
    // Only the files that save itself writes, and only real ones: a link put in place here would get past every check.
    const real = (p) => { try { return fs.lstatSync(p).isFile(); } catch { return false; } };
    for (const f of ["RULES-history.md", "RULES.md", "FILES.md", "handoff.md", "PROCESS_LOG.md"]) {
      const p = path.join(hdir, f);
      if (list.includes(f) && real(p + ".tmp")) { fs.renameSync(p + ".tmp", p); n++; }
    }
    fs.unlinkSync(j);
    return `Note: the last save was cut off half-way; it is finished now (${n} file(s)).`;
  }

  // Removes ### headings (and empty table heads) that have nothing under them.
  function dropEmpty(all) {
    const blocks = [];
    let fenced = false;
    for (const l of all) {
      if (/^\s*(```|~~~)/.test(l)) fenced = !fenced;
      if (!fenced && /^###\s/.test(l)) blocks.push([l]); else (blocks.length ? blocks[blocks.length - 1] : (blocks.push([]), blocks[0])).push(l);
    }
    return blocks.filter((b) => {
      const body = b.slice(/^###\s/.test(b[0] || "") ? 1 : 0).filter((l) => l.trim());
      if (body.length && body.every((l) => /^\|/.test(l))) return body.filter((l) => !/^\|\s*:?-/.test(l)).length > 1;
      return body.length > 0;
    }).map((b) => b.join("\n").trim()).join("\n\n");
  }

  // Adds the one line that makes Claude Code load the rules in every chat.
  function loadRules(projectFolder) {
    const folder = path.resolve(projectFolder);
    if (h.claudeMdImportsRules(folder)) { console.log("CLAUDE.md already loads RULES.md."); return; }
    if (!exists(path.join(folder, "_handoff", "RULES.md"))) { console.log("There is no _handoff/RULES.md here."); process.exit(1); }
    const f = path.join(folder, "CLAUDE.md");
    const t = read(f);
    fs.appendFileSync(f, `${t && !t.endsWith("\n") ? "\n" : ""}${t.trim() ? "\n" : ""}@_handoff/RULES.md\n`);
    console.log(`Added the line @_handoff/RULES.md to ${f}`);
  }

  return { brief, save, loadRules };
};
