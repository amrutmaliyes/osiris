# Mobile → desktop parity

The desktop app mirrors `osiris-mobile-application` (`feature/ui-revamp`, `b050800` plus its
uncommitted work). The latest completed visual review used phone refs at 943×410 CSS px.
The following measurements are historical results recorded in `HANDOFF.md`; they have **not**
been rerun after the desktop input, focus and scaling changes.

| Screen group | Last completed pixel diff vs mobile |
| --- | --- |
| Dashboard / drawer | 8.6% / 5.5% |
| Settings | 4–8% |
| Support / tickets | 4.5–10.5% |
| Progress | 1.8–7.6% |
| Terms / Privacy / Subscriptions / Login | 4.6–9.6% |
| Explore chapter list / two-pane browser | 5.9% / 8.5% |
| Core Skills communication | 5.4% |
| Quiz / PDF | 3.9–9.2% / 4.9% |

Diff means pixels differing by more than 40/255. Accepted differences include the phone's
≈0.85 font scale and display tint, animated backgrounds, different test data, the local
activation's missing partner, and WebKit's native video controls. Desktop text remains at 1.0.
The earlier 960×540 emulator measurements have been superseded by these phone references.

## How it is built

- **Copy:** mobile's locale files are copied verbatim into `src/i18n/locales` and used through i18next.
  Edit text there, or better, keep both apps in sync from one source.
- **Data:** `src/utils/database.ts` is mobile's data layer, run over an expo-sqlite-shaped facade
  (`src/platform/sqlite.ts`) backed by generic SQL commands in `src-tauri/src/bridge.rs`.
- **API:** `src/services/api.ts` keeps mobile's exports; requests go through the Rust `api_request`
  command, which adds `x-app-secret`. Build with `OSIRIS_APP_SECRET` (and optionally
  `OSIRIS_API_BASE_URL`) set at compile time.
- **Content:** decryption (AES-256-CBC, same password and format as mobile) runs in Rust; decrypted
  temp files are shown through Tauri's asset protocol and deleted on close.
- **Look:** mobile's theme values, Android's Roboto/Noto fonts and mobile's icon fonts are bundled;
  `src/input.css` gives every `div` React Native `View` layout semantics.

Synced with mobile `feature/ui-revamp` up to `b050800` plus its uncommitted log-download and progress-export work (2026-11-13).

## Intentional differences

- Device identity is the MAC address (mobile uses the Android ID).
- "Share" actions use desktop equivalents: logs are saved via a save dialog; the progress report
  opens in its own window with the system print dialog (Save as PDF).
- Viewer time counts while the window is visible (mobile: while the app is in the foreground).
- The institution logo and "Remember me" credentials live in the app-private webview store
  (mobile: app files / Android keystore). Logos are downscaled to 256 px.
- Video uses WebKit's own controls (mobile: ExoPlayer controls and its Speed/Audio menu). Videos stream
  through the `osirisvideo://` scheme with range decryption; resume position is kept per app session.
- Keyboard focus rings stay visible (mobile has none).
- Terms/Privacy scroll to their last line; on mobile the last 24 dp ("Last updated") can't be reached.
- Institution logos are center-cropped to a square (mobile lets the user adjust the crop).
- Native video progress events use desktop `<video>` position events. Board scaling is ported below.

## Visual parity check

`e2e/parity.spec.js` drives the real app from a JSON step list and saves screenshots:

```sh
node scripts/build-e2e.mjs
PARITY_SHOTS=/tmp/shots PARITY_STEPS='[{"wait":4500},{"shot":"login"}]' \
  npx wdio run wdio.conf.js --spec e2e/parity.spec.js
```

## Fullscreen, board scaling and desktop input

The normal Tauri window is configured to open fullscreen, with an 800×400 minimum when
windowed. F11 toggles fullscreen; repeated keydown events are ignored. The WebDriver build
explicitly overrides fullscreen to false so screenshots can use a controlled viewport.
Fullscreen startup and F11 still require a native runtime check.

`main.tsx` ports mobile's `BoardScale.kt`: a short side below 960 CSS px stays at scale 1;
otherwise CSS zoom is `shortSide / 720`. Layout uses `--app-w` / `--app-h` to avoid scaling
viewport units twice. PDF zoom anchoring and quick-access dragging convert pointer coordinates
back to layout pixels. PDFs render at the pane's screen width × DPR, capped at 16 million
pixels, and rerender on pane/window resize. Physical DPR 2 sharpness still needs visual QA.

`desktopInput.ts` routes plain vertical wheel input to horizontal rows, preserves vertical
scrollers and Ctrl+wheel, and supports arrow/Home/End navigation in tablists and radiogroups.
Wheel routing runs before Progress's overscroll handler; Progress ignores consumed/modified
wheel events. Clicking or keyboard-activating the Progress navigation link reloads its data.

`useDialogFocus.ts` gives the top overlay focus ownership, wraps Tab/Shift+Tab, handles Escape
callbacks and restores focus on close. Nested overlays take precedence even when React runs
child effects first. Hidden quick-access controls leave the Tab order; drawers, empty dialogs
and sheets provide a focusable fallback. Shared modals and alerts scroll within short windows.
These changes are not a WCAG conformance claim. Review against
[WCAG 2.2](https://www.w3.org/TR/WCAG22/) includes manual keyboard, focus visibility,
target-size and contrast checks beyond automated axe results. Report contrast failures without
changing the established theme.

## Current verification and remaining runtime checks

In the continuation session, TypeScript, the production frontend build, ticket checks and
`node scripts/check-desktop-input.mjs` passed. The latter exercises focus and wheel logic in
a small DOM fixture; real WebKit behavior still needs testing. Rust's decryption, range-decryption
and video-range tests passed. `remote_reads_are_windowed` could not bind its local test server
(`PermissionDenied`, `Operation not permitted`).

The e2e Rust binary rebuilt, but the harness could not start Vite on `127.0.0.1:1420` (`EPERM`);
the native WebDriver app also exited before its driver became ready. No new screenshots,
axe results, responsive results or fullscreen results were obtained in this session.

Run `node scripts/audit-desktop.mjs` in an environment that permits local servers and native
apps. It rebuilds the e2e binary, visits the main route groups at 800×400 through 3840×2160,
and saves screenshots plus axe A/AA reports under `../parity-refs/desktop/audit`. Common
Settings, drawer and export states are included. For monitor-clamped sizes the harness fits a
virtual layout canvas into the real viewport; this checks layout geometry, not physical density.
Inspect the saved reports and screenshots: the runner records violations without declaring a pass.
Additional content navigation, quiz/PDF/video states, live wheel/keyboard interactions, contrast,
and normal fullscreen startup remain manual/runtime work. Compare phone-size shots using
`../parity-refs/compare.py`, then replace the historical diff table with measured results.
