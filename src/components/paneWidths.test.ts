import { describe, expect, it } from "vitest";
import { dragHandle, evenPair, makeRoom, resizeOne, sharesFromRatios, sharesWithNew, toShares } from "./paneWidths";

const total = (w: number[]) => w.reduce((a, b) => a + b, 0);

describe("sharesFromRatios", () => {
  it("keeps the ratios' proportions and sums to 1", () => {
    const s = sharesFromRatios([1 / 3, 1, 1 / 3]);
    expect(total(s)).toBeCloseTo(1);
    expect(s[1] / s[0]).toBeCloseTo(3);
  });
});

describe("toShares", () => {
  it("divides by the total", () => {
    expect(toShares([100, 300])).toEqual([0.25, 0.75]);
  });
});

describe("dragHandle", () => {
  const w0 = [200, 200, 200, 200];

  it("moves room between the two neighbours", () => {
    expect(dragHandle(w0, 1, 50, 100)).toEqual([200, 250, 150, 200]);
    expect(dragHandle(w0, 1, -50, 100)).toEqual([200, 150, 250, 200]);
  });

  it("pushes past a neighbour at its minimum, nearest first", () => {
    expect(dragHandle(w0, 0, 150, 100)).toEqual([350, 100, 150, 200]);
    expect(dragHandle(w0, 2, -150, 100)).toEqual([200, 150, 100, 350]);
  });

  it("stops when every pane on the far side is at its minimum", () => {
    const w = dragHandle(w0, 0, 1000, 100);
    expect(w).toEqual([500, 100, 100, 100]);
  });

  it("keeps the row's total", () => {
    expect(total(dragHandle(w0, 1, 123, 100))).toBeCloseTo(800);
  });

  it("undoes a push when dragged back, since it works from the start", () => {
    expect(dragHandle(w0, 0, 0, 100)).toEqual(w0);
  });
});

describe("evenPair", () => {
  it("evens the two panes and leaves the rest", () => {
    expect(evenPair([100, 300, 200], 0)).toEqual([200, 200, 200]);
  });

  it("stops a pane at its widest and gives the rest to the other", () => {
    expect(evenPair([100, 300, 200], 0, [150])).toEqual([150, 250, 200]);
    expect(evenPair([300, 100, 200], 0, [Infinity, 150])).toEqual([250, 150, 200]);
  });
});

describe("dragHandle with a widest", () => {
  const w0 = [200, 200, 200, 200];

  it("stops the growing pane at its widest", () => {
    expect(dragHandle(w0, 0, 150, 100, [260])).toEqual([260, 140, 200, 200]);
    expect(dragHandle(w0, 0, -50, 100, [260])).toEqual([150, 250, 200, 200]);
  });

  it("caps the pane that grows to the right of a handle too", () => {
    expect(dragHandle(w0, 0, -150, 100, [Infinity, 230])).toEqual([170, 230, 200, 200]);
  });

  it("leaves a pane already at its widest where it is", () => {
    expect(dragHandle([260, 200, 200], 0, 50, 100, [260])).toEqual([260, 200, 200]);
  });
});

describe("resizeOne", () => {
  it("grows a pane by taking from the others' room above the minimum", () => {
    const w = resizeOne([200, 200, 400], 0, 400, 100);
    expect(w[0]).toBe(400);
    // Room above the minimum: 100 and 300, so they give 50 and 150.
    expect(w[1]).toBeCloseTo(150);
    expect(w[2]).toBeCloseTo(250);
  });

  it("shrinks a pane by giving to the others in proportion", () => {
    const w = resizeOne([400, 100, 300], 0, 200, 100);
    expect(w[1]).toBeCloseTo(150);
    expect(w[2]).toBeCloseTo(450);
  });

  it("clamps to what the others' minimums leave", () => {
    const w = resizeOne([200, 200, 200], 0, 1000, 100);
    expect(w).toEqual([400, 100, 100]);
    expect(resizeOne([200, 200, 200], 0, 10, 100)[0]).toBe(100);
  });
});

describe("sharesWithNew", () => {
  // Three panes sharing 600 px, then a fourth at the end and one more 10 px gap.
  const shares = [0.5, 0.25, 0.25];

  it("gives the new pane its width and keeps the shares summing to 1", () => {
    const s = sharesWithNew(shares, 3, 600, 100, 10, 50);
    expect(total(s)).toBeCloseTo(1);
    expect(s[3] * 590).toBeCloseTo(100);
  });

  it("takes the cost from the others in proportion to their room above the minimum", () => {
    const w = sharesWithNew(shares, 3, 600, 100, 10, 50).map((x) => x * 590);
    // Rooms 250, 100, 100 pay 110 between them.
    expect(300 - w[0]).toBeCloseTo((110 * 250) / 450);
    expect(150 - w[1]).toBeCloseTo((110 * 100) / 450);
  });

  it("shrinks the new pane to what the others can give, never below the minimum", () => {
    // 200 px at 100 each, 40 px of room each above 60: 80 pays the gap and 70.
    const w = sharesWithNew([0.5, 0.5], 2, 200, 100, 10, 60).map((x) => x * 190);
    expect(w).toEqual([expect.closeTo(60), expect.closeTo(60), expect.closeTo(70)]);
    // A pane at its widest counts at that width, the rest going to the others.
    const c = sharesWithNew([0.3, 0.7], 2, 1000, 100, 10, 60, [200]).map((x) => x * 990);
    expect(c[2]).toBeCloseTo(100);
    expect(c[0] + c[1]).toBeCloseTo(890);
    // With no room at all it still opens at the minimum.
    const s = sharesWithNew([0.5, 0.5], 2, 120, 100, 10, 60);
    expect(s[2]).toBeCloseTo(s[0]);
  });
});

describe("makeRoom", () => {
  it("splits the cost evenly between the payers, and no one else pays", () => {
    expect(makeRoom([300, 600, 200, 200], 1, 100, 110, [0, 1], 100)).toEqual([245, 100, 545, 200, 200]);
  });

  it("has the other payer cover what one can't give", () => {
    expect(makeRoom([120, 600, 200], 1, 100, 110, [0, 1], 100)).toEqual([100, 100, 510, 200]);
  });

  it("falls back on the rest, in proportion to their room, when the payers run out", () => {
    const w = makeRoom([110, 110, 200, 300], 1, 100, 120, [0, 1], 100);
    [100, 100, 100, 500 / 3, 700 / 3].forEach((v, i) => expect(w[i]).toBeCloseTo(v));
  });

  it("keeps the row's total less the gap", () => {
    const w0 = [232, 652, 153, 153, 188, 160];
    expect(total(makeRoom(w0, 1, 108, 116.6, [0, 1], 108))).toBeCloseTo(total(w0) - 8.6);
  });
});
