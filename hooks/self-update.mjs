// The plugin keeps itself up to date (0.12.4): Hydra already does this on every connect (the CLI's claude-setup.mjs
// updatePlugin), and this covers a developer with no Hydra, or a Hydra that skipped it (updating itself first, --no-claude).
// Each session start switches Claude Code's own auto-update on for the qahub marketplace (the entry Hydra writes), so
// Claude Code updates it at every launch; a newer version already out is installed now, in the background — the same two
// commands Hydra runs. Claude Code loads it on its next start. A try that failed is said at the next start, with the
// commands to run by hand (2026-12-04: developers stayed on old copies after a fix shipped).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { updateNote, VERSION } from "../server/qahub.mjs";

const TRY_EVERY_MS = 10 * 60_000;

export const settingsFile = (env = process.env) => path.join(env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude"), "settings.json");

/** Claude Code's auto-update for the qahub marketplace, on. Written only when it isn't; a settings file it can't read is never touched. */
export function autoUpdateOn(file = settingsFile()) {
  let s = {};
  if (fs.existsSync(file)) {
    try { s = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return false; }
    if (!s || typeof s !== "object" || Array.isArray(s)) return false;
  }
  const q = s.extraKnownMarketplaces?.qahub;
  if (q?.autoUpdate === true) return true;
  (s.extraKnownMarketplaces ??= {}).qahub = { ...q, source: q?.source ?? { source: "github", repo: "Antu7/qa-hub-plugin" }, autoUpdate: true };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.qahub-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2) + "\n");
  fs.renameSync(tmp, file); // all or nothing: never half a settings file
  return true;
}

/**
 * What the session start adds when a newer plugin is published: it installs it in the background (at most once every
 * 10 minutes per version — sessions starting together don't race) and Claude tells the person to restart Claude Code.
 * The last try's outcome is kept in the stamp: one that failed is said, with the commands to run by hand.
 */
export function selfUpdate(latest, { current = VERSION, env = process.env, run = spawn, dir = os.tmpdir(), now = Date.now() } = {}) {
  if (!updateNote(latest, current)) return "";
  const stamp = path.join(dir, `qahub-plugin-update-${latest}.json`);
  let last = null;
  try { last = { at: fs.statSync(stamp).mtimeMs, ...JSON.parse(fs.readFileSync(stamp, "utf8") || "{}") }; } catch { /* never tried */ }
  if (last?.error) {
    try { fs.rmSync(stamp, { force: true }); } catch { /* tried again next time anyway */ }
    return `${updateNote(latest, current)} (It tried to update itself and couldn't: ${String(last.error).slice(0, 200)})`;
  }
  if (!last || now - last.at >= TRY_EVERY_MS) {
    fs.writeFileSync(stamp, "");
    const claude = env.CLAUDE_CODE_EXECPATH || "claude"; // the Claude Code running this session, else the one on PATH
    const script = `const { execFileSync } = require("node:child_process"); const fs = require("node:fs");
const o = { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 170000, windowsHide: true };
const claude = ${JSON.stringify(claude)}, stamp = ${JSON.stringify(stamp)};
try {
  execFileSync(claude, ["plugin", "marketplace", "update", "qahub"], o);
  const out = execFileSync(claude, ["plugin", "update", "qahub@qahub", "--json"], o);
  const r = out.trim().split("\\n").reverse().map((l) => { try { return JSON.parse(l); } catch { return null; } }).find(Boolean) ?? {};
  fs.writeFileSync(stamp, JSON.stringify(r.outcome === "ok" ? { ok: true, to: r.newVersion } : { error: r.message ?? (out.trim().split("\\n").at(-1) || "no answer") }));
} catch (e) { fs.writeFileSync(stamp, JSON.stringify({ error: (String(e.stderr ?? "").trim().split("\\n").at(-1)) || e.message })); }`;
    const child = run(process.execPath, ["-e", script], { detached: true, stdio: "ignore", windowsHide: true, env });
    child.on?.("error", () => {});
    child.unref?.();
  }
  return ` A newer QA Hub plugin is out (${current} → ${latest}) and it's updating itself in the background. Tell the user once, before other work: restart Claude Code when convenient to use it — nothing to type.`;
}
