// __NAME__ — fullybaked config for a web app. Every key is optional except `url` or `boot`. README.md#config has the full list.

export default {
  name: "__NAME__",

  // Either reach an app that is already running…
  url: "__URL__",

  // …or let fullybaked boot it on a free port, from an empty folder with a clean environment:
  // source: { git: "https://github.com/you/app.git", ref: "main" },   // or { path: "../app" } (read only)
  // boot: {
  //   seed: [["{bun}", "{repo}/scripts/seed.js"]],
  //   cmd: ["{bun}", "{repo}/server.js"],
  //   env: { DATABASE: "{work}/db.sqlite" },
  //   health: "/healthz",
  // },

  // signIn: { url: "/dev-login", check: "!!document.querySelector('[data-user]')" },
  screens: { crawl: 15 },          // or { list: ["/", "/about"] } or { discover: "js expression → paths or #hashes" }
  // screenRoot: "main",            // where the visible screen lives (layout and copy look only there)
  themes: ["light", "dark"],
  textScales: [1, 2],
  // tests: { cmd: ["bun", "test"], cwd: "{repo}" },
  // headers: { urls: ["https://example.com/"] },
  // agent: { context: "Who uses this and for what.", docs: ["docs/design.md"] },
  // ignore: [{ check: "axe", rule: "region" }],
};
