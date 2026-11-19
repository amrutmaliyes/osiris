// Visual-parity driver. Runs the steps in PARITY_STEPS (JSON) against the real
// app at mobile's content viewport (PARITY_W×PARITY_H CSS px, default 943×410 =
// the phone's 942.9×410.3 dp content region) and saves screenshots to PARITY_SHOTS.
//   {"goto":"/login"} {"click":"css"} {"type":["css","text"]} {"key":"Escape"}
//   {"wait":ms} {"waitFor":"css"} {"shot":"name"} {"eval":"js"} (eval logs a non-null `return` value)
//   Add "optional": true to a click/type step to skip it when its element is absent.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const steps = JSON.parse(process.env.PARITY_STEPS || "[]");
const dir = process.env.PARITY_SHOTS || "./e2e/shots";
const W = Number(process.env.PARITY_W || 943);
const H = Number(process.env.PARITY_H || 410);

describe("Mobile parity screens", () => {
  it("captures the requested steps", async function () {
    this.timeout(600000);
    mkdirSync(dir, { recursive: true });
    await browser.waitUntil(async () => (await $("#root").isExisting()), { timeout: 20000 });
    // Size the webview to W×H CSS px whatever the window chrome is.
    await browser.setWindowSize(W, H);
    const { w, h } = await browser.execute(() => ({ w: innerWidth, h: innerHeight }));
    await browser.setWindowSize(W + (W - w), H + (H - h));
    for (const step of steps) {
      if (step.optional && !(await (await $(step.type?.[0] || step.click)).isExisting())) continue;
      if (step.viewport) {
        const [width, height] = step.viewport;
        await browser.setWindowSize(width, height);
        const actual = await browser.execute(() => ({ w: innerWidth, h: innerHeight }));
        await browser.setWindowSize(width + width - actual.w, height + height - actual.h);
        // If the monitor clamps the native window, preview the virtual canvas fitted inside it.
        // This checks layout geometry; use a real high-DPR display for raster sharpness QA.
        const viewport = await browser.execute((w, h) => {
          dispatchEvent(new Event("resize"));
          const board = Math.min(w, h) >= 960 ? Math.min(w, h) / 720 : 1;
          const fit = Math.min(1, innerWidth / w, innerHeight / h);
          const style = document.documentElement.style;
          style.zoom = String(board * fit);
          style.setProperty("--app-w", `${w / board}px`);
          style.setProperty("--app-h", `${h / board}px`);
          return { width: w, height: h, board, fit, simulated: fit < 1 };
        }, width, height);
        console.log("viewport:", JSON.stringify(viewport));
      } else if (step.audit) {
        await browser.execute(readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));
        const report = await browser.executeAsync((done) => {
          window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })
            .then((r) => done({ url: location.pathname, violations: r.violations, incomplete: r.incomplete, passes: r.passes.map((p) => p.id) }))
            .catch((e) => done({ error: String(e) }));
        });
        writeFileSync(`${dir}/audit-${step.audit}.json`, JSON.stringify(report, null, 2));
        console.log("audit:", JSON.stringify({ name: step.audit, error: report.error, violations: report.violations?.map((v) => ({ id: v.id, impact: v.impact, count: v.nodes.length })) }));
      } else if (step.goto) {
        await browser.execute((p) => { history.pushState(null, "", p); dispatchEvent(new PopStateEvent("popstate")); }, step.goto);
      } else if (step.click) {
        await (await $(step.click)).click();
      } else if (step.type) {
        const el = await $(step.type[0]);
        await el.click();
        await el.setValue(step.type[1]);
      } else if (step.key) {
        await browser.keys(step.key);
      } else if (step.wait) {
        await browser.pause(step.wait);
      } else if (step.waitFor) {
        await browser.waitUntil(async () => (await $(step.waitFor)).isExisting(), { timeout: 20000 });
      } else if (step.eval) {
        const r = await browser.execute(step.eval);
        if (r !== undefined && r !== null) console.log("eval:", JSON.stringify(r));
      } else if (step.shot) {
        await browser.saveScreenshot(`${dir}/d-${step.shot}.png`);
      }
    }
  });
});
