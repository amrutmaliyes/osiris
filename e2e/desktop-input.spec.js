// Native user journey: no mocked bridge, backend, focus hook or keyboard events.
// Uses the already-activated local test account. Never activates a new device or logs out.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

const artifacts = process.env.PARITY_SHOTS || './e2e/shots/input';

describe('Desktop keyboard navigation', () => {
  before(async () => {
    await browser.waitUntil(async () => (await $('nav[aria-label="Main navigation"]').isExisting()), {
      timeout: 20000,
      timeoutMsg: 'The activated test account must reach the main app before keyboard checks.',
    });
  });

  afterEach(async function () {
    mkdirSync(artifacts, { recursive: true });
    const name = this.currentTest.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    await browser.saveScreenshot(`${artifacts}/${name}-${this.currentTest.state}.png`);
  });

  it('keeps keyboard focus in the drawer and returns it to the opener on Escape', async () => {
    const opener = await $('button[aria-label="Show navigation menu"]');
    // Establish a known keyboard starting point without changing application state.
    await browser.execute(() => document.querySelector('button[aria-label="Show navigation menu"]').focus());
    await browser.keys('Enter');
    await browser.waitUntil(async () => (await opener.getAttribute('aria-expanded')) === 'true');
    const focusIsInsideDrawer = () => browser.execute(() => {
      const drawer = document.querySelector('[role="dialog"][aria-label="Navigation menu"]');
      return !!drawer && !drawer.inert && drawer.contains(document.activeElement);
    });
    await browser.waitUntil(focusIsInsideDrawer, { timeoutMsg: 'Opening the drawer must move focus into it.' });
    // More than one full traversal of the six menu buttons catches escape at either boundary.
    for (let i = 0; i < 14; i++) {
      await browser.keys('Tab');
      assert.equal(await focusIsInsideDrawer(), true, `Tab ${i + 1} moved focus behind the drawer`);
    }
    for (let i = 0; i < 14; i++) {
      await browser.keys(['Shift', 'Tab']);
      assert.equal(await focusIsInsideDrawer(), true, `Shift+Tab ${i + 1} moved focus behind the drawer`);
    }
    await browser.keys('Escape');
    await browser.waitUntil(async () => (await opener.getAttribute('aria-expanded')) === 'false');
    assert.equal(await opener.isFocused(), true, 'Escape must restore keyboard focus to the menu opener');
    assert.equal(await browser.execute(() => document.querySelector('[role="dialog"][aria-label="Navigation menu"]').inert), true,
      'The closed drawer must leave the keyboard and accessibility navigation');
  });
});
