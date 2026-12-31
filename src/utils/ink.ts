// The pen's strokes: what mobile's native AnnotationView.kt keeps and erases. No imports, so
// scripts/check-ink.mjs can test it.
export type Point = { x: number; y: number };
export type Stroke = { points: Point[]; color: string; width: number };

const distanceSquared = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x, dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.min(Math.max(((p.x - a.x) * dx + (p.y - a.y) * dy) / length, 0), 1);
  return (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2;
};

const crosses = (a: Point, b: Point, c: Point, d: Point) => {
  const dx = b.x - a.x, dy = b.y - a.y, ex = d.x - c.x, ey = d.y - c.y;
  const determinant = dx * ey - dy * ex;
  if (determinant === 0) return false;
  const x = c.x - a.x, y = c.y - a.y;
  const t = (x * ey - y * ex) / determinant, u = (x * dy - y * dx) / determinant;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
};

/** Does an eraser of this radius, swept from `from` to `to`, touch the stroke? (A fast sweep skips no line.) */
export const eraserHits = (stroke: Stroke, from: Point, to: Point, radius: number): boolean => {
  const reach = (radius + stroke.width / 2) ** 2;
  return stroke.points.some((b, i) => {
    const a = stroke.points[Math.max(0, i - 1)];
    return distanceSquared(a, from, to) <= reach || distanceSquared(b, from, to) <= reach
      || distanceSquared(from, a, b) <= reach || distanceSquared(to, a, b) <= reach || crosses(from, to, a, b);
  });
};

/** Smooth ink: curves through the midpoints between samples. */
export const drawStroke = (ctx: CanvasRenderingContext2D, { points, color, width }: Stroke) => {
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.beginPath();
  if (points.length === 1) {
    ctx.arc(points[0].x, points[0].y, width / 2, 0, Math.PI * 2);
    return ctx.fill();
  }
  ctx.lineWidth = width;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  ctx.lineTo(points[points.length - 1].x, points[points.length - 1].y);
  ctx.stroke();
};
