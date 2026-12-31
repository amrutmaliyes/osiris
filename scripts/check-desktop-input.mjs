// Focus/input regression checks without starting a webview or a local server.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const listeners = new Map();
const effects = [];
let document;
class Element {
  constructor(parent = null) {
    this.parentElement = parent;
    this.children = [];
    parent?.children.push(this);
    this.tabIndex = 0;
    this.isConnected = true;
    this.scrollLeft = 0;
    this.style = { overflowX: 'visible', overflowY: 'visible' };
    this.clientWidth = this.offsetWidth = this.scrollWidth = 100;
    this.clientHeight = this.scrollHeight = 100;
    this.screenWidth = 100;
  }
  contains(node) { return node === this || this.children.some((child) => child.contains(node)); }
  querySelectorAll() { return this.children.flatMap((child) => [child, ...child.querySelectorAll()]); }
  querySelector() { return null; } // Only asked for [data-autofocus], which nothing here has.
  getClientRects() { return [{}]; }
  getBoundingClientRect() { return { width: this.screenWidth }; }
  closest() { return null; }
  focus() { document.activeElement = this; dispatch('focusin', { target: this }); }
}
const body = new Element();
document = {
  body, activeElement: body,
  addEventListener(type, fn) { listeners.set(type, [...(listeners.get(type) ?? []), fn]); },
  removeEventListener(type, fn) { listeners.set(type, (listeners.get(type) ?? []).filter((f) => f !== fn)); },
  getElementById() { return null; },
};
function dispatch(type, props) {
  const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...props };
  for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
  return event;
}
const context = vm.createContext({
  exports: {}, document, Element, innerHeight: 400,
  addEventListener: document.addEventListener,
  getComputedStyle: (el) => el.style,
  WheelEvent: { DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2 },
  require: () => ({ useRef: (current) => ({ current }), useEffect: (fn) => effects.push(fn()) }),
});
function load(path) {
  vm.runInContext(ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
}
load('src/hooks/useDialogFocus.ts');
const { useDialogFocus } = context.exports;
const opener = new Element(body);
opener.focus();
const parent = new Element(body);
parent.tabIndex = -1;
const first = new Element(parent), last = new Element(parent);
let outerClosed = 0, innerClosed = 0;
useDialogFocus({ current: parent }, true, () => outerClosed++);
assert.equal(document.activeElement, first);
last.focus();
dispatch('keydown', { key: 'Tab' });
assert.equal(document.activeElement, first, 'Tab wraps inside the dialog');
dispatch('keydown', { key: 'Tab', shiftKey: true });
assert.equal(document.activeElement, last, 'Shift+Tab wraps inside the dialog');
opener.focus();
assert.equal(document.activeElement, first, 'Programmatic background focus stays inside');
const child = new Element(parent); child.tabIndex = -1;
const childButton = new Element(child);
useDialogFocus({ current: child }, true, () => innerClosed++);
assert.equal(document.activeElement, childButton);
dispatch('keydown', { key: 'Escape' });
assert.equal(innerClosed, 1);
assert.equal(outerClosed, 0, 'Escape only dismisses the top dialog');
effects.pop()();
assert.equal(document.activeElement, first, 'Closing child restores its opener');
effects.pop()();
assert.equal(document.activeElement, opener);

// Child effects can run before parent effects in React.
childButton.focus();
useDialogFocus({ current: child }, true, () => innerClosed++);
useDialogFocus({ current: parent }, true, () => outerClosed++);
dispatch('keydown', { key: 'Escape' });
assert.equal(innerClosed, 2);
assert.equal(outerClosed, 0);
effects.pop()(); effects.pop()();
const empty = new Element(body); empty.tabIndex = -1;
useDialogFocus({ current: empty }, true, () => outerClosed++);
assert.equal(document.activeElement, empty);
assert.equal(dispatch('keydown', { key: 'Tab' }).defaultPrevented, true);
dispatch('keydown', { key: 'Escape' });
assert.equal(outerClosed, 1);
effects.pop()();

load('src/platform/desktopInput.ts');
const row = new Element(body);
row.style.overflowX = 'auto'; row.scrollWidth = 1000;
const item = new Element(row);
let wheel = dispatch('wheel', { target: item, deltaX: 0, deltaY: 40, deltaMode: 0 });
assert.equal(wheel.defaultPrevented, true); assert.equal(row.scrollLeft, 40);
row.screenWidth = 200;
dispatch('wheel', { target: item, deltaX: 0, deltaY: 40, deltaMode: 0 });
assert.equal(row.scrollLeft, 60, 'Wheel movement converts screen pixels under CSS zoom');
row.scrollLeft = 900;
wheel = dispatch('wheel', { target: item, deltaX: 0, deltaY: 40, deltaMode: 0 });
assert.equal(wheel.defaultPrevented, false, 'At row edge the page keeps its wheel');
row.scrollLeft = 0;
item.style.overflowY = 'auto'; item.scrollHeight = 300;
wheel = dispatch('wheel', { target: item, deltaX: 0, deltaY: 40, deltaMode: 0 });
assert.equal(wheel.defaultPrevented, false, 'Nested vertical scroller keeps its wheel');
item.style.overflowY = 'visible';
wheel = dispatch('wheel', { target: item, deltaX: 0, deltaY: 40, deltaMode: 0, ctrlKey: true });
assert.equal(wheel.defaultPrevented, false, 'PDF pinch/zoom remains available');
console.log('Desktop input checks passed: nested focus, Escape, focus return, empty dialogs, wheel routing and zoom.');
