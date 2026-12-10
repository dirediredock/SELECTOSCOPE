import { describe, expect, it } from "vitest";
import { hopsSubtitle, shellsSubtitle, labelsSubtitle, matrixSubtitle, nodelinkSubtitle, paneSubtitle, quoteTitle, subtitleParts } from "./paneSubtitle";

describe("pane subtitles", () => {
  it("names the Labels sort", () => {
    expect(labelsSubtitle({ sort: "degree", reverse: false })).toBe("Degree");
    expect(labelsSubtitle({ sort: "degree", reverse: true })).toBe("Degree (Reversed)");
    expect(labelsSubtitle({ sort: "onion", reverse: false })).toBe("Onion");
    expect(labelsSubtitle({ sort: "onion", reverse: true })).toBe("Onion (Reversed)");
    expect(labelsSubtitle({ sort: "alpha", reverse: false })).toBe("Labels (A–Z)");
    expect(labelsSubtitle({ sort: "alpha", reverse: true })).toBe("Labels (Z–A)");
  });

  it("names the NodeLink layout's dimensions, Interactive's included", () => {
    expect(nodelinkSubtitle({ layout: "fd", live: false })).toBe("2D");
    expect(nodelinkSubtitle({ layout: "fd3d", live: false })).toBe("3D");
    expect(nodelinkSubtitle({ layout: "own2d", live: false })).toBe("2D");
    expect(nodelinkSubtitle({ layout: "own3d", live: false })).toBe("3D");
    expect(nodelinkSubtitle({ layout: "own2d", live: true })).toBe("2D (Interactive)");
    expect(nodelinkSubtitle({ layout: "own3d", live: true })).toBe("2D (Interactive)");
  });

  it("names the matrix order, then its form", () => {
    expect(matrixSubtitle({ seriation: "harm1", form: "diamond" })).toBe("Proximity - Diamond");
    expect(matrixSubtitle({ seriation: "pc1", form: "square" })).toBe("Commonality - Square");
  });

  it("names the Shells order, and grouped singletons", () => {
    expect(shellsSubtitle({ ordering: "topdown", group: false })).toBe("Barycenter");
    expect(shellsSubtitle({ ordering: "packed", group: true })).toBe("Size (Grouped)");
  });

  it("names Hops' shape order", () => {
    expect(hopsSubtitle({ measure: "reach" })).toBe("Reach");
    expect(hopsSubtitle({ measure: "skew" })).toBe("Skew");
  });

  it("splits the lead, readout, and tail into parts, each after the first with its hyphen", () => {
    expect(subtitleParts("Density", "Size (Grouped)")).toEqual(["Density", " - Size (Grouped)"]);
    expect(subtitleParts(null, "2D (Interactive)", quoteTitle("Les Misérables"))).toEqual([
      "2D (Interactive)",
      " - 'Les Misérables'",
    ]);
    expect(subtitleParts(null, "2D", quoteTitle("A - B"))).toEqual(["2D", " - 'A - B'"]);
    expect(subtitleParts(null, "Proximity - Diamond")).toEqual(["Proximity", " - Diamond"]);
    expect(subtitleParts(null, "2D", quoteTitle(""))).toEqual(["2D"]);
    expect(subtitleParts(null, "2D", quoteTitle(null))).toEqual(["2D"]);
  });

  it("gives Data none", () => {
    expect(paneSubtitle("data", "s0")).toBeNull();
  });
});
