#!/usr/bin/env node
// Tests for what the first run on Linux and Mac showed (1.0.4), on temporary folders only. Run by test-hooks.js, or on
// its own:  node test-fixes-9.js
const crypto = require("crypto");
const { fs, path, tmp, DATA, check, w, rd, allText, hook, project, hd, rule, full, save, user, chat, shimFile, finish } = require("./test-lib.js");
const { looksTemporary } = require("./handoff-hooks.js");

console.log("Fixes from the first run on Linux and Mac\n");

// ---- 1. a Mac's temporary folder is a temporary folder -------------------------------------------------------------------
const temp = typeof looksTemporary === "function" ? looksTemporary : () => undefined;
for (const f of ["/var/folders/td/609dj45d/T/x/Harbor Deck", "/private/var/folders/td/609dj45d/T/x", "/tmp/x", "C:\\Users\\a\\AppData\\Local\\Temp\\x"])
  check(`1  ${f} is taken as temporary`, temp(f) === true, temp(f));
for (const f of ["/Users/a/Projects/templates", "/home/a/var/folders-of-mine", "C:\\Users\\a\\Desktop\\Temperature report"])
  check(`1  ${f} is not`, temp(f) === false, temp(f));

// ---- 2. checking for private text does little work ------------------------------------------------------------------------
const count = path.join(tmp, "hashes.txt");
const shim = shimFile("count", `const c=require("crypto"),h=c.createHash;let n=0;c.createHash=(...a)=>{n++;return h(...a)};process.on("exit",()=>require("fs").writeFileSync(${JSON.stringify(count)},String(n)));`);
const counted = { NODE_OPTIONS: `--require ${JSON.stringify(shim.replace(/\\/g, "/"))}` };
const p = project("Full memory"); save(p, 1, full(rule("x")));
const varied = Array.from({ length: 200 }, (_, i) => "v" + i + "-" + "k".repeat(6 + (i % 54)));
chat(p, "cnt-1", [user(varied.map((v) => `<private>${v}</private>`).join(" "))]);
hook({ hook_event_name: "PostCompact", session_id: "cnt-1", cwd: p, trigger: "auto", compact_summary: "word ".repeat(6000) + varied[199] + " and " + varied[0] + " end" }, [], counted);
const hashes = Number(rd(count));
const summary = allText(hd(p, "compacts"));
check("2  the private values are still hidden in the summary", !summary.includes(varied[199]) && !summary.includes(varied[0]) && /\[private\] and \[private\] end/.test(summary), summary.slice(-300));
check("2  ... with under 20,000 hashes for 30,000 characters", hashes > 0 && hashes < 20000, hashes);

// a chat that began on an older version has fingerprints without the quick check
const salt = "0123456789abcdef01234567", old = "old-secret-value";
w(path.join(DATA, "capture", "old-1.json"), JSON.stringify({ private: { salt, list: [{ n: old.length, h: crypto.createHash("sha256").update(salt).update(old).digest("base64").slice(0, 24) }] } }));
const q = project("Old memory"); save(q, 1, full(rule("x")));
hook({ hook_event_name: "PostCompact", session_id: "old-1", cwd: q, trigger: "auto", compact_summary: `The value is ${old} here.` });
check("2  fingerprints saved by an older version still hide", /\[private\] here/.test(allText(hd(q, "compacts"))) && !allText(hd(q)).includes(old), allText(hd(q, "compacts")));

finish("Fixes from the run on Linux and Mac");
