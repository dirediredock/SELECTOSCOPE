import { createStore } from "./createStore";
import { FORMS, SERIATIONS } from "../controlOptions";
import { datasetStore } from "./dataset";
import { fitView } from "./fitRequests";
import { paneRowStore, stale } from "./paneRow";
import type { Slot, SlotId } from "./paneRow";

// The Matrix's settings, chosen in the bottom strip while it is focused.
// Each matrix slot has its own. All reset on a dataset switch, which is a
// fresh start: the row's matrices open on Proximity, Commonality, Proximity,
// ..., left to right, so the default row shows both orders side by side.

export type Seriation = (typeof SERIATIONS)[number]["id"];
export const DEFAULT_SERIATION: Seriation = "harm1";

export type Form = (typeof FORMS)[number]["id"];
export const DEFAULT_FORM: Form = "diamond";

export interface MatrixSettings {
  seriation: Seriation;
  form: Form;
}

const OPENING: MatrixSettings = { seriation: DEFAULT_SERIATION, form: DEFAULT_FORM };

type BySlot = Partial<Record<SlotId, MatrixSettings>>;

// Each matrix in the line-up, in row order, takes the next order in turn.
function opening(slots: readonly Slot[]): BySlot {
  const matrices = slots.filter((x) => x.type === "matrix");
  return Object.fromEntries(
    matrices.map((x, i) => [x.slot, { ...OPENING, seriation: SERIATIONS[i % SERIATIONS.length].id }]),
  );
}

export const matrixPaneStore = createStore<{ bySlot: BySlot }>({ bySlot: opening(paneRowStore.get().slots) });

export const matrixIn = (s: { bySlot: BySlot }, slot: SlotId) => s.bySlot[slot] ?? OPENING;
export const matrixOf = (slot: SlotId) => matrixIn(matrixPaneStore.get(), slot);

function update(slot: SlotId, patch: Partial<MatrixSettings>) {
  matrixPaneStore.set((s) => ({ bySlot: { ...s.bySlot, [slot]: { ...matrixIn(s, slot), ...patch } } }));
}

export function setSeriation(slot: SlotId, seriation: Seriation) {
  update(slot, { seriation });
}

// A new form has its own extent, so the view refits. A new ordering keeps the
// zoom and pan: the extent is the same, and orderings compare at one scale.
export function setForm(slot: SlotId, form: Form) {
  if (form === matrixOf(slot).form) return;
  update(slot, { form });
  fitView(slot);
}

datasetStore.subscribe((s, prev) => {
  if (s.graph !== prev.graph) matrixPaneStore.set({ bySlot: opening(paneRowStore.get().slots) });
});

// A slot that becomes a matrix starts from the defaults, on the order no
// other matrix in the row shows: the one missing when the row shows one, else
// Proximity. A slot that stops being a matrix, or leaves the row, drops its settings.
paneRowStore.subscribe((s, prev) => {
  const fresh = stale(s.slots, prev.slots);
  if (!fresh.length) return;
  const bySlot = { ...matrixPaneStore.get().bySlot };
  fresh.forEach((slot) => delete bySlot[slot]);
  for (const slot of fresh) {
    if (s.slots.find((x) => x.slot === slot)?.type !== "matrix") continue;
    const shown = new Set(
      s.slots.filter((x) => x.type === "matrix" && bySlot[x.slot]).map((x) => bySlot[x.slot]!.seriation),
    );
    const missing = shown.size === 1 ? SERIATIONS.find((o) => !shown.has(o.id))!.id : DEFAULT_SERIATION;
    bySlot[slot] = { ...OPENING, seriation: missing };
  }
  matrixPaneStore.set({ bySlot });
});
