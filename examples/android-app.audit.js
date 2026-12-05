// __NAME__ — fullybaked config for an Android app on a device or emulator. README.md#config has the full list.
// Needs the Android SDK platform-tools (adb). With nothing connected, fullybaked boots an emulator image headless.

export default {
  name: "__NAME__",
  platform: "android",
  app: {
    android: {
      package: "com.example.app",           // an app already installed…
      // apk: "app/build/outputs/apk/debug/app-debug.apk",   // …or an APK to install first
      // activity: ".MainActivity",         // default: the launcher activity
      // serial: "emulator-5554",           // default: the first connected device
      // avd: "Medium_Phone_API_37.0",      // the emulator image to boot when nothing is connected
    },
  },

  screens: {
    list: [
      { name: "home" },
      // { name: "settings", steps: [{ tap: "Settings" }] },   // taps find labels by what TalkBack reads
      // { name: "item", open: "myapp://items/1" },
    ],
  },
  themes: ["light", "dark"],              // dark theme on/off (cmd uimode night)
  textSizes: ["default", "largest"],      // font scale 1.0 and 2.0
  waitMs: 800,
  // agent: { context: "Who uses this and for what.", docs: ["docs/design.md"] },
};
