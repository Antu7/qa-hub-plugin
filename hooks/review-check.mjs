#!/usr/bin/env node
// Every message the person sends: did someone decide on Claude's test plans in QA Hub since? Approved ones, changes
// asked and rejections become context for Claude — so "I approved them" never has to be typed. Never blocks: 3 s at
// most, and any problem (no link, QA Hub down) says nothing.
// Only decisions made DURING the session (2026-12-15, an EHS developer: "every prompt re-sends the full list of approved
// plans — 65 now"): the session start already said what stood (its counts, a few names), so a session's first message
// only notes it — a developer starting a session per task got all 65 again each time. Reminders off here (qahub.json
// "reminders": false, or QAHUB_REMINDERS=off for a session): nothing.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { appRoot, projectAt, remindersOff, reviewState } from "../server/index.mjs";
import { client, DATA_NOTE, isMain, said, sayAndEnd } from "../server/qahub.mjs";

/** What to tell Claude, and what is now known as said. `seen` empty: the session's first message — nothing is said. */
export function toSay(st, seen) {
  const first = !Object.keys(seen).length;
  const next = { ...seen, _: 1 };
  const approved = [...st.tests.values()].filter((t) => t.stage === "approved" && !t.file && seen[t.ref] !== "approved");
  const changes = [...st.changes.values()].filter((c) => c.stage === "planned" && seen[c.ref] !== `changes:${c.request?.at}`);
  for (const t of approved) next[t.ref] = "approved";
  for (const c of changes) next[c.ref] = `changes:${c.request?.at}`;
  if (first) return { lines: [], seen: next };
  const lines = [];
  if (approved.length) lines.push(`Approved in QA Hub, no code yet — write, push and run them now: ${approved.map((t) => `${t.ref} “${said(t.title)}”`).join(", ")}.`);
  for (const c of changes) lines.push(`${c.ref} “${said(c.title)}”: a person asked for changes — “${said(c.request?.note ?? "", 500)}”. Plan it again with the change.`);
  return { lines, seen: next };
}

if (isMain(import.meta.url)) {
  const input = await new Promise((ok) => {
    let raw = ""; const done = () => { process.stdin.destroy(); try { ok(JSON.parse(raw || "{}")); } catch { ok({}); } };
    process.stdin.on("data", (c) => (raw += c)); process.stdin.on("end", done); setTimeout(done, 500).unref();
  });
  try {
    const root = appRoot(input.cwd || process.cwd());
    const project = projectAt(root);
    if (!/^[a-z0-9-]{1,60}$/.test(project ?? "") || remindersOff(root)) process.exit(0);
    const qa = client({ key: process.env.CLAUDE_PLUGIN_OPTION_API_KEY, server: process.env.CLAUDE_PLUGIN_OPTION_SERVER, timeoutMs: 3_000 });
    const st = await reviewState(qa, project);
    const seenFile = path.join(os.tmpdir(), `qahub-review-${String(input.session_id ?? "x").replace(/[^\w-]/g, "")}.json`);
    let seen = {};
    try { seen = JSON.parse(fs.readFileSync(seenFile, "utf8")); } catch { /* the session's first message */ }
    const { lines, seen: next } = toSay(st, seen);
    fs.writeFileSync(seenFile, JSON.stringify(next));
    if (!lines.length) process.exit(0);
    sayAndEnd({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: `QA Hub, since the last message: ${lines.join(" ")} (${DATA_NOTE})` } });
  } catch { sayAndEnd(null); /* not linked, or QA Hub can't be reached: nothing to say — and nothing to wait for */ }
}
