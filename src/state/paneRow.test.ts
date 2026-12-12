import { beforeEach, describe, expect, it, vi } from "vitest";
import { TALL } from "./panes";

// Each test starts from the opening line-up: Data, Labels, NodeLink, two
// matrices, Shells and Hops, seven slots s0 to s6.
async function load() {
  vi.resetModules();
  const row = await import("./paneRow");
  const { interfaceStore, focus, toggleMenu } = await import("./interface");
  const { matrixOf, matrixPaneStore } = await import("./matrixPane");
  const { paneViewsStore, setView } = await import("./paneViews");
  const slots = () => row.paneRowStore.get().slots;
  const ids = () => slots().map((x) => x.slot);
  const total = () => Object.values(row.paneRowStore.get().shares ?? {}).reduce((a, b) => a + b, 0);
  return { ...row, interfaceStore, focus, toggleMenu, matrixOf, matrixPaneStore, paneViewsStore, setView, slots, ids, total };
}

beforeEach(() => vi.resetModules());

describe("adding a pane", () => {
  it("puts a new slot right of the pane whose menu adds it, waiting for its type at Tall 3:1", async () => {
    const r = await load();
    const slot = r.addSlot("s2");
    expect(slot).toBe("s7");
    expect(r.ids()).toEqual(["s0", "s1", "s2", "s7", "s3", "s4", "s5", "s6"]);
    expect(r.slots()[3]).toEqual({ slot: "s7", type: null, ar: TALL.ar });
    expect(r.pendingSlot(r.paneRowStore.get())).toBe("s7");
  });

  it("puts it right of Data, from Data's menu, and last from the last pane's", async () => {
    const r = await load();
    r.removeSlot(r.addSlot("s0")!);
    r.addSlot("s0");
    expect(r.ids()[1]).toBe("s8");
    r.removeSlot("s8");
    r.addSlot("s6");
    expect(r.ids().at(-1)).toBe("s9");
  });

  it("focuses the new slot and closes the menu", async () => {
    const r = await load();
    r.toggleMenu("s2");
    r.addSlot("s6");
    expect(r.interfaceStore.get().focused).toBe("s7");
    expect(r.interfaceStore.get().menuOpen).toBeNull();
  });

  it("lets one slot wait at a time", async () => {
    const r = await load();
    r.removeSlot("s6");
    r.addSlot("s5");
    expect(r.canAdd(r.paneRowStore.get())).toBe(false);
    expect(r.addSlot("s5")).toBeNull();
    expect(r.slots()).toHaveLength(7);
  });

  it("stops at eight slots", async () => {
    const r = await load();
    r.setSlotType(r.addSlot("s6")!, "hops");
    expect(r.slots()).toHaveLength(8);
    expect(r.canAdd(r.paneRowStore.get())).toBe(false);
    expect(r.addSlot("s6")).toBeNull();
  });

  it("never reuses a removed slot's id", async () => {
    const r = await load();
    r.removeSlot("s6");
    expect(r.addSlot("s5")).toBe("s7");
  });
});

describe("picking a type", () => {
  it("ends the wait and keeps Tall 3:1", async () => {
    const r = await load();
    const slot = r.addSlot("s6")!;
    r.setSlotType(slot, "nodelink");
    expect(r.slots().at(-1)).toEqual({ slot, type: "nodelink", ar: TALL.ar });
    expect(r.pendingSlot(r.paneRowStore.get())).toBeNull();
  });

  it("opens a new matrix with settings of its own", async () => {
    const r = await load();
    const slot = r.addSlot("s6")!;
    r.setSlotType(slot, "matrix");
    expect(r.matrixPaneStore.get().bySlot[slot]).toBeDefined();
  });
});

describe("removing a pane", () => {
  it("rescales the shares to sum to 1", async () => {
    const r = await load();
    r.setShares([0.1, 0.1, 0.3, 0.1, 0.1, 0.2, 0.1]);
    r.removeSlot("s5");
    expect(r.ids()).toEqual(["s0", "s1", "s2", "s3", "s4", "s6"]);
    expect(r.paneRowStore.get().shares!.s5).toBeUndefined();
    expect(r.total()).toBeCloseTo(1);
    // The rest keep their proportions.
    expect(r.paneRowStore.get().shares!.s2 / r.paneRowStore.get().shares!.s0).toBeCloseTo(3);
  });

  it("moves focus to the left neighbour and closes the menu", async () => {
    const r = await load();
    r.focus("s3");
    r.toggleMenu("s3");
    r.removeSlot("s3");
    expect(r.interfaceStore.get().focused).toBe("s2");
    expect(r.interfaceStore.get().menuOpen).toBeNull();
  });

  it("drops the slot's per-slot settings", async () => {
    const r = await load();
    r.setView("s3", { k: 2, tx: 0, ty: 0 });
    expect(r.matrixPaneStore.get().bySlot.s3).toBeDefined();
    r.removeSlot("s3");
    expect(r.matrixPaneStore.get().bySlot.s3).toBeUndefined();
    expect(r.paneViewsStore.get().s3).toBeUndefined();
  });

  it("removes a waiting slot, focusing the pane that added it", async () => {
    const r = await load();
    const slot = r.addSlot("s3")!;
    r.removeSlot(slot);
    expect(r.ids()).not.toContain(slot);
    expect(r.interfaceStore.get().focused).toBe("s3");
    expect(r.canAdd(r.paneRowStore.get())).toBe(true);
  });

  it("never removes Data", async () => {
    const r = await load();
    expect(r.canRemove(r.paneRowStore.get(), "s0")).toBe(false);
    r.removeSlot("s0");
    expect(r.ids()).toContain("s0");
  });

  it("never removes the last pane beside Data", async () => {
    const r = await load();
    ["s1", "s2", "s3", "s4", "s5"].forEach(r.removeSlot);
    expect(r.ids()).toEqual(["s0", "s6"]);
    expect(r.canRemove(r.paneRowStore.get(), "s6")).toBe(false);
    r.removeSlot("s6");
    expect(r.ids()).toEqual(["s0", "s6"]);
  });

  it("never counts a waiting slot as that last pane, and always removes one", async () => {
    const r = await load();
    ["s1", "s2", "s3", "s4", "s5"].forEach(r.removeSlot);
    const slot = r.addSlot("s6")!;
    expect(r.canRemove(r.paneRowStore.get(), "s6")).toBe(false);
    expect(r.canRemove(r.paneRowStore.get(), slot)).toBe(true);
  });
});
