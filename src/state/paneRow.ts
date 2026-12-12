import { createStore } from "./createStore";
import { DEFAULT_LINEUP, TALL, scrollOpeningAr } from "./panes";
import type { PaneType } from "./panes";
import { windowRowMode } from "./rowMode";
import type { RowMode } from "./rowMode";

// The line-up: which pane type sits in each slot, and at what ratio. A slot is
// one place in the row. Its id never changes, so per-pane view state (zoom,
// pan, NodeLink view, matrix seriation, ...) is keyed by slot, and two slots
// can show the same type with their own settings. The selection stays global.
//
// The row has two modes, picked by the window's shape (rowMode.ts). Fit, in a
// landscape window: the panes share the window's width, resized by dragging
// between them, and each keeps its share of the row. Scroll, in a portrait
// one: each pane is the row's height at its slot's ratio, and the row scrolls
// sideways. The shares are Fit's and the ratios Scroll's, so neither mode
// ever changes the other.
//
// The header menu adds a slot right of its own pane and removes any but
// Data's. The row holds Data and at least one other pane, and at most
// MAX_SLOTS in all. A new slot waits for its type (type null), its menu held
// open, and only one waits at a time.

export type SlotId = string;

export interface Slot {
  slot: SlotId;
  // Null while a new slot waits for its type.
  type: PaneType | null;
  // The Scroll ratio, width / height; null is the row's minimum width.
  ar: number | null;
}

export interface PaneRowState {
  slots: readonly Slot[];
  mode: RowMode;
  // Each slot's share of the Fit row, summing to 1. Null until the first
  // resize, and then the row takes its proportions from the pane types'
  // default ratios. They last the session, so Fit comes back as it was left.
  // A slot added since has none until the Fit row makes room for it
  // (PaneRow.tsx).
  shares: Readonly<Record<SlotId, number>> | null;
}

export const MAX_SLOTS = 8;

export const paneRowStore = createStore<PaneRowState>({
  slots: DEFAULT_LINEUP.map((type, i) => ({ slot: `s${i}`, type, ar: scrollOpeningAr(type) })),
  mode: windowRowMode(null),
  shares: null,
});

// Ids are never reused, so a removed slot's settings can't come back.
let nextId = DEFAULT_LINEUP.length;

export const slotOf = (slot: SlotId) => paneRowStore.get().slots.find((s) => s.slot === slot)!;
export const typeOf = (slot: SlotId) => slotOf(slot).type;

// The slot waiting for its type, if one is.
export const pendingSlot = (s: PaneRowState): SlotId | null => s.slots.find((x) => x.type === null)?.slot ?? null;

// + Add pane: while the row has room and no slot is waiting.
export const canAdd = (s: PaneRowState) => s.slots.length < MAX_SLOTS && pendingSlot(s) === null;

// Remove this pane: never Data, nor the last pane beside it with a type. A
// waiting slot always goes, and never counts as that last pane.
export const canRemove = (s: PaneRowState, slot: SlotId) => {
  const x = s.slots.find((y) => y.slot === slot);
  if (!x || x.type === "data") return false;
  return x.type === null || s.slots.filter((y) => y.type !== "data" && y.type !== null).length > 1;
};

function update(slot: SlotId, patch: Partial<Slot>) {
  paneRowStore.set((s) => ({ slots: s.slots.map((x) => (x.slot === slot ? { ...x, ...patch } : x)) }));
}

// A new type starts from its home view and default settings (fitRequests.ts,
// nodelinkPane.ts and matrixPane.ts listen here). A waiting slot takes its
// first type here, at the width it waited at.
export function setSlotType(slot: SlotId, type: PaneType) {
  if (typeOf(slot) !== type) update(slot, { type });
}

// A new slot right of `after` (the pane whose menu adds it), waiting for its
// type, at Tall 3:1 in Scroll. Fit gives it its width when it draws
// (PaneRow.tsx); interface.ts focuses it. Returns its id, or null when the
// row can't take one.
export function addSlot(after: SlotId): SlotId | null {
  const at = paneRowStore.get().slots.findIndex((x) => x.slot === after) + 1;
  if (!at || !canAdd(paneRowStore.get())) return null;
  const slot = `s${nextId++}`;
  paneRowStore.set((s) => ({ slots: [...s.slots.slice(0, at), { slot, type: null, ar: TALL.ar }, ...s.slots.slice(at)] }));
  return slot;
}

// The slot leaves the row and its share goes to the others in proportion, so
// the shares still sum to 1. Each per-slot store drops its settings
// (removed), and interface.ts moves focus to its left.
export function removeSlot(slot: SlotId) {
  if (!canRemove(paneRowStore.get(), slot)) return;
  paneRowStore.set((s) => ({ slots: s.slots.filter((x) => x.slot !== slot), shares: withoutShare(s.shares, slot) }));
}

export function withoutShare(shares: PaneRowState["shares"], slot: SlotId): PaneRowState["shares"] {
  if (!shares) return shares;
  const rest = Object.entries(shares).filter(([k]) => k !== slot);
  const total = rest.reduce((a, [, v]) => a + v, 0);
  return total > 0 ? Object.fromEntries(rest.map(([k, v]) => [k, v / total])) : null;
}

// A new Scroll ratio refits the pane, as Fit all does (fitRequests.ts).
export function setSlotAr(slot: SlotId, ar: number | null) {
  if (slotOf(slot).ar !== ar) update(slot, { ar });
}

// Follow the window's shape. A new mode refits every canvas pane (fitRequests.ts).
export function watchRowMode() {
  const onResize = () => {
    const mode = windowRowMode(paneRowStore.get().mode);
    if (mode !== paneRowStore.get().mode) paneRowStore.set({ mode });
  };
  window.addEventListener("resize", onResize);
  return () => window.removeEventListener("resize", onResize);
}

// The Fit row's shares, one per slot in line-up order.
export function setShares(shares: readonly number[]) {
  paneRowStore.set((s) => ({ shares: Object.fromEntries(s.slots.map((x, i) => [x.slot, shares[i]])) }));
}

// Slots whose type changed between two line-ups. A slot new to the line-up
// counts.
export function retyped(s: readonly Slot[], prev: readonly Slot[]): SlotId[] {
  return s.filter((x) => prev.find((p) => p.slot === x.slot)?.type !== x.type).map((x) => x.slot);
}

// Slots that left the line-up.
export function removed(s: readonly Slot[], prev: readonly Slot[]): SlotId[] {
  return prev.filter((p) => !s.some((x) => x.slot === p.slot)).map((p) => p.slot);
}

// Slots whose settings no longer apply: retyped or gone.
export const stale = (s: readonly Slot[], prev: readonly Slot[]) => [...retyped(s, prev), ...removed(s, prev)];
