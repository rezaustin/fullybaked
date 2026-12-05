// tools.js — the registry (registry/tools.json) and the pinned optional tools, installed into the cache, never into
// the target app or this repo.

import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { CACHE } from "./target.js";

export const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
export const REGISTRY = join(ROOT, "registry/tools.json");
export const readRegistry = () => JSON.parse(readFileSync(REGISTRY, "utf8"));
export const tool = (reg, id) => reg.tools.find(t => t.id === id);
export const home = p => String(p).replace(/^~/, homedir());
export const NPM_DIR = join(CACHE, "npm");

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
  return Bun.which(p);
}
