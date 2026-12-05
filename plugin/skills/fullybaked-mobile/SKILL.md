---
name: fullybaked-mobile
description: Audit an iOS or Android app — native, React Native, Flutter, MAUI, or a web-view app (Capacitor, Cordova, Ionic) — with fullybaked on the iOS Simulator or an Android device/emulator, then do the manual checks no tool can (VoiceOver/TalkBack order and gestures, Reduce Motion, keyboard over fields, safe areas, rotation, offline, permission prompts, store-review rules). Use when asked to audit, QA, review the accessibility, UX or design of, or "check" a phone or tablet app, a store build, or a TestFlight/Play internal build; or before submitting to the App Store or Google Play.
---

# fullybaked for mobile apps

Two halves: the **measured** half (fullybaked runs it unattended on every screen × light/dark × default/largest text)
and the **manual** half below, which needs a person-like pass with screenshots and the screen reader. Do both; say
which findings came from which.

## 1. Set up and run

- Toolkit: `$FULLYBAKED_HOME`, else `~/Workspace/fullybaked`, else clone `https://github.com/rezaustin/fullybaked`.
- iOS: Xcode + a Simulator runtime, and idb (`brew install facebook/fb/idb-companion && pip3 install fb-idb`).
  Build for the Simulator (`xcodebuild -scheme App -sdk iphonesimulator -derivedDataPath build`), or use an
  installed bundle id.
- Android: platform-tools (`adb`) and a device with USB debugging, or an emulator image (fullybaked boots it
  headless). A debug APK (`./gradlew assembleDebug`) or an installed package.
- Config: `fullybaked init <name> ios` (or `android`) writes a starter. Add screens by deep link (`open`) and by
  `steps` that tap what the screen reader calls a control (`{ tap: "Settings" }`), type, go back or wait. If taps
  can't reach a screen, that's a finding: the control's accessible name doesn't match what's on screen.
- Run in the background: `bun <toolkit>/bin/fullybaked.js <name>.audit.js` (minutes: every screen is relaunched per
  appearance × text size). `--quick` for one appearance at default text. `--deep` adds the agent review, judged
  against [CHECKLIST.md](CHECKLIST.md).
- Another session may be driving the same Simulator or emulator. Prefer a device nobody else is using
  (`app.ios.device`, `app.android.serial`); fullybaked restores appearance and text size when it ends.

## 2. Read the measured report

`audit-out/<name>/latest/report.md`, screenshots in `shots/<screen>-<appearance>-<size>.png`, words in `copy.txt`.

- **no-name-4.1.2** (fail): a screen-reader user hears "button" and nothing else. The fix is an accessibility
  label (`accessibilityLabel`, `contentDescription`, `aria-label` in a web view), not visible text.
- **target-size-2.5.8** (fail, under 24×24) vs **target-size-platform** (warn, under 44 pt / 48 dp): enlarge the hit
  area, not the icon (`contentShape`/`hitSlop`/`TouchDelegate`/padding).
- **off-screen / truncated / overlapping at the largest text** — open the `-largest` screenshot. Text should wrap,
  not truncate; rows grow taller; horizontal layouts stack vertically at accessibility sizes.
- **contrast-1.4.3** is measured from pixels under the text's frame, so a photo or gradient behind text can confuse
  it; look at the screenshot before you report it.
- **image-unnamed** (info): decide per image — meaningful images get a label; decoration is hidden from the screen
  reader (`accessibilityHidden`, `importantForAccessibility="no"`, `alt=""`).
- **gone-at-large-text** (info): controls that left the first screen at the largest size. Fine if they scroll into
  view; a problem if a primary action is now hidden or a fixed bar covers it.
- **launch-time**: Android's own `TotalTime`; on iOS, the time until the first screen is readable. Cold start over
  5 s is a fail in Android vitals terms.

## 3. The manual half

Work through [CHECKLIST.md](CHECKLIST.md) on the device the audit used. For each item: pass, fail (with a
screenshot or an exact quote and the screen), or not applicable. The ones no tool can see:

1. **Screen reader walk** — turn VoiceOver on (Simulator: Accessibility Inspector, or Settings › Accessibility on a
   device) or TalkBack; swipe through every audited screen. The order follows the visual order; every control says
   what it is and what it does; state is spoken ("selected", "off"); nothing is read twice; custom gestures have an
   accessible alternative (actions rotor, buttons).
2. **Motion and sensory** — Reduce Motion (iOS) / Remove animations (Android): no parallax, no auto-playing motion;
   nothing conveyed by colour alone; haptics paired with something visible.
3. **Input** — the keyboard never covers the focused field or the submit button; the right keyboard type per field
   (email, number, phone); Return moves to the next field; paste works in codes; autofill works for sign-in.
4. **Layout** — safe areas (notch, Dynamic Island, home indicator, Android cutouts and gesture bar); landscape and
   iPad/tablet if supported; split screen on Android; nothing hides under a fixed header/footer.
5. **States** — offline, slow network, empty, error and loading states each say what happened and what to do next;
   pull to refresh where people expect it; nothing spins forever.
6. **Permissions and privacy** — each prompt appears only when its feature is used, with a purpose string that
   says why in plain words; refusing doesn't break the app; there's a way to change it later.
7. **Store review** — sign in with Apple when other social sign-ins exist; account deletion in the app; no links to
   outside payment for digital goods; a demo account for reviewers; privacy labels match what the app collects.

## 4. Report

Under 20 lines: the totals line, the five fixes worth doing first (impact ÷ effort; finding, screen, evidence),
the manual-pass failures, and anything that skipped or couldn't be reached. Silence a false positive in the config
(`ignore: [{ check, rule, text }]`) with a comment saying why, never by deleting the finding.
