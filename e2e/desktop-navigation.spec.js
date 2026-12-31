// Desktop journeys: Back steps, tabs that keep their place, unsaved papers, empty tabs, scrollbars.
// Needs the local backend and the already-activated test account (HANDOFF.md). Creates nothing.
import assert from 'node:assert/strict';

const js = (fn, ...args) => browser.execute(fn, ...args);
const url = () => js(() => decodeURIComponent(location.pathname + location.search).replace(/\+/g, ' '));
const until = (fn, msg, ...args) => browser.waitUntil(() => js(fn, ...args), { timeout: 10000, interval: 100, timeoutMsg: msg });
const press = async (name, exact = true) => {
  const find = (n, ex, click) => {
    const dialogs = [...document.querySelectorAll('[role=dialog]:not([aria-label="Navigation menu"]),[role=alertdialog]')];
    const root = dialogs.find((d) => d.matches('[role=alertdialog]')) ?? dialogs.pop() ?? document.querySelector('#main-content');
    const b = [...root.querySelectorAll('button')].find((x) => {
      const label = (x.getAttribute('aria-label') || x.innerText).trim();
      return x.offsetWidth > 0 && (ex ? label === n : label.includes(n));
    });
    if (b && click) b.click();
    return !!b;
  };
  await until(find, `No button "${name}"`, name, exact, false);
  await js(find, name, exact, true);
};
const tab = (path) => js((p) => document.querySelector(`nav[aria-label="Main navigation"] a[href^="${p}"]`).click(), path);
const back = () => js(() => history.back());
const urlIs = (want) => browser.waitUntil(async () => (await url()) === want, { timeout: 5000, interval: 100 })
  .catch(async () => assert.equal(await url(), want));
const setOnline = async (on) => {
  await js((v) => { const i = document.querySelector('header input[role=switch]'); if (i.checked !== v) i.click(); }, on);
  await until((v) => document.querySelector('header input[role=switch]').checked === v, 'switch did not change', on);
};
const inViewer = () => js(() => !!document.querySelector('[role=dialog]:not([aria-label="Navigation menu"])'));

describe('Desktop navigation', () => {
  before(async () => {
    await browser.waitUntil(async () => (await $('nav[aria-label="Main navigation"]').isExisting()), { timeout: 20000 });
    await setOnline(true);
    await tab('/explore');
  });
  after(() => setOnline(false));

  const lesson = '/explore?path=CBSE ENGLISH/Class 1/English';
  it('Back steps out of a file, category, chapter and folder, one at a time', async () => {
    for (const name of ['CBSE ENGLISH', 'Class 1', 'English']) await press(name);
    await press('My Family and Me', false);
    const marked = () => js(() => [...document.querySelectorAll('#main-content button')].filter((b) => getComputedStyle(b).boxShadow.includes('0px 0px 0px 2px')).map((b) => b.innerText).join('|'));
    assert.match(await marked(), /^[^|]*My Family and Me[^|]*$/, 'only the open chapter is highlighted');
    await press('Quiz', false);
    assert.match(await marked(), /^[^|]*My Family and Me[^|]*\|[^|]*Quiz[^|]*$/, 'the open category is highlighted too');
    const inQuiz = await url();
    assert.match(inQuiz, /&ch=.*&cat=virtual:/);
    await press('Two Little Hands');
    await browser.waitUntil(inViewer);
    await back();
    await browser.waitUntil(async () => !(await inViewer()), { timeoutMsg: 'Back must close the file' });
    assert.equal(await url(), inQuiz);
    await press('Two Little Hands');
    await until(() => [...document.querySelectorAll('[role=dialog]')].some((d) => d.innerText.includes('Question 1')), 'quiz did not open');
    assert.ok(await js(() => {
      const answers = [...document.querySelectorAll('[role=radio]')], next = [...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.includes('Next'));
      return answers.length > 0 && next.getBoundingClientRect().top >= answers.pop().getBoundingClientRect().bottom;
    }), 'Previous and Next sit below the answers');
    await browser.keys('Escape');
    await browser.waitUntil(async () => !(await inViewer()), { timeoutMsg: 'Escape must close the file' });
    await urlIs(inQuiz);
    await back(); await browser.pause(300); assert.doesNotMatch(await url(), /cat=/);
    await back(); await urlIs(lesson);
    await back(); await urlIs('/explore?path=CBSE ENGLISH/Class 1');
    await press('English');
  });

  it('a tab reopens where it was left, and the open tab returns to its root', async () => {
    await press('My Family and Me', false);
    await press('Claymation', false);
    await until(() => document.querySelector('#main-content').innerText.includes('Part 2'), 'files not listed');
    const left = await url();
    await tab('/progress'); await urlIs('/progress');
    await tab('/explore'); await urlIs(left);
    await until(() => document.querySelector('#main-content').innerText.includes('Part 2'), 'the files must be listed again');
    await tab('/explore'); await urlIs('/explore');
    await until(() => document.querySelector('#main-content').innerText.includes('CBSE HINDI'), 'the board list must show');
    const sideways = await js(() => [...document.querySelectorAll('#main-content *')].some((e) => getComputedStyle(e).overflowX === 'auto' && e.scrollWidth > e.clientWidth + 1));
    assert.equal(sideways, false, 'the board grid must fit the window');
  });

  it('long pages have a visible scrollbar and the tab bar stays on screen', async () => {
    await tab('/progress');
    await until(() => [...document.querySelectorAll('#main-content *')].some((e) => getComputedStyle(e).overflowY === 'auto' && e.scrollHeight > e.clientHeight + 50 && e.offsetWidth - e.clientWidth >= 8), 'no visible scrollbar');
    const bottom = await js(() => document.querySelector('nav[aria-label="Main navigation"]').getBoundingClientRect().bottom - innerHeight);
    assert.ok(Math.abs(bottom) <= 1, `tab bar is ${bottom}px off the window bottom`);
  });

  for (const [button, field] of [['Create random paper', 'random'], ['Create manual paper', 'manual']]) {
    it(`a half-written ${field} paper is not thrown away by Escape`, async () => {
      await tab('/Assessments');
      const input = '[role=dialog]:not([aria-label="Navigation menu"]) input';
      const alertOpen = () => js(() => !!document.querySelector('[role=alertdialog]'));
      await press(button, false);
      await (await $(input)).waitForExist();
      await browser.keys('Escape');
      await browser.waitUntil(async () => !(await inViewer()), { timeoutMsg: 'an untouched form closes at once' });
      await press(button, false);
      await (await $(input)).setValue('Draft');
      await browser.keys('Escape');
      await browser.waitUntil(alertOpen, { timeoutMsg: 'must ask first' });
      await browser.keys('Escape');
      await browser.waitUntil(async () => !(await alertOpen()));
      assert.equal(await (await $(input)).getValue(), 'Draft');
      await browser.keys('Escape');
      await press('Discard');
      await browser.waitUntil(async () => !(await inViewer()), { timeoutMsg: 'Discard must close the form' });
    });
  }

  it('an empty offline tab offers Settings and Go online', async () => {
    await setOnline(false);
    await tab('/DigitalLibrary');
    await press('Settings'); await urlIs('/Settings');
    await tab('/DigitalLibrary');
    await press('Go online'); await urlIs('/DigitalLibrary');
    assert.equal(await js(() => localStorage.getItem('secure:online_mode')), 'true');
    await until(() => document.querySelector('#main-content').innerText.includes('Choose your board'), 'online content must load in place');
  });

  const video = () => js(() => { const v = document.querySelector('video'); return v && { paused: v.paused, at: v.currentTime, focus: document.activeElement.tagName }; });
  it('Space pauses and plays a video, and the Dashboard continues it where it was left', async () => {
    await setOnline(true);
    await tab('/explore');
    for (const name of ['CBSE ENGLISH', 'Class 1', 'English']) await press(name);
    await press('My Family and Me', false);
    await press('Claymation', false);
    await press('Two Little Hands Part 2');
    await browser.waitUntil(async () => (await video())?.at > 7, { timeout: 25000, timeoutMsg: 'the video must play' });
    await browser.keys(' ');
    await browser.waitUntil(async () => (await video())?.paused, { timeoutMsg: 'Space must pause' });
    await browser.keys(' ');
    await browser.waitUntil(async () => (await video())?.paused === false, { timeoutMsg: 'Space must play again' });
    await browser.keys(' ');
    await browser.keys('Escape');
    await browser.waitUntil(async () => !(await inViewer()));
    // Restart the page to forget this session's position: the saved one must be enough.
    await js(() => { window.beforeRestart = true; setTimeout(() => location.reload()); });
    await browser.waitUntil(() => js(() => !window.beforeRestart && !!document.querySelector('nav[aria-label="Main navigation"]')).catch(() => false), { timeout: 20000 });
    await tab('/Dashboard');
    await press('Two Little Hands Part 2', false);
    await browser.waitUntil(async () => (await video())?.at > 0, { timeout: 20000, timeoutMsg: 'the video must open from the Dashboard' });
    assert.ok((await video()).at >= 5, 'must continue, not restart');
    await browser.keys('Escape');
    await urlIs('/Dashboard');
    await js(() => document.querySelector('#main-content a[href^="/Skills"]').click());
    await urlIs('/Skills');
  });

  it('a quiz keeps its answers when going back, and Next waits for an answer', async () => {
    await setOnline(true);
    await js(() => { history.pushState({}, '', '/explore?path=CBSE%20ENGLISH%2FClass%201%2FEnglish'); dispatchEvent(new PopStateEvent('popstate')); });
    await press('My Family and Me', false); await press('Quiz', false); await press('Two Little Hands');
    const quiz = () => js(() => {
      const d = [...document.querySelectorAll('[role=dialog]')].find((x) => x.querySelector('[role=radio]'));
      if (!d) return null;
      const radios = [...d.querySelectorAll('[role=radio]')], nav = (n) => [...d.querySelectorAll('button')].find((b) => b.innerText.trim().includes(n));
      return { question: d.innerText.match(/Question (\d+)/)[1], chosen: radios.findIndex((r) => r.getAttribute('aria-checked') === 'true'), locked: radios.every((r) => r.disabled),
        next: !nav('Next').disabled, nextOpacity: getComputedStyle(nav('Next')).opacity, score: d.querySelector('[aria-label^="Score"]').innerText.trim().match(/\d+$/)[0] };
    });
    const quizIs = async (want) => {
      await browser.waitUntil(async () => (await quiz())?.question === want.question, { timeout: 10000, timeoutMsg: `question ${want.question} did not show` });
      const got = await quiz();
      assert.deepEqual(got, { ...got, ...want });
    };
    await quizIs({ question: '1', chosen: -1, locked: false, next: false, nextOpacity: '0.5', score: '0' });
    await js(() => document.querySelectorAll('[role=radio]')[1].click());
    await press('Next Question');
    await quizIs({ question: '2', chosen: -1, locked: false, next: false });
    const { score } = await quiz();
    await press('Previous', false);
    await quizIs({ question: '1', chosen: 1, locked: true, next: true, nextOpacity: '1', score });
    await press('Next', false);
    await quizIs({ question: '2', chosen: -1, locked: false, next: false, score });
    await browser.keys('Escape');
    await browser.waitUntil(async () => !(await inViewer()));
  });

  it('a PDF scrolls through all its pages, and the arrows, keys and Dashboard follow', async () => {
    await setOnline(true);
    await js(() => { history.pushState({}, '', '/explore?path=CBSE%20ENGLISH%2FClass%201%2FEnglish'); dispatchEvent(new PopStateEvent('popstate')); });
    await press('My Family and Me', false); await press('Text Books', false); await press('My Family and Me');
    // What is on screen: the footer's page, and whether that page's canvas has ink on it.
    const pdf = () => js(() => {
      const d = document.querySelector('[role=dialog]:not([aria-label="Navigation menu"])');
      const [, page, total] = d?.innerText.match(/Page (\d+) of (\d+)/) ?? [];
      if (!page) return null;
      const c = d.querySelector(`canvas[aria-label="Page ${page} of ${total}"]`);
      let ink = false;
      if (c?.dataset.drawn) { const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < px.length && !ink; i += 4) ink = px[i + 3] > 0 && px[i] + px[i + 1] + px[i + 2] < 600; }
      return { page: +page, total: +total, ink, drawn: d.querySelectorAll('canvas[data-drawn]').length };
    });
    const pageIs = async (n) => {
      await browser.waitUntil(async () => { const p = await pdf(); return p?.page === n && p.ink; }, { timeout: 20000, interval: 200, timeoutMsg: `page ${n} must be drawn` })
        .catch(async (e) => { throw new Error(`${e.message}, got ${JSON.stringify(await pdf())}`); });
    };
    // Swiping: moves the page area by a part of its height, like a finger or the wheel does.
    const swipe = (screens) => js((n) => { const b = document.querySelector('canvas[data-drawn]').parentElement.parentElement; b.scrollTop += b.clientHeight * n; }, screens);
    await pageIs(1);
    const { total } = await pdf();
    assert.equal(total, 14);
    for (let i = 0; i < 40 && (await pdf()).page === 1; i++) { await swipe(0.5); await browser.pause(60); }
    await pageIs(2);
    await press('Next'); await pageIs(3);
    await press('Previous'); await pageIs(2);
    await browser.keys('ArrowRight'); await pageIs(3);
    for (let i = 0; i < 200 && (await pdf()).page < total; i++) { await swipe(0.9); await browser.pause(30); }
    await pageIs(total);
    assert.ok((await pdf()).drawn <= 6, 'far pages must be let go');
    await swipe(-200); await pageIs(1);
    for (let n = 2; n <= 5; n++) { await press('Next'); await pageIs(n); }
    await browser.keys(['Control', '=']); await browser.keys(['Control', '=']); await browser.pause(300);
    await pageIs(5);
    await browser.pause(2300); // The place is saved once a page has stayed on screen for 2 s.
    await browser.keys('Escape');
    await browser.waitUntil(async () => !(await inViewer()));
    await tab('/Dashboard');
    // Explore has a button with the same name, so wait until it is gone.
    await until(() => document.querySelector('#main-content').innerText.includes('Quick Access'), 'the Dashboard must show');
    await press('My Family and Me', false);
    await pageIs(5);
    await browser.keys('Escape');
    await browser.waitUntil(async () => !(await inViewer()));
  });

  it('tapping a text box opens the on-screen keyboard; a mouse or real typing does not keep it', async () => {
    const tap = (selector, pointerType = 'touch') => js((sel, type) => {
      const el = document.querySelector(sel);
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: type }));
      el.focus(); el.click();
    }, selector, pointerType);
    const keys = '[aria-label="On-screen keyboard"]';
    const type = (names) => js((k, list) => { for (const n of list) { const b = [...document.querySelectorAll(`${k} button`)].find((x) => x.ariaLabel === n); for (const e of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(e, { bubbles: true, pointerType: 'touch' })); } }, keys, names);
    // One at a time: React redraws the keys after Shift or ?#&.
    const typeAll = async (...names) => { for (const n of names) await type([n]); };
    const state = () => js((k) => {
      const kb = document.querySelector(k)?.getBoundingClientRect(), f = document.activeElement, r = f.getBoundingClientRect();
      return { open: !!kb, value: f.value, visible: !kb || (r.top >= 0 && r.bottom <= kb.top + 1) };
    }, keys);
    await js(() => { history.pushState({}, '', '/support'); dispatchEvent(new PopStateEvent('popstate')); });
    await press('Raise ticket', false); // the test account already has a ticket
    await until(() => !!document.querySelector('#support-description'), 'Support did not open');
    await tap('#support-description', 'mouse');
    assert.equal((await state()).open, false, 'a mouse has a real keyboard next to it');
    await tap('#support-description');
    await browser.waitUntil(async () => (await state()).open, { timeoutMsg: 'a finger must open the keyboard' });
    await typeAll('Shift', 'H', 'i', 'Space', '4', '?#&', '#', 'ABC', 'x', 'Backspace', 'Enter', 'k');
    assert.deepEqual(await state(), { open: true, value: 'Hi 4#\nk', visible: true });
    await typeAll('Close');
    await browser.waitUntil(async () => !(await state()).open, { timeoutMsg: 'the hide key must close it' });
    await tap('#support-description');
    await browser.waitUntil(async () => (await state()).open, { timeoutMsg: 'tapping again must reopen it' });
    await typeAll(...Array(7).fill('Backspace'));
    assert.equal((await state()).value, '');
    await js(() => document.activeElement.blur());
    await browser.waitUntil(async () => !(await state()).open, { timeoutMsg: 'leaving the field must close it' });
  });

  it('offline folders step back too', async function () {
    if (!process.env.OFFLINE_SAMPLE) this.skip();
    await setOnline(false);
    await tab('/explore');
    await press('Sample'); await press('Inner');
    await until(() => document.querySelector('#main-content').innerText.includes('One'), 'chapter not listed');
    assert.equal((await url()).split('dir=').length, 3);
    await back(); await browser.pause(400);
    await until(() => [...document.querySelectorAll('#main-content button')].some((b) => b.innerText.includes('Inner')), 'Back must go up one folder');
    await press('← Back');
    await until(() => [...document.querySelectorAll('#main-content button')].some((b) => b.innerText.includes('Sample')), 'the Back button must go up one folder');
  });
});
