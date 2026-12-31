// Activates the installed app and signs in, for the "sign-in" job of build-windows.yml. The app must run with
// WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222. Prints where the tab bar ends in the window.
// Uses one device slot of the test key on the live server; an admin frees it with Reset.
import assert from "node:assert/strict";

const { TEST_PRODUCT_KEY: key, TEST_USERNAME: username, TEST_PASSWORD: password, GITHUB_RUN_ID: run = Date.now(), CDP_PORT = 9222 } = process.env;
assert(key && username && password, "TEST_PRODUCT_KEY, TEST_USERNAME and TEST_PASSWORD must be set");

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (what, check, seconds = 60) => {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(500)) {
    const value = await check().catch(() => null);
    if (value) return value;
  }
  throw new Error(`Timed out: ${what}`);
};

const page = await until("the app's page", async () => (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json()).find((t) => t.type === "page"));
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let id = 0;
const waiting = new Map();
socket.onmessage = ({ data }) => { const m = JSON.parse(data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
const send = (method, params) => new Promise((resolve) => { waiting.set(++id, resolve); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = async (fn, ...args) => {
  const { result } = await send("Runtime.evaluate", { expression: `(${fn})(...${JSON.stringify(args)})`, returnByValue: true, awaitPromise: true });
  if (result?.exceptionDetails) throw new Error(`The page failed: ${result.exceptionDetails.exception?.description?.split("\n")[0]}`);
  return result?.result?.value;
};

const press = (text) => until(`button "${text}"`, () => evaluate((t) => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === t && !x.disabled); b?.click(); return !!b; }, text));
const type = async (label, text) => {
  await until(`field "${label}"`, () => evaluate((l) => { const f = [...document.querySelectorAll("label")].find((x) => x.textContent.trim() === l)?.control; f?.focus(); f?.select(); return !!f; }, label));
  await send("Input.insertText", { text });
};
const onPage = (path) => until(`the ${path} page`, async () => {
  const at = await evaluate(() => ({ path: location.pathname, problem: document.querySelector("form [role=alert]")?.textContent }));
  if (at.path !== path && at.problem) console.log(`On ${at.path}: ${at.problem}`);
  return at.path === path;
});

await press("New Activation - Sign Up");
await type("Institution Name", "Windows Build Test");
await type("Head of Institution", "Windows Build Test");
await type("Contact Number", "0000000000");
await type("Serial Key", `CI-${run}`);
await type("Activation Code", key);
await press("Activate");
await onPage("/login");
console.log("Activated");
await type("Username", username);
await type("Password", password);
await press("Sign In");
await onPage("/Dashboard");
await until("the tab bar", () => evaluate(() => !!document.querySelector('nav[aria-label="Main navigation"]')));
await wait(3000);
console.log("Signed in");

// The screenshots of a public repository are public: take the key and device id off the page.
await evaluate((secrets) => {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) for (const s of secrets) if (walk.currentNode.data.includes(s)) walk.currentNode.data = "(hidden)";
  const id = localStorage.getItem("secure:device_id"), again = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (id && again.nextNode()) if (again.currentNode.data.includes(id)) again.currentNode.data = "(hidden)";
}, [key, username, password]);
await wait(500);

const bar = await evaluate(() => {
  const nav = document.querySelector('nav[aria-label="Main navigation"]'), box = nav.getBoundingClientRect();
  const tabs = [...nav.querySelectorAll("a")].map((a) => { const r = a.getBoundingClientRect(); return { name: a.textContent.trim(), seen: a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }; });
  return { top: box.top * devicePixelRatio, bottom: box.bottom * devicePixelRatio, window: innerHeight * devicePixelRatio, tabs };
});
console.log(`Tab bar from ${bar.top} to ${bar.bottom} in a window ${bar.window} px high: ${bar.tabs.map((t) => t.name).join(", ")}`);
assert(bar.tabs.length >= 3 && bar.tabs.every((t) => t.seen), "every tab must be visible in the window");
assert(bar.bottom <= bar.window + 1, "the tab bar must end inside the window");
socket.close();
