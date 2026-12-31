# Mobile → desktop parity

The desktop app mirrors `osiris-mobile-application` 1.19 (`feature/ui-revamp`, `6a1127d`), and is
always dark like it. Compared screen by screen on 2026-12-31 at 1280×744 CSS px against the
Android emulator (1280×800, 1× density):

| Screen group | Pixel diff vs mobile |
| --- | --- |
| Home, Explore, chapters, categories, Skills, Overview, Library, drawer | 0.8–1.5% |
| Settings / Progress / Support / Privacy / Terms | 1.4–2.2% |
| Assessments, random and manual paper, My papers | 0.3–1.5% |
| Quiz / image | 0.1–0.6% |
| PDF with pen, snapshot | 1.9–2.8% |
| Video controls / chapter ring | 1.4–4.6% (moving video) |

Diff means pixels differing by more than 40/255, with the same data on both sides and the moving
background frozen at its first frame. Text and boxes line up within a pixel or two. What is left is
glyph smoothing, Apple vs Google emoji, version number, device ID, focus rings and video frames.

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
- **Text height:** `--text-height` and `Icon.tsx` round line heights up to whole pixels as Android does.
  The bundled Roboto files have their ascent/descent set to match, so don't replace them with stock ones.
  Android draws weights 500/600 of the regular font as regular, so desktop leaves them out.
- **Dates:** both apps have the same `utils/formatDate.ts`: DD-MM-YYYY.

Synced with mobile `feature/ui-revamp` up to `6a1127d` (1.19, 2026-12-31).

## Intentional differences

- Device identity is the MAC address (mobile uses the Android ID).
- "Share" actions use desktop equivalents (save dialog, print window).
- Viewer time counts while the window is visible (mobile: while the app is in the foreground).
- The institution logo and "Remember me" credentials live in the app-private webview store
  (mobile: app files / Android keystore). Logos are downscaled to 256 px.
- Video has mobile's ExoPlayer controls, redrawn in `VideoControls.tsx`; its `›` menu adds mute and volume.
  Videos stream through `osirisvideo://` with range decryption; resume position is kept per app session.
- The image viewer has a close button (mobile relies on the hardware Back button).
- No light/dark switch on the login screen: the app is always dark.
- Mobile's TV-remote pen mode is not ported.
- Pen snapshots and paper PDFs are native code per system: tried on macOS, not yet run on Windows,
  not available on Linux.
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

## Deliberate differences from mobile

Changed for mouse users on 2026-12-31; don't "fix" these back to match the phone:
- Visible scrollbars, and an online/offline switch with a white knob. The switch is remembered between launches.
- The open folder, chapter, category and file are history steps, so Back undoes one at a time, and a
  tab reopens where it was left. Clicking the open tab goes to its root.
- Empty offline tabs have Settings and Go online buttons.
- Closing a half-written exam paper asks first.
- The Dashboard has Continue learning (opens the item at its saved position; quizzes restart) and Quick Access.
- Space plays and pauses a video.
- `TouchKeyboard.tsx`: the app's own on-screen keyboard when a text box is tapped by finger or pen. Windows hides its
  keyboard when an OPS module reports a physical one. English letters only.
- PDFs scroll from page to page like mobile, but freely instead of snapping; only pages near the screen are drawn.
- The open chapter and category are highlighted.
- A quiz's Previous and Next sit below the answers. Going back keeps the answers, so a question can't be scored twice.

`e2e/desktop-navigation.spec.js` covers these.

## Fullscreen, board scaling and desktop input

The normal Tauri window is configured to open maximized, keeping the title bar and its close
button visible; minimize and maximize are disabled. The minimum size is 800×400. F11 toggles fullscreen; repeated keydown events are ignored. The WebDriver build
opens a plain 1200×800 window so screenshots can use a controlled viewport.
Maximized startup on Windows and F11 still require a native runtime check.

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

## Checks

`npx tsc --noEmit`, `npm run build`, `cargo test --manifest-path src-tauri/Cargo.toml` and every
`scripts/check-*.mjs`. `node scripts/audit-desktop.mjs` rebuilds the e2e binary, visits the main
screens from 800×400 to 3840×2160 and saves screenshots plus axe A/AA reports under
`../parity-refs/desktop/audit`. Export the backend's `OSIRIS_APP_SECRET` first, or API calls are refused.
It records violations without failing, so read its output.

Still to try by hand: Windows (snapshots, paper PDFs, printing), fullscreen start and F11, and a
high-density screen.
