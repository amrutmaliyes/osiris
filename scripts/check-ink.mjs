// node scripts/check-ink.mjs: the pen's eraser takes what it touches and nothing else.
import assert from "node:assert";
import { eraserHits } from "../src/utils/ink.ts";

const line = { points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], color: "#000", width: 4 };
const p = (x, y) => ({ x, y });
assert(eraserHits(line, p(50, 5), p(50, 5), 10), "touching between two samples");
assert(!eraserHits(line, p(50, 20), p(50, 20), 10), "out of reach");
assert(eraserHits(line, p(50, 80), p(50, -80), 1), "a fast sweep across the line");
assert(!eraserHits(line, p(120, 80), p(120, -80), 10), "a sweep past its end");
assert(eraserHits({ ...line, points: [p(10, 10)] }, p(12, 10), p(12, 10), 3), "a dot");
console.log("ink OK");
