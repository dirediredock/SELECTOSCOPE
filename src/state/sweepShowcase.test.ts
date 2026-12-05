import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Graph } from "../data/graph";

// The band reads the Select mode; the real store reads the page at load.
vi.mock("./controls", async () => {
  const { createStore } = await import("./createStore");
  return { controlsStore: createStore({ selectMode: "both" }) };
});

// The showcase is once per module's life, so each test imports it afresh.
async function load() {
  vi.resetModules();
  const sweep = await import("./sweepRun");
  const { datasetStore } = await import("./dataset");
  const { paneRowStore, setSlotType } = await import("./paneRow");
  // The line-up opens with two matrices; the showcase sweeps one at random.
  const matrices = paneRowStore.get().slots.filter((x) => x.type === "matrix").map((x) => x.slot);
  const matrix = matrices[0];
  // A new graph each time, as a dataset switch lands one.
  const land = () =>
    datasetStore.set({ graph: { edgeSource: Uint32Array.of(0), edgeTarget: Uint32Array.of(1) } as unknown as Graph });
  return { ...sweep, land, matrix, matrices, setSlotType };
}

describe("the showcase", () => {
  beforeEach(() => {
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sweeps a Matrix on the dataset the app opens on", async () => {
    const m = await load();
    m.land();
    expect(m.sweepRunStore.get()).toMatchObject({ paused: false });
    expect(m.matrices).toContain(m.sweepRunStore.get().slot);
  });

  it("picks either matrix at random", async () => {
    for (const [r, i] of [[0, 0], [0.99, 1]] as const) {
      const random = vi.spyOn(Math, "random").mockReturnValue(r);
      const m = await load();
      m.land();
      expect(m.sweepRunStore.get().slot).toBe(m.matrices[i]);
      random.mockRestore();
    }
  });

  it("opens every later dataset still", async () => {
    const m = await load();
    m.land();
    m.land();
    expect(m.sweepRunStore.get().slot).toBe(null);
  });

  it("needs a Matrix in the line-up, and is spent without one", async () => {
    const m = await load();
    m.matrices.forEach((slot) => m.setSlotType(slot, "nodelink"));
    m.land();
    expect(m.sweepRunStore.get().slot).toBe(null);
    m.setSlotType(m.matrix, "matrix");
    m.land();
    expect(m.sweepRunStore.get().slot).toBe(null);
  });
});
