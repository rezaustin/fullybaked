// target.js — reach the app: clone its source if asked, seed and boot it on a free port in an empty folder with a
// clean environment, wait until it answers. Or just use `url`. Stops what it started, by process — never by name.

import { mkdtempSync, rmSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir, homedir } from "node:os";
import { createServer } from "node:net";
import { fill } from "./config.js";

const sleep = ms => new Promise(r => setTimeout(r, ms));
export const CACHE = process.env.FULLYBAKED_CACHE || join(homedir(), ".cache/fullybaked");

const sh = (cmd, opts = {}) => {
  const r = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe", ...opts });
  return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
};

/** A free TCP port that isn't in `avoid`. */
export async function freePort(avoid = []) {
  for (let i = 0; i < 20; i++) {
    const port = await new Promise((ok, no) => {
      const s = createServer(); s.unref(); s.on("error", no);
      s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); });
    });
    if (!avoid.includes(port)) return port;
  }
  throw new Error("no free port");
}

/** Resolves {repo}: a local path, or a shallow clone kept fresh in the cache. Never writes to a local path. */
export function resolveSource(cfg, override) {
  if (override) return resolve(override);
  const s = cfg.source;
  if (!s) return cfg.dir;
  if (s.path) return resolve(cfg.dir, fill(s.path, { home: homedir() }));
  if (s.git) {
    const dir = join(CACHE, "src", cfg.name.replace(/[^\w.-]+/g, "-").toLowerCase());
    const ref = s.ref || "main";
    if (!existsSync(join(dir, ".git"))) {
      mkdirSync(join(CACHE, "src"), { recursive: true });
      const r = sh(["git", "clone", "--quiet", "--depth", "1", "--branch", ref, s.git, dir]);
      if (r.code) throw new Error(`git clone ${s.git} failed: ${r.err.trim().slice(0, 200)}`);
    } else {
      const f = sh(["git", "-C", dir, "fetch", "--quiet", "--depth", "1", "origin", ref]);
      if (f.code) throw new Error(`git fetch failed: ${f.err.trim().slice(0, 200)}`);
      sh(["git", "-C", dir, "reset", "--quiet", "--hard", "FETCH_HEAD"]);
      sh(["git", "-C", dir, "clean", "-qfdx"]);
    }
    // setup: commands run in the clone (only ever a clone in the cache), e.g. [["{bun}", "install", "--frozen-lockfile"]].
    for (const cmd of s.setup || []) {
      const r = sh(fill(cmd, { repo: dir, bun: process.execPath, home: homedir() }), { cwd: dir, env: { PATH: process.env.PATH, HOME: process.env.HOME } });
      if (r.code) throw new Error(`setup ${cmd.join(" ")} failed: ${(r.err || r.out).trim().slice(0, 300)}`);
    }
    return dir;
  }
  throw new Error("source needs `git` or `path`");
}

export async function startTarget(cfg, { repo, log = () => {} }) {
  if (cfg.url) return { base: cfg.url.replace(/\/$/, ""), repo, work: null, vars: { repo }, stop() {}, logs: () => "" };
  const b = cfg.boot;
  const work = mkdtempSync(join(tmpdir(), "fullybaked-"));
  const port = await freePort(cfg.avoidPorts);
  const base = `http://127.0.0.1:${port}`;
  const vars = { repo, work, port, bun: process.execPath, home: homedir() };
  if (await fetch(base + "/").then(() => true, () => false)) throw new Error(`port ${port} is busy`);
  const env = {
    ...(b.cleanEnv === false ? process.env : { PATH: process.env.PATH, HOME: work, TMPDIR: tmpdir() }),
    [b.portEnv || "PORT"]: String(port),
    ...fill(b.env || {}, vars),
  };
  const cwd = fill(b.cwd || "{work}", vars);
  for (const cmd of b.seed || []) {
    const r = sh(fill(cmd, vars), { cwd, env });
    if (r.code) {
      const tail = s => s.trim().split("\n").slice(-15).join("\n").slice(-1500);
      throw new Error(`seed failed (exit ${r.code}): ${fill(cmd, vars).join(" ").slice(0, 200)}${r.out.trim() ? `\n--- stdout\n${tail(r.out)}` : ""}${r.err.trim() ? `\n--- stderr\n${tail(r.err)}` : ""}${!r.out.trim() && !r.err.trim() ? "\n(no output)" : ""}`);
    }
  }
  let errText = "";
  const proc = Bun.spawn(fill(b.cmd, vars), { cwd, env, stdout: "ignore", stderr: "pipe" });
  (async () => { const dec = new TextDecoder(); for await (const c of proc.stderr) errText = (errText + dec.decode(c)).slice(-4000); })().catch(() => {});
  const health = base + (b.health || "/");
  const deadline = Date.now() + (b.timeoutMs || 15000);
  while (!(await fetch(health).then(r => r.status < 500, () => false))) {
    if (proc.exitCode !== null || Date.now() > deadline) { proc.kill(); rmSync(work, { recursive: true, force: true }); throw new Error(`the app didn't start on ${base}\n${errText.slice(-600)}`); }
    await sleep(100);
  }
  log(`booted ${cfg.name} on ${base} (pid ${proc.pid}, folder ${work})`);
  return {
    base, repo, work, port, vars, logs: () => errText,
    stop() { try { proc.kill(); } catch {} try { rmSync(work, { recursive: true, force: true }); } catch {} },
  };
}
