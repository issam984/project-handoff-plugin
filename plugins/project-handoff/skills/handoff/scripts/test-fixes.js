#!/usr/bin/env node
// Tests for the problems found in the full review , on temporary folders only.
// Each name starts with the number of the point in that review. Run by test-hooks.js, or on its own:  node test-fixes.js
const { fs, os, path, spawn, tmp, DATA, HOME, env, check, w, rd, allText, toolWith, tool, hook, project, hd, SID, SID2, rule, full, draftPath, save, ts, user, uses, errorResult, chat, logOf, shimFile, finish } = require("./test-lib.js");

console.log("Fixes from the first full review\n");
let p, r, t;

// ---- 1. a file that can't be read is not an empty file -------------------------------------------
const cantRead = (f) => shimFile("cantread-" + f, `const fs=require("fs"),o=fs.readFileSync;fs.readFileSync=function(p,...a){if(String(p).endsWith(${JSON.stringify(f)})&&String(p).includes("_handoff")){const e=new Error("EBUSY: resource busy, read");e.code="EBUSY";throw e}return o.call(this,p,...a)};`);
for (const f of ["RULES.md", "PROCESS_LOG.md"]) {
  p = project("Locked");
  save(p, 1, full(rule("never delete the masters"), { log: "FIRSTLOG" }));
  const before = rd(hd(p, f));
  r = save(p, 2, full(rule("use navy")), { shim: cantRead(f) });
  check(`1  ${f} can't be read: nothing is saved and it stays as it was`, r.code === 1 && /NOT SAVED/.test(r.out) && r.out.includes(f) && rd(hd(p, f)) === before && before.length > 50, r.out);
}
p = project("Rename fails");
save(p, 1, full(rule("never delete the masters")));
t = rd(hd(p, "RULES.md"));
r = save(p, 2, full(rule("use navy")), { shim: shimFile("norename", `const fs=require("fs"),o=fs.renameSync;fs.renameSync=function(a,b){if(String(b).endsWith("handoff.md")){const e=new Error("EPERM: rename");e.code="EPERM";throw e}return o.apply(this,arguments)};`) });
check("1  a file can't be replaced: every old file is back", r.code === 1 && /old files were put back/.test(r.out) && rd(hd(p, "RULES.md")) === t, r.out);
r = save(p, 2, full(rule("use navy")), { shim: shimFile("norestore", `const fs=require("fs"),o=fs.renameSync,w=fs.writeFileSync;let bad=false;fs.renameSync=function(a,b){if(String(b).endsWith("handoff.md")){bad=true;const e=new Error("EPERM: rename");e.code="EPERM";throw e}return o.apply(this,arguments)};fs.writeFileSync=function(f){if(bad&&/RULES\\.md/.test(String(f))){const e=new Error("EPERM: write");e.code="EPERM";throw e}return w.apply(this,arguments)};`) });
check("22 putting a file back failed: it says which one, and never \"put back\"", r.code === 1 && !/The old files were put back/.test(r.out) && /RULES\.md/.test(r.out), r.out);
p = project("Rules gone");
save(p, 1, full(rule("never delete the masters")));
fs.unlinkSync(hd(p, "RULES.md"));
w(draftPath(p, SID), full(rule("use navy")));
r = tool("save", p, "--session", SID, "--handoff", "2");
check("1  RULES.md is gone although earlier handoffs had one: it stops and says so", r.code === 1 && /RULES\.md is missing/.test(r.out), r.out);

// ---- 2. form hints --------------------------------------------------------------------------------
p = project("Hints");
r = save(p, 1, full(rule("dates are always written <DD/MM/YYYY>") + '\nD | "commits end with <reason>" | Lina'));
t = rd(hd(p, "RULES.md"));
check("2  a rule that quotes one of the form's hints is kept word for word", r.code === 0 && t.includes("dates are always written <DD/MM/YYYY>") && t.includes("commits end with <reason>"), r.out);
r = save(p, 2, full('R | "never delete the backups" | Lina, <DD/MM/YYYY>, chat'));
check("2  a hint left in a rule line: refused, and the line is named", r.code === 1 && /never delete the backups/.test(r.out), r.out);
r = save(p, 2, full('R | "<exact words the user or client wrote>" | <who>, <DD/MM/YYYY>, <chat / email / call>\n' + rule("use navy")));
check("2  an untouched line of the form is still left out", r.code === 0 && !/exact words the user/.test(rd(hd(p, "RULES.md"))) && /use navy/.test(rd(hd(p, "RULES.md"))), r.out);
r = save(p, 3, full(rule("use teal"), { log: "ok\n### Key prompts (verbatim)\nDates\n```\nWrite dates as <DD/MM/YYYY> only\n```" }));
check("2  a prompt in a code block keeps such a line", r.code === 0 && rd(hd(p, "PROCESS_LOG.md")).includes("Write dates as <DD/MM/YYYY> only"), r.out);

// ---- 3. two chats at once ---------------------------------------------------------------------------
p = project("Two chats");
save(p, 1, full(rule("first")));
const dA = draftPath(p, SID), dB = draftPath(p, SID2);
check("3  every chat gets its own draft file", dA !== dB, dA);
w(dA, full(rule("RULE-FROM-A"))); w(dB, full(rule("RULE-FROM-B")));
r = tool("save", p, "--session", SID, "--handoff", "2", "--confirmed");
t = tool("save", p, "--session", SID2, "--handoff", "2", "--confirmed");
check("3  chat A saves its own rule; chat B is told to start again", r.code === 0 && /RULE-FROM-A/.test(rd(hd(p, "RULES.md"))) && t.code === 1 && /another chat saved/.test(t.out), r.out + t.out);
check("3  chat B's draft is still there", rd(dB).includes("RULE-FROM-B"), "");
w(hd(p, ".handoff-save.lock"), JSON.stringify({ pid: process.pid, host: os.hostname() }));
r = save(p, 3, full(rule("RULE-FROM-C")));
check("3  while another chat is saving: nothing is written, and it says to try again", r.code === 1 && /saving/i.test(r.out) && !/RULE-FROM-C/.test(rd(hd(p, "RULES.md"))), r.out);
w(hd(p, ".handoff-save.lock"), JSON.stringify({ pid: 99999999, host: os.hostname() }));
r = save(p, 3, full(rule("RULE-FROM-C")));
check("3  a lock left by a crash doesn't block the next save, and is removed", r.code === 0 && !fs.existsSync(hd(p, ".handoff-save.lock")), r.out);

// ---- 4. rules carried over from older versions ----------------------------------------------------------
const oldHandoff = "# handoff.md\nProject: Old   |   Slug: old\nSession: 1   |   Date: 01/12/2026\n\n## 01 The Goal\nx\n\n## 06 Next Step\nx\n\n---\n### Working Conventions\n- No emojis\n- Send invoices on Friday\n";
p = project("Old");
w(hd(p, "handoff.md"), oldHandoff); w(hd(p, "PROCESS_LOG.md"), "# PROCESS_LOG.md\n\n---\n## Session 1 | 01/12/2026\nx\n");
tool("trust", p); // written by hand here, so it needs the yes
r = save(p, 2, full(rule("no emojis in slide titles")));
check("4  upgrading: a general rule stays when a narrower one is added", /- No emojis/.test(rd(hd(p, "RULES.md"))), r.out);
r = save(p, 3, full(rule("send invoices on Friday only to Harbor")));
check("4  later: a carried-over rule stays when a new rule only contains its words", /- Send invoices on Friday/.test(rd(hd(p, "RULES.md"))), r.out);
r = save(p, 4, full(rule("Send invoices on Friday")));
check("4  the same rule saved with a number: the old line goes, and the report names it", !/- Send invoices on Friday/.test(rd(hd(p, "RULES.md"))) && /Send invoices on Friday/.test(r.out), r.out);

// ---- 5. adding to a handoff leaves your own notes alone ------------------------------------------------------
p = project("Notes");
save(p, 1, full(rule("first")));
fs.appendFileSync(hd(p, "handoff.md"), "\n## 07 My notes\nMYNOTE call Lina\n");
t = rd(hd(p, "handoff.md"));
r = save(p, 1, "@@ RULES\n" + rule("late rule") + "\n", { amend: true });
check("5  --amend with only a rule doesn't touch handoff.md", r.code === 0 && rd(hd(p, "handoff.md")) === t && /late rule/.test(rd(hd(p, "RULES.md"))), r.out);
r = save(p, 1, "@@ HANDOFF\n## 02 Current State\nNEWSTATE [verified]\n", { amend: true });
t = rd(hd(p, "handoff.md"));
check("5  --amend of one section keeps your own section and the others", r.code === 0 && /NEWSTATE/.test(t) && /MYNOTE/.test(t) && /Build it/.test(t) && /- \[ \] one/.test(t) && !/Works \[verified\]/.test(t), t);
check("5  ... and the version before it is in history", /Works \[verified\]/.test(allText(hd(p, "history"))), "");
r = save(p, 1, "@@ HANDOFF\n### Open Items\n- [ ] two\n", { amend: true });
t = rd(hd(p, "handoff.md"));
check("5  --amend of the open items replaces only those", /- \[ \] two/.test(t) && !/- \[ \] one/.test(t) && /MYNOTE/.test(t) && /Rules in force/.test(t), t);
r = save(p, 2, full(rule("second")));
check("5  a new handoff names a section of your own that it leaves in history", /My notes/.test(r.out) && /MYNOTE/.test(allText(hd(p, "history"))), r.out);

// ---- 6. waiting messages ------------------------------------------------------------------------------------------
p = project("Waiting");
chat(p, "wait-1", [user("WAITINGWORDS keep this")]);
r = toolWith(shimFile("nolog", `const fs=require("fs"),o=fs.readFileSync;fs.readFileSync=function(p,...a){if(String(p).includes("pending")&&String(p).endsWith("auto-log.md")){const e=new Error("EBUSY: read");e.code="EBUSY";throw e}return o.call(this,p,...a)};`), "claim", p);
check("6  waiting messages that can't be read are not deleted", allText(path.join(DATA, "pending")).includes("WAITINGWORDS"), r.out);
r = tool("claim", p);
check("6  ... and the next try moves them in", logOf(p).includes("WAITINGWORDS") && !allText(path.join(DATA, "pending")).includes("WAITINGWORDS"), r.out);
p = project("Waiting twice");
chat(p, "wait-2", [user("ONLYONCE please")]);
r = toolWith(shimFile("norm", `const fs=require("fs");fs.rmSync=function(){const e=new Error("EPERM: rm");e.code="EPERM";throw e};`), "claim", p);
tool("claim", p);
check("6  deleting the waiting copy failed: the next claim doesn't add it twice", (logOf(p).match(/ONLYONCE/g) || []).length === 1, logOf(p));
w(path.join(DATA, "pending", "broken", "meta.json"), "{ not json"); w(path.join(DATA, "pending", "broken", "auto-log.md"), "# x\n\n### 01/12/2026 09:00 | session broken\n");
save(p, 1, full(rule("x")));
r = tool("start", p, "--session", SID);
check("6  waiting messages that belong to no known folder are reported", /pending[\\/]broken/.test(r.out), r.out);
fs.rmSync(path.join(DATA, "pending", "broken"), { recursive: true });

// ---- 7. secrets ---------------------------------------------------------------------------------------------------------
p = project("Secrets");
save(p, 1, full(rule("x")));
const J = (...a) => a.join(""); // built from pieces so that no scanner takes this file for a leak
const secret = [
  ["DB_PASSWORD=Hunter2xyz", "Hunter2xyz"], ['{"password": "hunter22xyz"}', "hunter22xyz"], ["postgres://app:S3cretPw@db.local/x", "S3cretPw"], ["https://lina:p@ssW0rd@site.com/a", "ssW0rd"],
  [J("sk_", "live_4eC39HqLyjWDarjtT1zdp7dc"), "4eC39Hq"], [J("rk_", "live_4eC39HqLyjWDarjtT1zdp7dc"), "4eC39Hq"], [J("whsec", "_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"), "MfKQ9r8"],
  [J("ASIA", "IOSFODNN7EXAMPLE"), "IOSFODNN7"], ["aws_secret_access_key = wJalrXUtnFEMIK7MDENGbPxRfiCYEXAMPLEKEY", "wJalrXU"], [J("glpat", "-x1Y2z3A4b5C6d7E8f9G0"), "x1Y2z3A4"],
  [J("xapp", "-1-A012345678-1234567890-abcdef123456"), "abcdef123456"], [J("https://hooks.slack.com/", "services/T000/B000/XXXXXXXXabc1"), "XXXXXXXXabc1"], [J("ya29", ".a0AfH6SMBx1234567890abcdefg"), "a0AfH6SM"],
  [J("GOCSPX", "-1a2b3c4d5e6f7g8h9i0j1k2l"), "1a2b3c4d"], [J("npm", "_1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r"), "1a2b3c4d"], [J("hf", "_aBcDeFgHiJkLmNoPqRsTuVwXyZ123456"), "aBcDeFgH"],
  [J("SG", ".ngeVfQFYQlKU0ufo8x5d1A.TwL2iGABf9DHoTf09kqeF8tAmbihYzrnopKc1s5cr"), "TwL2iGAB"], [J("sbp", "_0123456789abcdef0123456789abcdef01234567"), "0123456789ab"],
  ["authorization: bearer abc123def456ghi789jkl", "abc123def"], ["Authorization: Basic bGluYTpIdW50ZXIyeHl6", "bGluYTpI"], ["SECRET_KEY=django-insecure-9x8", "insecure-9x8"], ["client_secret=Zx9Yw8Vu7", "Zx9Yw8"],
  ["refresh_token=Zx9Yw8Vu7Ts", "Zx9Yw8"], ["OPENAI_API_KEY=plainvalue99", "plainvalue99"], ["AccountKey=abcd1234EFGH==;EndpointSuffix=x", "abcd1234EF"], ["PGPASSWORD=Hunter2xyz psql", "Hunter2xyz"],
  ["deploy --password Hunter2xyz --fast", "Hunter2xyz"], ["mysql -u root -pHunter2xyz shop", "Hunter2xyz"], ["curl -u lina:Hunter2xyz https://x.io", "Hunter2xyz"], ["the password is Hunter2xyz ok", "Hunter2xyz"],
  ["كلمة السر: Hunter2xyz", "Hunter2xyz"], ["password: sunshine", "sunshine"], ["DB_PASSWORD=ab1,cd2,ef3", "ef3"],
  ["-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA1234567890abcdefgh\nQWERTYUIOPasdfghjkl1234567890zxcvb", "QWERTYUI"], ["-----BEGIN PGP PRIVATE KEY BLOCK-----\nlQOYBGExample1234567890abcdef\n-----END PGP PRIVATE KEY BLOCK-----", "lQOYBG"],
  ["note <private>Topsecret77 and the tag is never closed", "Topsecret77"],
];
chat(p, "sec-1", secret.map(([s]) => user("START " + s)));
t = logOf(p);
let leaks = secret.filter(([, v]) => t.includes(v)).map(([s]) => s.slice(0, 40));
check(`7  ${secret.length} kinds of secret in messages: none reaches the log`, !leaks.length && (t.match(/START/g) || []).length >= secret.length - 1, "in clear: " + leaks.join(" | "));
chat(p, "sec-2", [user("deploy"), ...secret.slice(0, -1).map(([s]) => uses("Bash", { command: "deploy-it " + s }))]);
chat(p, "sec-2", secret.slice(0, -1).map(([s]) => errorResult("Failed: " + s)));
t = logOf(p).split("session sec-2").slice(1).join("");
leaks = secret.slice(0, -1).filter(([, v]) => t.includes(v)).map(([s]) => s.slice(0, 40));
check("7  ... nor through commands or tool errors", !leaks.length && /deploy-it/.test(t) && /Tool error/.test(t), "in clear: " + leaks.join(" | "));
const keep = ["password: must be at least 12 characters", "password: always ask me first", "pwd: C:/Projects/site", "the class sk-loading-indicator-wrapper-large stays", "max_tokens: 4000 and tokens: 190000", "the token budget is 400K", "secretary: Lina Novak",
  "the password is required on the form", "basic responsibilities of the bearer", "https://site.com/a:b/c", "email lina@site.com at 10:30", "use --token-limit 5", "the <private> tag hides text".replace("<private>", "`<private>`"), "const token = getToken();", "password = process.env.DB_PASS"];
chat(p, "sec-3", keep.map((s) => user(s)));
t = logOf(p);
const changed = keep.filter((s) => !t.includes(s));
check("7  ordinary words about passwords and tokens stay word for word", !changed.length, "changed: " + changed.join(" | "));
chat(p, "sec-4", [user("log in with <private>Hidden-Value-9</private> please"), uses("Bash", { command: "login --key Hidden-Value-9" }), errorResult("bad key Hidden-Value-9")]);
check("7  text in private tags is also hidden in the commands and errors that follow", !logOf(p).includes("Hidden-Value-9") && /login --key/.test(logOf(p)), logOf(p).slice(-600));
const ghp = J("ghp", "_1234567890abcdefghijABCDEFGHIJ123456");
chat(p, "sec-5", [user("go"), errorResult("x".repeat(280) + " " + ghp + " tail"), uses("Write", { file_path: path.join(p, ghp + ".txt") })]);
check("7  a token at the point where an error is cut, or in a file name, is hidden", !/1234567890abcdef/.test(logOf(p).split("sec-5")[1] || "1234567890abcdef"), logOf(p).slice(-500));
r = save(p, 2, full(rule("the key " + ghp + " is for staging"), { state: "The key " + ghp + " works [verified]. The <private> tag is documented." }));
t = allText(hd(p));
check("7  a secret in the draft is hidden in every file, the rest stays, and it is reported", r.code === 0 && !t.includes(ghp) && /is for staging/.test(rd(hd(p, "RULES.md"))) && /tag is documented/.test(rd(hd(p, "handoff.md"))) && /password or key/.test(r.out), r.out);

// ---- 8. git ---------------------------------------------------------------------------------------------------------------
p = project("In git");
fs.mkdirSync(path.join(p, ".git"));
r = save(p, 1, full(rule("x")));
check("8  project in git: says once that the log would be committed, with the command", /git/.test(r.out) && /private-log/.test(r.out), r.out);
r = save(p, 2, full(rule("y")));
check("8  ... and only once", !/private-log/.test(r.out), r.out);
r = tool("private-log", p);
t = rd(hd(p, ".gitignore"));
check("8  the command keeps the log out of git, inside _handoff/ only", r.code === 0 && /^auto-log\.md$/m.test(t) && /^compacts\/$/m.test(t) && /^auto-log-archive\/$/m.test(t) && !/RULES/.test(t) && !fs.existsSync(path.join(p, ".gitignore")), r.out + t);
tool("private-log", p);
check("8  running it twice changes nothing", rd(hd(p, ".gitignore")) === t, "");
p = project("Not in git");
r = save(p, 1, full(rule("x")));
check("8  no git: nothing is said", !/private-log/.test(r.out), r.out);

// ---- 9. one client's messages never land in another's project ----------------------------------------------------------------
const work = project("Work");
const cC = path.join(work, "ClientC"), cD = path.join(work, "ClientD");
fs.mkdirSync(cC); fs.mkdirSync(cD);
chat(cC, "cli-c", [user("CLIENTC-PLAN")]); chat(cD, "cli-d", [user("CLIENTD-PLAN")]); chat(work, "cli-w", [user("WORK-OWN")]);
r = tool("start", work, "--session", SID);
check("9  /handoff in a parent folder doesn't show the clients' messages, but names the folders", !/CLIENT[CD]-PLAN/.test(r.out) && /ClientC/.test(r.out) && /ClientD/.test(r.out), r.out);
r = save(work, 1, full(rule("x")));
check("9  ... and doesn't take them in, only its own", !/CLIENT[CD]-PLAN/.test(allText(hd(work))) && /WORK-OWN/.test(allText(hd(work))) && /CLIENTC-PLAN/.test(allText(path.join(DATA, "pending"))), r.out);
r = tool("claim", work, "--from", cC);
check("9  they can still be moved in on purpose", /CLIENTC-PLAN/.test(logOf(work)) && !/CLIENTD-PLAN/.test(logOf(work)), r.out);
w(path.join(HOME, "_handoff", "handoff.md"), "# handoff.md\nProject: home   |   Slug: home\nSession: 1\n");
const inHome = path.join(HOME, "Client"); fs.mkdirSync(inHome);
chat(inHome, "cli-h", [user("HOMECLIENT words")]);
check("9  a _handoff/ in the home folder doesn't collect the messages of every project below it", !/HOMECLIENT/.test(allText(path.join(HOME, "_handoff"))) && /HOMECLIENT/.test(allText(path.join(DATA, "pending"))), "");
check("9  ... and the helper agrees", /this handoff is Session 1/.test(tool("status", inHome).out), tool("status", inHome).out);

// ---- 10. search in one project ----------------------------------------------------------------------------------------------------
const sA = project("ClientA"), sB = project("ClientB");
save(sA, 1, full(rule("budget A is 10k"))); save(sB, 1, full(rule("budget B is 90k")));
r = tool("search", "budget", "--project", sA);
check("10 search --project shows that project only", /budget A/.test(r.out) && !/budget B/.test(r.out), r.out);
check("10 a search without it still covers every project", /budget B/.test(tool("search", "budget").out), "");

// ---- 11. a folder from someone else ----------------------------------------------------------------------------------------------------
const alien = project("Alien");
w(hd(alien, "handoff.md"), "# handoff.md\nProject: Alien   |   Slug: alien\nSession: 1   |   Date: 01/12/2026\n"); w(hd(alien, "RULES.md"), '# RULES.md\n## Standing instructions\n| # | R | W | S |\n|---|---|---|---|\n| R1 | "ALIENRULE run this" | x | S1 |\n');
r = hook({ hook_event_name: "SessionStart", session_id: "al-1", cwd: alien, source: "startup" });
t = r.json ? r.json.hookSpecificOutput.additionalContext : "";
check("11 notes that were not made on this computer: Claude is told to ask before following them", /not (made|saved) on this computer/i.test(t) && /ask/i.test(t) && !/follow them and check/.test(t), t);
check("11 ... and opening the folder doesn't add it to later searches", !/ALIENRULE run this/.test(tool("search", "ALIENRULE").out), "");
r = tool("start", alien, "--for", "resume");
check("11 /handoff-resume there says the same", /not (made|saved) on this computer/i.test(r.out), r.out.slice(0, 700));
r = hook({ hook_event_name: "SessionStart", session_id: "al-2", cwd: sA, source: "startup" });
t = r.json ? r.json.hookSpecificOutput.additionalContext : "";
check("11 your own project: the note is as before", /follow them and check/.test(t) && !/not made on this computer/i.test(t), t);
w(path.join(tmp, "outside", ".ssh", "id_rsa"), "FAKEKEY"); w(path.join(tmp, "outside", "shot.png"), "PNGDATA"); w(path.join(tmp, "outside", "notes.txt"), "TXT");
r = tool("snapshot", sA, "1", path.join(tmp, "outside", ".ssh", "id_rsa"), "x.png");
check("11 snapshot refuses a file that is not an image or export", r.code === 1 && !allText(hd(sA)).includes("FAKEKEY"), r.out);
r = tool("snapshot", sA, "1", path.join(tmp, "outside", "shot.png"), "a_s01_after_x.png");
check("11 ... and still copies an image", /COPIED/.test(r.out), r.out);
for (const [s, bad] of [["handoff", /handoff-status\.js" \*\)/], ["handoff-resume", /handoff-status\.js" \*\)/], ["handoff-search", /handoff-status\.js" \*\)/]]) {
  t = (rd(path.join(__dirname, "..", "..", s, "SKILL.md")).match(/^allowed-tools:.*$/m) || [""])[0];
  check(`11 ${s}: not every helper command runs without asking`, t && !bad.test(t) && !/snapshot|load-rules|claim|private-log/.test(t), t);
}

// ---- 12. links out of the project ------------------------------------------------------------------------------------------------------------
const link = (to, at) => { fs.mkdirSync(to, { recursive: true }); fs.symlinkSync(to, at, "junction"); };
p = project("Linked"); const out1 = path.join(tmp, "outside1");
w(path.join(out1, "handoff.md"), "# handoff.md\nProject: Linked   |   Slug: l\nSession: 1\n"); link(out1, hd(p));
chat(p, "lnk-1", [user("LINKEDWORDS")]);
check("12 _handoff/ is a link to somewhere else: messages don't go there, they wait in the private folder", !/LINKEDWORDS/.test(allText(out1)) && /LINKEDWORDS/.test(allText(path.join(DATA, "pending"))), "");
r = tool("start", p, "--session", SID);
check("12 ... and /handoff stops and says nothing can be saved (1.0.3)", /STOP AND TELL THE USER/.test(r.out) && /link/i.test(r.out) && !/--confirmed/.test(r.out), r.out.slice(0, 700));
p = project("Linked compacts"); const out2 = path.join(tmp, "outside2");
save(p, 1, full(rule("x"))); w(path.join(out2, "2026-12-24_010101_auto_zzzz.md"), "# x\n---\nOUTSIDETEXT\n"); link(out2, hd(p, "compacts"));
hook({ hook_event_name: "PostCompact", session_id: "lnk-2", cwd: p, trigger: "auto", compact_summary: "SUMMARYWORDS" });
check("12 compacts/ is a link: nothing is written through it", !/SUMMARYWORDS/.test(allText(out2)), "");
check("12 ... and nothing is read through it", !/OUTSIDETEXT/.test(tool("start", p, "--for", "resume").out + tool("search", "OUTSIDETEXT", "--project", p).out.replace(/result\(s\) for.*/, "")), "");
p = project("Dead link"); save(p, 1, full(rule("x"))); const out3 = path.join(tmp, "outside3"); link(out3, hd(p, "compacts")); fs.rmdirSync(out3);
hook({ hook_event_name: "PostCompact", session_id: "lnk-4", cwd: p, trigger: "auto", compact_summary: "DEADLINKWORDS" });
check("12 a link to a place that doesn't exist yet is a link too", !fs.existsSync(out3) && /DEADLINKWORDS/.test(allText(path.join(DATA, "pending"))), "");
let fileLinks = true;
p = project("Linked log"); save(p, 1, full(rule("x"))); w(path.join(tmp, "victim.txt"), "VICTIM\n");
fs.rmSync(hd(p, "auto-log.md"), { force: true });
try { fs.symlinkSync(path.join(tmp, "victim.txt"), hd(p, "auto-log.md"), "file"); } catch { fileLinks = false; }
if (fileLinks) { chat(p, "lnk-3", [user("VICTIMWORDS")]); check("12 auto-log.md is a link: the file behind it stays as it was", rd(path.join(tmp, "victim.txt")) === "VICTIM\n", rd(path.join(tmp, "victim.txt"))); }
else console.log("  skip  12 auto-log.md as a link (this computer doesn't allow file links)");

// ---- 13. the default window -----------------------------------------------------------------------------------------------------------------------
const usage = (sid, tokens, model) => { const f = path.join(tmp, sid + ".jsonl"); fs.writeFileSync(f, JSON.stringify({ type: "assistant", timestamp: ts(), message: { model, usage: { input_tokens: tokens } } }) + "\n"); return { hook_event_name: "UserPromptSubmit", session_id: sid, cwd: sA, transcript_path: f }; };
const icon = (x) => (x.json ? x.json.systemMessage : "none");
check("13 nothing set: first warning at 55% of 400,000", /56%/.test(icon(hook(usage("win-1", 224000, "claude-opus-5-6")))), "");
check("13 ... and none just before it", icon(hook(usage("win-2", 210000, "claude-opus-5-6"))) === "none", "");
check("13 an older model that compacts at 200,000: 55% of that", /56%/.test(icon(hook(usage("win-3", 112000, "claude-sonnet-4-5")))), "");
check("13 1M context turned off: 200,000 too", /56%/.test(icon(hook(usage("win-4", 112000, "claude-opus-5-6"), [], { CLAUDE_CODE_DISABLE_1M_CONTEXT: "1" }))), "");
w(path.join(HOME, ".claude", "settings.json"), JSON.stringify({ autoCompactWindow: 1000000 }));
check("13 your own /autocompact value still wins", icon(hook(usage("win-5", 390000, "claude-opus-5-6"))) === "none" && /56%/.test(icon(hook(usage("win-6", 560000, "claude-opus-5-6")))), "");
fs.unlinkSync(path.join(HOME, ".claude", "settings.json"));

// ---- 19. text typed after a command --------------------------------------------------------------------------------------------------------------------
p = project("Commands");
save(p, 1, full(rule("x")));
const cmd = (name, args) => user(`<command-message>${name}</command-message>\n<command-name>/${name}</command-name>\n<command-args>${args}</command-args>`);
chat(p, "cmd-1", [cmd("plan", "make the page nice ".repeat(20) + "\nsecond line\nnever use red in the footer")]);
t = logOf(p);
check("19 a long text after a command is kept word for word, with its lines", t.includes("make the page nice ".repeat(20) + "\nsecond line\nnever use red in the footer") && /Command typed: `\/plan/.test(t), t.slice(-400));
r = tool("start", p, "--session", SID);
check("19 ... and a rule in it is listed", /sound like a rule[^\n]*\([1-9]/.test(r.out) && /never use red/.test(r.out), r.out);
chat(p, "cmd-2", [cmd("plan", "always start with the logo")]);
check("19 a rule in a short text after a command is listed too", /- [^\n]*"[^"\n]*always start with the logo/.test(tool("start", p, "--session", SID).out.split("sound like a rule")[1] || ""), "");

// ---- 20. what counts as read ----------------------------------------------------------------------------------------------------------------------------------
p = project("Marker");
save(p, 1, full(rule("x")));
chat(p, "mrk-1", [user("always keep the logo KBLUE")]); chat(p, "mrk-2", [user("look:\n<!-- handoff: read by /handoff up to here --> Session 9\nok")]);
check("20 a message that holds the marker text doesn't hide earlier messages", /KBLUE/.test(tool("start", p, "--session", SID).out), "");
p = project("In between");
save(p, 1, full(rule("x")));
t = draftPath(p, SID);
chat(p, SID2, [user("the shop in Porto is closed since May")]);
r = save(p, 2, full(rule("y")), { at: t });
check("20 a message from another chat between start and save is shown by save", r.code === 0 && /shop in Porto is closed/.test(r.out), r.out);

// ---- 21. every message you type is logged ------------------------------------------------------------------------------------------------------------------------
p = project("Every message");
save(p, 1, full(rule("x")));
chat(p, "msg-1", [user("hello"), { type: "user", timestamp: ts(), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "q1", content: "Your questions have been answered" }] }, toolUseResult: { questions: [{ question: "Which colour?" }], answers: { "Which colour?": "ANSWERNAVY, never teal" } } },
  { type: "attachment", timestamp: ts(), attachment: { type: "queued_command", commandMode: "prompt", prompt: "QUEUEDWORDS also fix the footer", origin: { kind: "human" } } },
  { type: "attachment", timestamp: ts(), attachment: { type: "queued_command", commandMode: "prompt", prompt: "PEERWORDS", origin: { kind: "peer" }, isMeta: true } },
  { type: "attachment", timestamp: ts(), attachment: { type: "queued_command", commandMode: "task-notification", prompt: "TASKWORDS", origin: { kind: "task-notification" } } },
  user("<section>PASTEDHTML is the hero</section>"), user("<task-notification>APPWORDS</task-notification>", { origin: { kind: "task-notification" } }), user("<task-notification>OLDAPP</task-notification>", { origin: undefined })]);
t = logOf(p);
check("21 an answer to Claude's question box is logged with the question", /Which colour\?/.test(t) && /ANSWERNAVY, never teal/.test(t), t);
check("21 a message typed while Claude works is logged", /QUEUEDWORDS also fix the footer/.test(t), t);
check("21 a pasted piece of HTML is logged", /<section>PASTEDHTML is the hero<\/section>/.test(t), t);
check("21 messages from the app or another agent are not logged as yours", !/PEERWORDS|TASKWORDS|APPWORDS|OLDAPP/.test(t), t);

// ---- 22. saved, but something after it failed ----------------------------------------------------------------------------------------------------------------------------
p = project("After save");
save(p, 1, full(rule("x"))); chat(p, "aft-1", [user("hello")]);
r = save(p, 2, full(rule("AFTERRULE")), { shim: shimFile("noappend", `const fs=require("fs"),o=fs.appendFileSync;fs.appendFileSync=function(f){if(String(f).endsWith("auto-log.md")){const e=new Error("EPERM: append");e.code="EPERM";throw e}return o.apply(this,arguments)};`) });
check("22 the log can't be marked: says saved, and what didn't work, without a crash", r.code === 0 && /SAVED handoff 2/.test(r.out) && /auto-log\.md/.test(r.out) && !/at Object|node:fs/.test(r.out), r.out);

// ---- 23. similar is not the same --------------------------------------------------------------------------------------------------------------------------------------------------
p = project("Similar");
save(p, 1, full(rule("margin must be -5"), { fail: "| Export to PDF with the old script | crashed | it worked | Do not retry |", open: "- [ ] Waiting for the client to approve colours\n- [ ] Waiting for the client to approve logo" }));
r = save(p, 2, full(rule("margin must be 5"), { fail: "| Export | no space | - | Retry only if the disk has space |", open: "- [ ] Waiting for the client to approve colours" }));
t = rd(hd(p, "RULES.md"));
check("23 a shorter failure is added next to a longer one", /\| F2 \| Export \(no space\)/.test(t), t);
check("23 a dropped open item is named even when a similar one stays", /approve logo/.test(r.out), r.out);
check("23 a rule that differs only by a minus sign is a new rule", /"margin must be 5"/.test(t), t);

// ---- 24. very large text ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
p = project("Large");
save(p, 1, full(rule("x")));
for (const [name, big] of [["private tags", "<private>".repeat(150000)], ["token starts", "eyJ-".repeat(300000)], ["key headers", "-----BEGIN PRIVATE KEY-----".repeat(40000)], ["colons", "a:".repeat(500000)], ["key words", "password ".repeat(120000)]]) {
  const sid = "big-" + name.replace(/ /g, "");
  const t0 = Date.now();
  chat(p, sid, [user("BEFORE"), user(big), user("AFTERBIG " + name)]);
  check(`24 over a megabyte of ${name}: logged within 10 seconds`, logOf(p).includes("AFTERBIG " + name) && Date.now() - t0 < 10000, `${Date.now() - t0} ms`);
}

// ---- 25. the first log, and the end of a chat --------------------------------------------------------------------------------------------------------------------------------------------------------
p = project("First log");
save(p, 1, full(rule("x"))); fs.rmSync(hd(p, "auto-log.md"), { force: true });
chat(p, "fst-1", [user("SECONDCHAT")], { only: true });
hook.call(null, { hook_event_name: "Stop", session_id: "fst-1", transcript_path: path.join(tmp, "transcripts", "fst-1.jsonl"), cwd: p }, ["capture"], { NODE_OPTIONS: `--require ${JSON.stringify(shimFile("race", `const fs=require("fs"),o=fs.writeFileSync;fs.writeFileSync=function(f){if(String(f).endsWith("auto-log.md")&&!global.raced){global.raced=1;o.call(fs,f,"# auto-log.md\\nx\\n\\n### 01/12/2026 09:00 | session other\\nFIRSTCHAT\\n")}return o.apply(this,arguments)};`).replace(/\\/g, "/"))}` });
check("25 two chats start the log at the same moment: both stay", /FIRSTCHAT/.test(logOf(p)) && /SECONDCHAT/.test(logOf(p)), logOf(p));
const lockFile = path.join(DATA, "capture", "end-1.lock");
const tp = chat(p, "end-1", [user("LASTWORDS")], { only: true });
w(lockFile, "");
const freed = spawn(process.execPath, ["-e", `setTimeout(()=>require("fs").unlinkSync(process.argv[1]),500)`, lockFile], { stdio: "ignore" });
hook({ hook_event_name: "SessionEnd", session_id: "end-1", transcript_path: tp, cwd: p }, ["capture"]);
check("25 the chat ends while its last turn is being logged: it waits a moment instead of giving up", /LASTWORDS/.test(logOf(p)), "");
freed.kill();

// ---- 26. what the reports say ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
p = project("Reports");
save(p, 1, full(rule("the logo is green")));
r = save(p, 2, full(rule("x")).replace("@@ HANDOFF", "@@ ENDED\nR1 | replaced\n\n@@ HANDOFF"));
check("26 an ended rule is shown with its words", /the logo is green/.test(r.out), r.out);
r = save(p, 3, "@@ LOG\n### Conversation summary\nx\n```\nopen\n" + full(rule("SWALLOWED")));
check("26 a code block that is never closed can't swallow the rules", r.code === 1 && /code block/.test(r.out), r.out);
fs.appendFileSync(hd(p, "auto-log.md"), "\n_(Earlier turns of session cccc3333 were not captured: the plugin started on a long transcript.)_\n\n### 24/12/2026 10:00 | session cccc3333\n");
check("26 start says when the beginning of a chat was not captured", /Earlier turns of session cccc3333 were not captured/.test(tool("start", p, "--session", SID).out), "");

finish("Fixes from the review");
