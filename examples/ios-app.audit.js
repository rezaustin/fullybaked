// __NAME__ — fullybaked config for an iOS app on the Simulator. README.md#config has the full list.
// Needs Xcode and idb (brew install facebook/fb/idb-companion && pip3 install fb-idb).

export default {
  name: "__NAME__",
  platform: "ios",
  app: {
    ios: {
      bundleId: "com.example.app",          // an app already installed on the Simulator…
      // app: "build/Debug-iphonesimulator/App.app",   // …or a build to install first
      // device: "iPhone 17",               // default: the booted Simulator, else the first iPhone
    },
  },

  // The launch screen is always audited. Add screens by deep link and/or steps (taps find labels by what VoiceOver
  // reads, scrolling to them if needed):
  screens: {
    list: [
      { name: "home" },
      // { name: "settings", steps: [{ tap: "Settings" }] },
      // { name: "item", open: "myapp://items/1" },
      // { name: "search", steps: [{ tap: "Search" }, { type: "coffee" }, { wait: 800 }] },
    ],
  },
  themes: ["light", "dark"],              // the device appearance
  textSizes: ["default", "largest"],      // Dynamic Type: the default and the largest accessibility size
  waitMs: 800,                            // settle time after each screen appears
  // agent: { context: "Who uses this and for what.", docs: ["docs/design.md"] },
  // ignore: [{ check: "mobile-a11y", rule: "no-headings" }],
};
