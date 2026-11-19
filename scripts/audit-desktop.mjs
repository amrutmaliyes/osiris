// Run from the desktop repo: node scripts/audit-desktop.mjs
// Requires permission to start local servers and launch the native Tauri app.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const sizes = [[800, 400], [943, 410], [1024, 600], [1280, 720], [1366, 768], [1440, 900], [1600, 900], [1920, 1080], [2560, 1440], [3840, 2160]];
const routes = {
  dashboard: '/Dashboard', explore: '/explore', skills: '/Skills', assessments: '/Assessments',
  progress: '/progress', overview: '/TableOfContents', library: '/DigitalLibrary',
  support: '/support', tickets: '/support-tickets', settings: '/Settings',
  terms: '/Terms', privacy: '/Privacy', subscriptions: '/Subscriptions', login: '/login',
};
const steps = [{ waitFor: 'nav[aria-label="Main navigation"]' }];
for (const viewport of sizes) {
  steps.push({ viewport });
  for (const [name, goto] of Object.entries(routes)) {
    const id = `${name}-${viewport.join('x')}`;
    steps.push({ goto }, { wait: 800 }, { audit: id }, { shot: id });
  }
}
// Common overlays and Settings states at the phone reference size.
steps.push({ viewport: [943, 410] }, { goto: '/Settings' }, { wait: 800 });
for (const tab of ['profile', 'language']) {
  steps.push({ click: `#settings-tab-${tab}` }, { wait: 300 }, { audit: `settings-${tab}` }, { shot: `settings-${tab}` });
}
steps.push({ goto: '/Dashboard' }, { wait: 500 }, { click: 'button[aria-label="Show navigation menu"]' }, { wait: 400 }, { audit: 'drawer' }, { shot: 'drawer' }, { key: 'Escape' });
steps.push({ goto: '/progress' }, { wait: 800 }, { click: 'button[aria-label="Progress report options"]' }, { wait: 400 }, { audit: 'progress-export' }, { shot: 'progress-export' }, { key: 'Escape' });
const result = spawnSync('bash', [fileURLToPath(new URL('../../parity-refs/shoot.sh', import.meta.url)), fileURLToPath(new URL('../../parity-refs/desktop/audit', import.meta.url))], {
  stdio: 'inherit', env: { ...process.env, REBUILD: process.env.REBUILD ?? '1', PARITY_STEPS: JSON.stringify(steps) },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
