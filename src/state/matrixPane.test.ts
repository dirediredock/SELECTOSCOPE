import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Graph } from "../data/graph";

// Each test starts from the opening line-up.
async function load() {
  vi.resetModules();
  const matrix = await import("./matrixPane");
  const { paneRowStore, setSlotType } = await import("./paneRow");
  const { datasetStore } = await import("./dataset");
  const slotsOf = (type: string) => paneRowStore.get().slots.filter((x) => x.type === type).map((x) => x.slot);
  const orders = () => slotsOf("matrix").map((slot) => matrix.matrixOf(slot).seriation);
  const land = () => datasetStore.set({ graph: {} as unknown as Graph });
  return { ...matrix, setSlotType, slotsOf, orders, land };
}

describe("the matrix orders", () => {
  beforeEach(() => vi.resetModules());

  it("open the default row on Proximity, then Commonality", async () => {
    const m = await load();
    expect(m.orders()).toEqual(["harm1", "pc1"]);
  });

  it("open a new matrix on the order the row is missing", async () => {
    const m = await load();
    const [left] = m.slotsOf("matrix");
    m.setSlotType(left, "labels");
    expect(m.orders()).toEqual(["pc1"]);
    m.setSlotType(left, "matrix");
    expect(m.orders()).toEqual(["harm1", "pc1"]);
  });

  it("open a third matrix on Proximity", async () => {
    const m = await load();
    m.setSlotType(m.slotsOf("hops")[0], "matrix");
    expect(m.orders()).toEqual(["harm1", "pc1", "harm1"]);
  });

  it("reset to Proximity, then Commonality, on a dataset switch", async () => {
    const m = await load();
    const [left, right] = m.slotsOf("matrix");
    m.setSeriation(left, "pc1");
    m.setSeriation(right, "harm1");
    m.land();
    expect(m.orders()).toEqual(["harm1", "pc1"]);
  });
});
