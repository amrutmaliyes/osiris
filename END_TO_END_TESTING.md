# End-to-end verification

Status: **BLOCKED — not verified end to end.**

The user requested full native desktop verification of feature parity, visual parity,
mouse/keyboard accessibility, fullscreen and responsive behavior. The test boundary is the
real Tauri UI through its Rust bridge and local backend; unit fixtures are supporting checks.
Production connectivity and physical DPR 2 sharpness require their own runtime verification.

## Latest execution evidence

Both native attempts exited with code 1 before any test body ran:

- `REBUILD=0 node scripts/audit-desktop.mjs`: Vite failed to listen on
  `127.0.0.1:1420` (`EPERM`), and the native embedded WebDriver was not ready before Tauri exited.
  Log: [audit-startup.log](e2e/reports/audit-startup.log).
- `npx wdio run wdio.conf.js --spec e2e/desktop-input.spec.js` with the handoff's local backend
  environment: same startup failure. Log: [keyboard-startup.log](e2e/reports/keyboard-startup.log).

There are **zero new executed E2E assertions** and **zero new screenshots/axe reports** from
these attempts. Existing screenshots and earlier parity results predate the continuation edits.
TypeScript, production builds and DOM-fixture checks do not establish E2E success.

The first native behavior test is `e2e/desktop-input.spec.js`: keyboard-open the drawer,
traverse both Tab boundaries repeatedly, Escape to close, restore opener focus, and confirm
the closed drawer is inert. It is syntax-checked but unexecuted. It does not cover the other
journeys below. Continue one journey at a time after native startup works.

## Coverage required before completion

Every row below remains pending for the current source. Report failures and untested states
separately; do not infer a pass from a screenshot being saved or a route loading.

| Area | Required observable behavior |
| --- | --- |
| Startup/authentication | Existing activation and remembered login reach Dashboard; invalid credentials, activation and device-reset error paths behave correctly in isolated test data. Do not log out the handoff account or onboard another device. |
| Navigation | Every enabled tab and drawer destination opens the intended screen; Home redirects to Explore; partner controls are covered with suitable isolated partner data. |
| Settings | Content folder selection/cancel/error paths; profile fields and logo crop/persistence; all languages including Telugu/Tamil and keyboard language selection. Restore settings after checks. |
| Online content | Toggle online, browse CBSE ENGLISH → Class 1 → English → CH_1, My Family and Me; open each available content type, navigate back and preserve expected state. Also check the Class 9 Science/Biology multipane path. |
| Offline content | Use a valid local encrypted content tree; browse Explore/Core Skills/Assessments/Overview/Digital Library, including missing/invalid folder and decryption errors. |
| Assessments | Syllabus → Class → Subject → paper; HTML/images, close/retry, empty and failed request states. |
| Quiz | Answer correct and incorrect, feedback dialogs, next/previous/completion/restart, scroll, progress recording, keyboard and nested Escape behavior. |
| PDF | Load/decrypt, previous/next and bounds, zoom and Ctrl+wheel anchoring under board zoom, window/split-pane resize, close and progress persistence, failure/retry. |
| Video | Streaming startup, seeking/ranges, pause/resume/session position, progress checkpoints, end/error/retry, native controls, quick-access resources and split-view controls. Keep known tunnel bandwidth limitations separate from player defects. |
| Quick access | Click and keyboard alternatives to dragging; category ring and resource sheet; nested focus; Escape peels one layer; hidden controls are unreachable. |
| Progress | Seeded summaries/filters/activity; horizontal wheel and arrows; normal vertical scroll; deliberate overscroll refresh and navigation-link reload; HTML download, Share/Print window and cancellation/errors. |
| Support | Raise-form validation, attachments/limits/removal, upload timeout/error/retry; ticket list/detail/status/update dot and reply state. Use isolated test data for submissions. |
| Legal/subscriptions/logs | Published and cached legal text; final lines reachable; subscriptions states; debug log save and cancel/error paths. |
| Accessibility | Axe WCAG A/AA on every screen and state; actual Tab/Shift+Tab/Enter/Space/arrows/Home/End/Escape; names, focus visibility/containment/return, wheel routing, targets and manual screen-reader review. Report contrast failures without retheming. |
| Responsive | Every screen, scrolled region, grid, overlay and viewer at 800×400, 943×410, 1024×600, 1280×720, 1366×768, 1440×900, 1600×900, 1920×1080, 2560×1440 and 3840×2160. Check clipping, overlaps, page overflow, tabs and modal scrollability. Simulated large canvases must be labeled. |
| Visual parity | Re-capture matching phone-reference states at 943×410, run `compare.py`, inspect diff images and update measured results. Respect the handoff's accepted font/tint/data/native-control differences. |
| Fullscreen/density | Launch the normal app with `npm run tauri dev`; confirm maximized startup with a visible close button and no usable minimize, F11 in both directions and windowed minimum dimensions. Check actual low/high-density screens and PDF/raster sharpness; fitted virtual canvases do not prove physical density quality. |

## Resume execution

The session must permit local TCP servers and native Tauri/WebDriver execution. The managed
sandbox currently rejects these operations; no successful runtime workaround was used.
Use the existing local backend/test activation and the environment described in `HANDOFF.md`.

From `osiris-desktop-application`, with the handoff's API URL and app secret set:

```sh
node scripts/build-e2e.mjs
npx wdio run wdio.conf.js --spec e2e/desktop-input.spec.js
node scripts/audit-desktop.mjs
```

The audit sweep records screenshots and axe findings. It is a review tool, not a complete
assertion suite, and a zero exit code alone does not establish accessibility or layout compliance.
Once the first native journey runs, add and execute the next journeys through public UI behavior,
fix observed failures, and retain screenshots/reports for each result. Re-run affected journeys
after fixes. Do not mark this document complete until the required checks have actual evidence.
