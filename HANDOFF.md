# Handoff: mobile → desktop parity, accessibility, responsive (2026-11-13)

Read this, then `MOBILE_FEATURE_PARITY.md` (this repo) and `../parity-refs/HARNESS.md` before doing anything.

## End-to-end follow-up (2026-11-13)

The user explicitly requires everything to be tested end to end. See
`END_TO_END_TESTING.md` for the coverage ledger and saved startup logs.
Both the audit sweep and the first native drawer keyboard journey were attempted again;
both exited before test execution because Vite cannot bind :1420 (`EPERM`) and native
WebDriver never becomes ready. Zero new E2E assertions executed. The new
`e2e/desktop-input.spec.js` is syntax-checked but NOT runtime-verified.
Do not treat the audit sweep or DOM fixtures as complete end-to-end coverage.

## Continuation status (2026-11-13)

Runtime checks are blocked by this session's sandbox, not completed. The e2e Rust binary
rebuilt successfully, but Vite cannot listen on `127.0.0.1:1420` (`EPERM`), and the embedded
WebDriver app exits before driver startup. Do not trust existing screenshots as new results.

Changes made during this continuation:
- Shared dialog focus now has a stack, document capture listeners, and focus containment.
  Nested/empty dialogs and programmatic background focus are covered by a DOM fixture test.
- Drawer/quick-access/alert containers have focusable fallbacks; hidden quick-access FABs are
  removed from the Tab order. Shared modals and alerts scroll within the window height.
- Horizontal wheel movement accounts for CSS zoom and page deltas. It is captured before
  Progress overscroll, which now ignores consumed or modified wheel events.
- PDF rendering observes pane/window resize and includes board zoom in bitmap resolution.
- E2e config explicitly disables fullscreen; F11 ignores key repeat.
- `e2e/parity.spec.js` supports `viewport` and `audit` steps. `scripts/audit-desktop.mjs`
  generates the main route/size sweep and common overlay states; it has NOT run successfully.

Checks: TypeScript, production build, ticket checks and `node scripts/check-desktop-input.mjs`
passed. Rust: 3 tests passed; `remote_reads_are_windowed` failed because its local TCP listener
is forbidden (`PermissionDenied`). The fixture checks do not replace real WebKit QA.

Next: allow local-server/native-app execution, then run `node scripts/audit-desktop.mjs` from
this repo. The e2e binary was rebuilt again after the explicit fullscreen override. Inspect reports,
compare 943×410 screenshots, test viewer/quiz/error states and actual keyboard/wheel behavior,
then test normal `npm run tauri dev` fullscreen/F11. The diff table in the parity doc is labeled
historical; update it only after measuring. No commits or test-data changes were made.

## Goal (from the user)
1. Desktop (`osiris-desktop-application`, Tauri v2 + React) has **every** feature and error path of mobile
   (`../osiris-mobile-application`, branch `feature/ui-revamp`, source of truth incl. its uncommitted work).
2. Every screen matches mobile visually — verified screenshot vs screenshot, iterate until it matches.
3. Works fully with **mouse wheel, clicks and keyboard** (WCAG 2.2 AA), not touch-only.
4. Opens **maximized** with the title bar and close button visible (no minimize; replaced fullscreen on 2026-12-31), is **responsive** at every window size and works on low- to high-density screens.

Nothing is committed in any repo. Don't commit unless the user asks.

## Status

### Done and verified
- **Feature port:** synced to mobile `b050800` plus mobile's uncommitted work. That covers Telugu/Tamil, the
  support ticket list, status badges and update dot, the Assessments Syllabus › Class › Subject drill-down with
  admin folder images, Table of Contents document tiles, debug-log download, and the Progress export menu.
  Locales are copied verbatim from mobile.
- **Audit gaps (all 16 fixed):** streaming video via the `osirisvideo://` scheme (`src-tauri/src/bridge.rs`
  `serve_video`, with range decryption and a remote block cache), mobile-style network error text, an
  internet-reachability check, a per-request `timeoutMs` (60 s for ticket upload), PDF zoom and keep-awake,
  2 MB log rotation, MKV handling, 10 s video checkpoints, square logo crop, and more.
- **Visual parity checked** for every screen with a phone ref. The remaining diff is explained below.
- **Root-cause fixes:**
  - `src/input.css`: `button { position: relative }`, so the backdrop no longer paints over buttons.
  - `src/hooks/useDeviceResetGuard.ts`: returns a stable callback. Before, the online browser reloaded every
    ~3 s and lost the user's place.
- **Backend fix:** `../osiris-backend-apis/src/v2/online-video.js` `tunnelLookup` handles `options.all`
  (Node 20+), so online content works locally.
- **Last check:** `npx tsc --noEmit` passed after the agents were stopped. `cargo test` (4 tests) and
  `node scripts/check-ticket-updates.mjs` passed in the run just before.

### Written but NOT yet verified (two agents were stopped mid-work)
- **Fullscreen:** `src-tauri/tauri.conf.json` has `"maximized": true` (minimize/maximize disabled), `minWidth` 800 and `minHeight` 400.
  F11 toggles fullscreen (`src/main.tsx`), and capabilities have `core:window:allow-set-fullscreen` and
  `allow-is-fullscreen`. `scripts/build-e2e.mjs` overrides the window to non-fullscreen for the harness.
  **The e2e binary must be rebuilt once (`REBUILD=1 ./shoot.sh`) before any harness run.**
- **Board scale:** a port of mobile `android/.../BoardScale.kt` in `src/main.tsx` `applyBoardScale()`. When the
  short side is ≥ 960 CSS px it sets `html.style.zoom = short/720` and sets `--app-w`/`--app-h` (declared in
  `src/input.css`). Viewport units have been replaced in App.tsx, TabsLayout, DecorativeBackground and
  AmbientBackdrop (grep finds none left). Pointer math under zoom must convert screen px to layout px (see the
  comment in main.tsx). That conversion has not been checked in PdfViewer ctrl+wheel anchoring, the drawer,
  popovers or the video controls.
- **Accessibility, partial:**
  - `src/platform/desktopInput.ts` (imported in main.tsx): the vertical wheel scrolls horizontal rows, and arrow
    keys move through tablists and radiogroups.
  - `src/hooks/useDialogFocus.ts`: focus trap, Escape and focus return for overlays. Check which overlays
    actually use it: Modal, drawer, export sheet, quick-access panel, viewers.
  - The agents also touched Settings, Progress, Dashboard, InfoScreens, Assessments, QuizViewer,
    ChapterQuickAccess, PdfViewer, VideoPlayer, FileViewer, file-browser/*, platform/alert.tsx and
    i18n/index.ts (probably `<html lang>`). Review the diffs for these.

## Remaining work (in order)
1. Review the unverified changes above, then `REBUILD=1 ./shoot.sh` and make sure the app still runs and logs in.
2. **Re-run visual regression at 943×410** (the phone size) on a few refs per screen group and compare with the
   baselines below. The scale and accessibility edits must not move the pixel-matched layouts.
3. **Accessibility (WCAG 2.2 AA):**
   - Inject axe-core (already a devDependency) through an eval step on every screen and state.
   - Fix violations, without visible design changes beyond focus rings.
   - Every scroller works with the wheel. No touch-only gestures (grep `onTouch`, pointer/swipe handlers).
   - Every clickable is a real button or link with `cursor:pointer` and a ≥ 24 px target.
   - Tab order makes sense, Escape closes overlays, and icon buttons have accessible names.
   - Progress pull-to-refresh is wheel-overscroll only. It needs a keyboard/click equivalent, and it must not
     fight normal scrolling.
   - Report contrast failures to the user; don't retheme.
4. **Responsive matrix:**
   - Sizes: 800×400, 943×410, 1024×600, 1280×720, 1366×768, 1440×900, 1600×900, 1920×1080, plus the
     ≥ 2560×1440 / 4K equivalents. The window can't exceed the Mac display, so simulate those by forcing zoom
     in an eval step.
   - Check every screen: nothing clipped or overlapping, no horizontal page scroll, all 8–9 tabs fit at
     800 px, modals fit and scroll, grids reflow.
   - Check that the PDF canvas and other canvases use devicePixelRatio, and that raster assets are crisp at
     DPR 2.
5. Verify fullscreen startup with a normal `npm run tauri dev` (not the e2e build) and that F11 works.
6. Update `MOBILE_FEATURE_PARITY.md`: add a section on board scale, fullscreen and the a11y layer, and refresh
   the diff table.

## Environment
- **Local backend:** `../osiris-backend-apis`, started with `npm start` on :3000. Start it if it's not
  running. App secret `osiris-internal-dev-secret`; MySQL on 3307 (`.env`).
- **Desktop activation:** activated against the local backend as **Test Lte**.
  - Key `E601199A614E4928`.
  - Login `TESTKEY1234567` / `TESTKEY1234567` (Remember me on).
  - Device row 136, device id `22:5D:DC:81:93:29`.
  - Don't log out. Recovery steps are in HARNESS.md; `goto /login` shows Login without logging out.
- **Online content:** use the header toggle. It switches the browser to online mode and goes to `/explore`.
  - Good test path: CBSE ENGLISH › Class 1 › English › CH_1, My Family and Me (quiz, video, PDF).
  - 2/3-pane path: CBSE ENGLISH › Class 9 › SCIENCE › BIOLOGY › CH_2 › Quiz.
- **Phone:** adb serial `14091JEC204378` (package `com.lattech.PowerBraveTV`). Currently disconnected.
  Only one agent may drive it at a time.
- **Disk:** the Mac has only ~9 GB free.

## Harness (`../parity-refs/`)
- `shoot.sh`: wdio run with JSON steps. It holds a mkdir lock, so it's safe to call from parallel agents. Set
  `PARITY_W`/`PARITY_H` (default 943×410) and `REBUILD=1` to rebuild Rust. TSX edits hot-reload through vite.
- `compare.py <ref> <desktop.png> [name]`: crops the phone ref, masks the overlay bubble, and prints the % of
  pixels differing > 40/255. It writes `diff/<name>-diff.png` and `diff/<name>-side.png`.
- `mobile/` holds 81 refs plus `MANIFEST.md` (how each ref was reached).
- **Selector gotchas:**
  - `button[role=tab]=X` is invalid in WebKit. Use an eval with `querySelectorAll` or an XPath.
  - Dashboard, Progress and Support scroll `#main-content .overflow-y-auto`.
  - Click buttons by text with an eval `[...document.querySelectorAll('button')].find(b => b.textContent.includes('…'))`.
    Watch for ambiguous text: "English" matches "Maharashtra English Medium".

## Baseline diffs at 943×410 (% pixels differing)
| Screen | Diff % |
| --- | --- |
| dashboard | 8.6 |
| drawer | 5.5 |
| settings | 4–8 (with a content folder set) |
| support | 4.5–10.5 |
| progress | 1.8–7.6 |
| terms/privacy/subs/login | 4.6–9.6 |
| explore-chapters-list | 5.9 |
| 2-pane | 8.5 |
| core-skills-communication | 5.4 |
| quiz | 3.9–9.2 |
| pdf | 4.9 |

**Accepted noise — don't chase it:**
- The phone uses Android font scale ≈ 0.85; desktop stays at mobile's design sizes (scale 1.0).
- The phone display tints colours (#0D2B59 shows as 21,42,86); the tokens are identical, so don't change them.
- Animated background and live numbers.
- No partner logo, tab or card: local key 194 has `partner_id` NULL.
- The refs were taken OFFLINE from the phone's `/sdcard/PowerBraveTest`; desktop is tested online, so data
  differs.
- ExoPlayer's native controls and Speed/Audio menu: desktop uses WebKit's controls.

## Decisions already made (don't relitigate)
- Desktop text stays at scale 1.0.
- Keyboard focus rings stay visible.
- Terms and Privacy keep their last line reachable. Mobile can't scroll to it; that's a mobile bug.
- Logo crop is a centre crop.
- Progress "Download" saves `.html`. "Share" and "Print" both open the print window.
- The 1% video checkpoint after a buffer stall is kept, matching mobile.
- "Real category folders not tappable in chapter view" is copied from mobile and may be a bug in both. It's
  still waiting on the user's answer.

## Test data added (local only; undo if asked)
- MySQL:
  - `support_tickets` id 5.
  - `legal_documents` rows for terms/privacy `en`. Undo with
    `DELETE FROM legal_documents WHERE language='en' AND slug IN ('terms','privacy')`.
  - New device row 136, and the `product_keys` 194 counter, from desktop onboarding.
- Desktop SQLite: progress seed rows. SQL is in `../parity-refs/progress-seed.sql`; the pre-seed backup is
  `../parity-refs/app_database.before-progress-seed.db`.
- Original desktop app data (fake seed): `../parity-refs/desktop-appdata-backup/`.

## Open items to raise with the user
- The dev-build error modal's debug box overflows a 410 px-tall window. Release builds are fine.
- The quiz feedback modal's close button shows a focus ring when it auto-focuses on open.
- On the local tunnel, video stalls when bitrate > ~400–600 KB/s. That's a backend/tunnel limit, not the player.
