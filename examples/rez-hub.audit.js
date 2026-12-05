// Rez Hub: a fresh clone of main, seeded with sample data, booted from an empty folder with a clean environment.
// Never reads a .env, secrets file or live database, and never picks the live Hub's ports.
//   bun bin/rez-audit.js examples/rez-hub.audit.js
//   bun bin/rez-audit.js examples/rez-hub.audit.js --repo=/path/to/a/worktree   (audit a branch instead of main)

export default {
  name: "Rez Hub",
  source: { git: "https://github.com/rezaustin/rez-hub.git", ref: "main", setup: [["{bun}", "install", "--frozen-lockfile"]] },
  boot: {
    seed: [["{bun}", "{repo}/scripts/seed-dev.js"]],
    cmd: ["{bun}", "{repo}/server.js"],
    env: { HUB_DB: "{work}/hub.sqlite", HUB_SECRETS_FILE: "/dev/null", HUB_NO_SYNC: "1", HUB_FEEDBACK_TO_GITHUB: "0", TZ: "America/Chicago" },
    health: "/healthz",
  },
  avoidPorts: [8800, 8801, 8846, 8897, 8899],
  signIn: { url: "/signin?as=rector", check: "!!(window.REZ && REZ.me)" },
  screens: { discover: `[...document.querySelectorAll("[data-screen]")].map(s => "#" + s.id)` },
  screenRoot: "[data-screen]:not([hidden])",
  viewports: [
    { name: "phone", w: 393, h: 852, mobile: true },
    { name: "desktop", w: 1280, h: 900, mobile: false },
  ],
  themes: ["light", "dark"],
  textScales: [1, 2],
  // The Hub's own text-size setting (rezTextScale): --text-scale plus data-text-scale for the large-text rules.
  textScaleScript: s => `(() => { const h = document.documentElement; h.style.setProperty("--text-scale", "${s}"); h.dataset.textScale = ${s} >= 1.5 ? "huge" : "large"; return true; })()`,
  tests: { cmd: ["{bun}", "test"], cwd: "{repo}", env: { TZ: "America/Chicago" } },
  routes: {
    fromSource: [{ file: "server.js", pattern: "/print/[a-z-]+(\\.pdf)?" }],
    skip: "^/(signout|signin|auth|api/|book/move|book/cancel)",
    // The sample Hub has no readings or growth data source: those routes answer 503 by design.
    infoStatus: [{ status: 503 }],
  },
  headers: { urls: ["https://hub.rezaustin.com/"] },
  impeccable: { source: ["public"] },
  lighthouse: { paths: ["/"], formFactors: ["mobile", "desktop"] },
  agent: {
    context: "Rez Hub is a phone-first staff workspace for a church (tasks, calendar, rotas, notes, chat). Staff are not technical; low load and one-tap actions matter most.",
    docs: ["docs/design-principles.md", "docs/design-system.md", "docs/design-charter.md"],
  },
  needs: { mobile: 1, links: 1 },   // store apps and print/PDF routes: weight these needs in the scout
  scoutWeekly: true,
  ignore: [],
};
