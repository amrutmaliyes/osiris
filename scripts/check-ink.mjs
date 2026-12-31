// node scripts/check-ink.mjs: the pen's eraser takes what it touches and nothing else.
import assert from "node:assert";
import { drawStroke, eraserHits } from "../src/utils/ink.ts";

const line = { points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], color: "#000", width: 4 };
const p = (x, y) => ({ x, y });
assert(eraserHits(line, p(50, 5), p(50, 5), 10), "touching between two samples");
assert(!eraserHits(line, p(50, 20), p(50, 20), 10), "out of reach");
assert(eraserHits(line, p(50, 80), p(50, -80), 1), "a fast sweep across the line");
assert(!eraserHits(line, p(120, 80), p(120, -80), 10), "a sweep past its end");
assert(eraserHits({ ...line, points: [p(10, 10)] }, p(12, 10), p(12, 10), 3), "a dot");

// Drawn a few points at a time, as the pen moves, a stroke is the same curve as drawn in one go.
const curves = (stroke, steps) => {
  const out = [];
  let at;
  const ctx = { beginPath() {}, stroke() {}, fill() {}, arc() {}, lineTo() {}, moveTo: (...to) => { at = to; }, quadraticCurveTo: (cx, cy, ...to) => { out.push([...at, cx, cy, ...to]); at = to; } };
  let drawn = 0;
  for (const n of steps) { drawStroke(ctx, { ...stroke, points: stroke.points.slice(0, n) }, drawn); drawn = n; }
  return out;
};
const wave = { ...line, points: Array.from({ length: 10 }, (_, i) => p(i * 10, (i * 37) % 23)) };
assert.equal(curves(wave, [10]).length, 9);
assert.deepEqual(curves(wave, [1, 2, 2, 5, 6, 10]), curves(wave, [10]), "piecewise ink matches");
console.log("ink OK");
