# Mobile app checklist

What a mobile audit covers, from WCAG 2.2 (as applied to native apps by W3C's mobile guidance), Apple's Human Interface
Guidelines and Material Design 3. **M** = fullybaked measures it; **R** = review the screenshots and copy; **D** = needs
the device in hand (screen reader, gestures, settings).

## Perceivable
- [M] Text contrast ≥ 4.5:1, large text (≈18 pt, or 14 pt bold) ≥ 3:1, in light and dark appearance (1.4.3).
- [R] Icons, focus indicators and control borders ≥ 3:1 against what's next to them (1.4.11).
- [M] Text scales with Dynamic Type / font scale up to the largest accessibility size without truncation, overlap
  or running off the screen (1.4.4); [R] layouts reflow (stack) instead of shrinking text.
- [R] Nothing is conveyed by colour alone: status also has a word or icon (1.4.1).
- [M] Meaningful images have a description; [R] decorative ones are hidden from the screen reader (1.1.1).
- [D] Captions for video with speech; no auto-playing audio (1.2, 1.4.2).
- [R] Works in both orientations unless one is essential (1.3.4).

## Operable
- [M] Touch targets ≥ 24×24 (2.5.8, fail) and ≥ 44×44 pt (HIG) / 48×48 dp (Material) with spacing (warn).
- [D] Every custom gesture (swipe to delete, long press, drag, pinch) has a single-tap alternative (2.5.1, 2.5.7).
- [D] No action fires on touch-down; people can slide off to cancel (2.5.2).
- [D] Reduce Motion / Remove animations is honoured; nothing flashes more than 3 times a second (2.3).
- [D] Screen-reader focus order follows the visual order; focus moves to new content (sheets, dialogs) and back
  when it closes (2.4.3).
- [D] With an external keyboard (iPad, Chromebook, Android tablets), everything is reachable and focus is visible
  (2.1.1, 2.4.7).
- [R] Timeouts warn first and can be extended (2.2.1).

## Understandable
- [M] Every control has an accessible name that matches its visible label (4.1.2, 2.5.3); [M] names aren't file or
  id strings.
- [M] Fields have labels, not just hints/placeholders (3.3.2); [D] the right keyboard per field and autofill hints.
- [R] Errors say what's wrong and how to fix it, next to the field (3.3.1, 3.3.3).
- [R] Consistent navigation and names across screens (3.2.3, 3.2.4); [M] near-duplicate names in the copy pass.
- [M] No leaked `null`/`undefined`/`%@`/`{{name}}`, placeholder copy, doubled words or "1 items".
- [R] Destructive actions confirm or can be undone (3.3.4).

## Robust
- [M] Standard controls expose their role and state (selected, checked, expanded); custom ones set traits/roles.
- [D] Works with VoiceOver, TalkBack, Voice Control / Voice Access and Switch Control.
- [M] No crashes or ANRs during the run; the app is still running at the end.

## Platform conventions
- **iOS (HIG):** navigation bar back button and edge swipe back; tab bar for top-level destinations (≤ 5); sheets
  dismiss by swipe down; system fonts or scaled custom fonts (`UIFontMetrics`); SF Symbols scale with text; respects
  safe areas; destructive actions in red with confirmation; Sign in with Apple alongside other social sign-ins.
- **Android (Material 3):** system back always works (predictive back on 14+); top app bar + navigation bar or rail;
  edge-to-edge with insets handled; dynamic colour where it fits; 48 dp targets; snackbars for undo; no iOS-style
  back chevrons.
- **Web-view apps:** everything in the web checklist still applies inside the view; the web content respects the
  system text size and dark mode; links to other sites open outside the app; no web-only patterns (hover menus,
  tiny text links) on touch.

## Performance and resilience
- [M] Cold start: Android's `TotalTime` under 5 s (vitals "excessive" threshold), aim for under 1.5 s; iOS first
  frame quickly with content soon after.
- [D] Offline and slow network: cached content shows with its age; actions queue or explain why they can't run.
- [D] Battery and data: no polling while backgrounded; large downloads ask first on cellular.

## Privacy and store review
- [D] Permission prompts only when the feature is used, with a plain purpose string; denial is handled; settings
  link to change it.
- [D] In-app account deletion if accounts can be created (App Store 5.1.1(v), Google Play policy).
- [D] Privacy labels / Data safety form match what the app collects; tracking asks first (ATT) on iOS.
- [D] A working reviewer account; no placeholder content; no references to the other platform.
