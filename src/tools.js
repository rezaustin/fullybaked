// tools.js — the registry (registry/tools.json) and the pinned optional tools, installed into the cache, never into
// the target app or this repo.

import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, chmodSync, copyFileSync } from "node:fs";
import { join, delimiter } from "node:path";
import { tmpdir } from "node:os";
import { homedir } from "node:os";
import { CACHE } from "./target.js";

export const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
export const REGISTRY = join(ROOT, "registry/tools.json");
export const readRegistry = () => JSON.parse(readFileSync(REGISTRY, "utf8"));
export const tool = (reg, id) => reg.tools.find(t => t.id === id);
export const home = p => String(p).replace(/^~/, homedir());
export const NPM_DIR = join(CACHE, "npm");
export const BIN_DIR = join(CACHE, "bin");
export const IDB_DIR = join(CACHE, "idb");
export const IDB_COMPANION = join(IDB_DIR, "companion/idb_companion");
export const IDB_VENV = join(IDB_DIR, "venv");

// Cached tools come first on PATH, so spawned tools (idb calling idb_companion) find them too.
process.env.PATH = [BIN_DIR, join(IDB_DIR, "companion"), join(IDB_VENV, "bin"), process.env.PATH].join(delimiter);
if (existsSync(IDB_COMPANION) && !process.env.IDB_COMPANION_PATH) process.env.IDB_COMPANION_PATH = IDB_COMPANION;

/** Bun.which reads the PATH it started with; this one sees the cache dirs added above. */
export const which = cmd => Bun.which(cmd, { PATH: process.env.PATH });

const PLATFORM = `${process.platform}_${process.arch === "x64" ? "x64" : "arm64"}`;
const run = (cmd, opts = {}) => { const r = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe", ...opts }); return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() }; };

/** Downloads a registry tool's pinned release for this platform, checks its sha256 and unpacks it into dir. */
async function fetchRelease(t, dir) {
  const sha = t.download?.sha256?.[PLATFORM];
  if (!sha) throw new Error(`no ${t.id} ${t.version} build pinned for ${PLATFORM}`);
  const url = t.download.url.replaceAll("{version}", t.version).replaceAll("{platform}", PLATFORM);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${t.id}: ${url} → HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const got = new Bun.CryptoHasher("sha256").update(buf).digest("hex");
  if (got !== sha) throw new Error(`${t.id}: checksum mismatch for ${url} (got ${got})`);
  const tgz = join(tmpdir(), `fullybaked-${t.id}-${process.pid}.tar.gz`);
  writeFileSync(tgz, buf);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const r = run(["tar", "xzf", tgz, "-C", dir]);
  rmSync(tgz, { force: true });
  if (r.code) throw new Error(`${t.id}: unpacking failed: ${r.err.slice(0, 200)}`);
}

/** gitleaks: the pinned release into ~/.cache/fullybaked/bin, unless one is already on PATH. Returns its path. */
export async function ensureGitleaks(reg = readRegistry(), log = () => {}) {
  const t = tool(reg, "gitleaks"), have = binPath(t);
  if (have) return have;
  log(`installing gitleaks ${t.version} into ${BIN_DIR}`);
  const tmp = join(IDB_DIR, "..", "gitleaks-unpack");
  await fetchRelease(t, tmp);
  mkdirSync(BIN_DIR, { recursive: true });
  copyFileSync(join(tmp, "gitleaks"), join(BIN_DIR, "gitleaks")); chmodSync(join(BIN_DIR, "gitleaks"), 0o755);
  rmSync(tmp, { recursive: true, force: true });
  return join(BIN_DIR, "gitleaks");
}

/** A Python for the idb CLI: 3.10+ takes the current fb-idb, the system 3.9 the last release that supports it. */
function idbPythonPick(t) {
  for (const v of ["3.13", "3.12", "3.11", "3.10"]) { const p = which(`python${v}`) || [`/opt/homebrew/bin/python${v}`, `/usr/local/bin/python${v}`].find(existsSync); if (p) return { py: p, pkg: t.pip.py310 }; }
  const p = which("python3"); if (!p) return null;
  const v = run([p, "-c", "import sys;print(sys.version_info[1])"]).out.trim();
  return { py: p, pkg: Number(v) >= 10 ? t.pip.py310 : t.pip.py39 };
}

/** idb for iOS audits, on a Mac: idb_companion (pinned, checksum-verified) and fb-idb in a private venv, both in the
 * cache. What's already installed (brew, pip --user) is used as is. Returns a note, or throws with what to do. */
export async function ensureIdb(reg = readRegistry(), log = () => {}) {
  if (process.platform !== "darwin") return "idb: skipped (iOS audits need a Mac)";
  const t = tool(reg, "idb");
  if (!which("idb_companion") && !existsSync("/opt/facebook/idb/bin/idb_companion")) {
    if (!t.download.sha256[PLATFORM]) throw new Error("idb_companion has no Intel build: brew install facebook/fb/idb-companion");
    log(`installing idb_companion ${t.version} into ${join(IDB_DIR, "companion")}`);
    await fetchRelease(t, join(IDB_DIR, "companion"));
    process.env.IDB_COMPANION_PATH ||= IDB_COMPANION;
  }
  if (!findIdbCli()) {
    const pick = idbPythonPick(t);
    if (!pick) throw new Error("idb needs Python 3 (xcode-select --install)");
    log(`installing ${pick.pkg} into ${IDB_VENV}`);
    rmSync(IDB_VENV, { recursive: true, force: true });
    let r = run([pick.py, "-m", "venv", IDB_VENV]);
    if (r.code) throw new Error(`idb: creating the venv failed: ${r.err.slice(0, 200)}`);
    r = run([join(IDB_VENV, "bin/python"), "-m", "pip", "install", "--quiet", "--disable-pip-version-check", pick.pkg]);
    if (r.code) throw new Error(`idb: pip install ${pick.pkg} failed: ${r.err.slice(-300)}`);
  }
  return `idb: ${findIdbCli()} · companion: ${which("idb_companion") || process.env.IDB_COMPANION_PATH}`;
}

/** The idb CLI: on PATH (the cache venv is on it), or a pip --user install. */
export function findIdbCli() {
  const w = which("idb"); if (w) return w;
  const base = join(homedir(), "Library/Python");
  if (existsSync(base)) for (const v of readdirSync(base).sort().reverse()) { const p = join(base, v, "bin/idb"); if (existsSync(p)) return p; }
  return null;
}

/** Installs the active npm tools at their pinned versions into the cache (once, or when pins change). */
export function ensureNpmTools(reg = readRegistry(), log = () => {}) {
  const deps = Object.fromEntries(reg.tools.filter(t => t.status === "active" && t.kind === "npm").map(t => [t.npm, t.version]));
  mkdirSync(NPM_DIR, { recursive: true });
  const pkg = JSON.stringify({ private: true, dependencies: deps }, null, 2);
  const f = join(NPM_DIR, "package.json");
  if (existsSync(f) && readFileSync(f, "utf8") === pkg && existsSync(join(NPM_DIR, "node_modules"))) return;
  log(`installing ${Object.entries(deps).map(([k, v]) => `${k}@${v}`).join(", ")} into ${NPM_DIR}`);
  writeFileSync(f, pkg);
  const r = Bun.spawnSync([process.execPath, "install"], { cwd: NPM_DIR, stdout: "pipe", stderr: "pipe" });
  if (r.exitCode) throw new Error("installing tools failed: " + r.stderr.toString().slice(0, 300));
}

export const npmPath = rel => join(NPM_DIR, "node_modules", rel);

/** Path to an external binary from the registry, or null. */
export function binPath(t) {
  if (!t?.bin) return null;
  const p = home(t.bin);
  if (p.includes("/")) return existsSync(p) ? p : null;
  return which(p);
}
