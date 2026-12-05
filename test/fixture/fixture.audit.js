// The self-test's target: test/fixture/server.js, booted by fullybaked like any app.
export default {
  name: "fixture",
  source: { path: "." },
  boot: { cmd: ["{bun}", "{repo}/server.js"], health: "/healthz" },
  screens: { list: ["/", "/good"] },
  viewports: [{ name: "phone", w: 393, h: 852, mobile: true }, { name: "desktop", w: 1280, h: 900 }],
  themes: ["light", "dark"],
  textScales: [1, 2],
  focusTabs: 6,
  // A flow that works (feedback at once) and one that's planted broken: "Save" does nothing.
  flows: [
    { name: "Continue", start: "/good", maxTaps: 1, steps: [{ tap: "Continue" }, { expect: { text: "Saved" } }] },
    { name: "Save the dashboard", start: "/", maxTaps: 1, steps: [{ tap: "Save" }, { expect: { text: "Saved", timeout: 800 } }] },
  ],
  flowViewports: ["phone"],
  sourceScan: { dirs: ["server.js"] },
};
