import { scaled } from "../uiScale";

// The Fit row's width arithmetic, in px, on the panes' widths from left to
// right. The row stores shares (see state/paneRow.ts); these work in px so a
// minimum width means the same on any window.

// The narrowest a pane gets in the Fit row: its header still reads.
export const PANE_MIN_PX = scaled(120);

const sum = (w: readonly number[]) => w.reduce((a, b) => a + b, 0);

// Pane j's widest, from per-pane maximums in px (missing means none).
const cap = (max: readonly number[], j: number) => max[j] ?? Infinity;

// Each pane's share of the row, in proportion to its Scroll ratio, so Fit
// opens in the same proportions as the scrolling row.
export function sharesFromRatios(ars: readonly number[]): number[] {
  const total = sum(ars);
  return ars.map((ar) => ar / total);
}

export function toShares(w: readonly number[]): number[] {
  const total = sum(w);
  return w.map((x) => x / total);
}

// Take up to `amount` px from the panes in `order`, nearest first, none below
// `min`. Returns what was taken.
function take(w: number[], order: readonly number[], amount: number, min: number): number {
  let left = amount;
  for (const j of order) {
    if (left <= 0) break;
    const t = Math.min(left, Math.max(0, w[j] - min));
    w[j] -= t;
    left -= t;
  }
  return amount - left;
}

// The handle between panes i and i + 1, dragged dx px from where it was when
// the drag began (w0). The pane on the side the handle moves away from grows;
// the other side gives the room, nearest pane first, each down to `min`, then
// the handle stops, as it does when the growing pane reaches its `max`.
// **Why from w0:** dragging back undoes a push exactly.
export function dragHandle(
  w0: readonly number[],
  i: number,
  dx: number,
  min: number,
  max: readonly number[] = [],
): number[] {
  const w = [...w0];
  if (dx > 0) {
    const right = w.map((_, j) => j).slice(i + 1);
    w[i] += take(w, right, Math.min(dx, Math.max(0, cap(max, i) - w[i])), min);
  } else if (dx < 0) {
    const left = w.map((_, j) => j).slice(0, i + 1).reverse();
    w[i + 1] += take(w, left, Math.min(-dx, Math.max(0, cap(max, i + 1) - w[i + 1])), min);
  }
  return w;
}

// Double-click on a handle: its two panes share their room evenly, or as
// evenly as a pane's `max` allows.
export function evenPair(w0: readonly number[], i: number, max: readonly number[] = []): number[] {
  const w = [...w0];
  const room = w0[i] + w0[i + 1];
  w[i] = Math.min(room / 2, cap(max, i));
  w[i + 1] = Math.min(room - w[i], cap(max, i + 1));
  w[i] = room - w[i + 1];
  return w;
}

// Pane i at `target` px (a ratio tile in the header menu), within what the
// others' minimums leave. A pane that grows takes from every other pane in
// proportion to its room above `min`; one that shrinks gives to every other
// in proportion to its width.
export function resizeOne(w0: readonly number[], i: number, target: number, min: number): number[] {
  const w = [...w0];
  const total = sum(w0);
  const t = Math.min(total - (w0.length - 1) * min, Math.max(min, target));
  const delta = t - w0[i];
  const others = w0.map((_, j) => j).filter((j) => j !== i);
  if (delta > 0) {
    const slack = sum(others.map((j) => Math.max(0, w0[j] - min)));
    if (slack <= 0) return w;
    for (const j of others) w[j] -= (delta * Math.max(0, w0[j] - min)) / slack;
  } else if (delta < 0) {
    const rest = sum(others.map((j) => w0[j]));
    for (const j of others) w[j] -= (delta * w0[j]) / rest;
  }
  w[i] = t;
  return w;
}

// The Fit row's shares once a new pane goes in at `at`: the others had
// `shares` of `avail` px, each stopped at its widest (`max`, as the stylesheet
// stops Data, handing the rest on in proportion), and the new pane takes
// `width` px (as much of it as their room above `min` allows, never under
// `min`) plus one more gap, paid by them all in proportion to that room.
export function sharesWithNew(
  shares: readonly number[],
  at: number,
  avail: number,
  width: number,
  gap: number,
  min: number,
  max: readonly number[] = [],
): number[] {
  const w0 = capped(
    shares.map((s) => s * avail),
    max,
  );
  const slack = sum(w0.map((x) => Math.max(0, x - min)));
  const t = Math.max(min, Math.min(width, slack - gap));
  return toShares(makeRoom(w0, at, t, t + gap, [], min));
}

// Widths stopped at their widest, what they lose going to the rest in
// proportion to their widths (one pass: only Data has a widest).
function capped(w: readonly number[], max: readonly number[]): number[] {
  const over = sum(w.map((x, i) => Math.max(0, x - (max[i] ?? Infinity))));
  const free = sum(w.filter((x, i) => x <= (max[i] ?? Infinity)));
  if (over <= 0 || free <= 0) return [...w];
  return w.map((x, i) => (x > (max[i] ?? Infinity) ? max[i] : x + (over * x) / free));
}

// A new pane `width` px wide at index `at` (in the result), paid for by
// `payers` (indices into w0): `cost` px, its width plus the row's extra gap,
// comes out of them in equal parts, none below `min`, and what one can't give
// the others do. What the payers together can't give comes from every other
// pane, in proportion to its room above `min`.
export function makeRoom(
  w0: readonly number[],
  at: number,
  width: number,
  cost: number,
  payers: readonly number[],
  min: number,
): number[] {
  const w = [...w0];
  let left = cost;
  let open = payers.filter((j) => w[j] > min);
  while (left > 1e-9 && open.length) {
    const part = left / open.length;
    for (const j of open) {
      const t = Math.min(part, w[j] - min);
      w[j] -= t;
      left -= t;
    }
    open = open.filter((j) => w[j] > min + 1e-9);
  }
  if (left > 1e-9) {
    const others = w.map((_, j) => j).filter((j) => !payers.includes(j));
    const room = others.map((j) => Math.max(0, w[j] - min));
    const slack = sum(room);
    if (slack > 0) others.forEach((j, k) => (w[j] -= (Math.min(left, slack) * room[k]) / slack));
  }
  w.splice(at, 0, width);
  return w;
}
