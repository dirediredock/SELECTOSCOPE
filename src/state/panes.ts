import { TEXT } from "../controlText";

// The pane types, in the header menu's order. `native` is the item type the
// pane selects and hovers; `list` panes scroll vertically with the wheel.
// `ar` is the default width / height (styles.css `--ar`), from which Fit's
// opening row takes its proportions (PaneRow.tsx then sets Data and any
// FIT_OPENING_AR panes to their opening widths, and fits Labels in).
export const PANES = [
  { id: "data", title: "Data", native: null, list: true, ar: 1 / 3 },
  { id: "labels", title: "Labels", native: "node", list: true, ar: 1 / 3 },
  { id: "nodelink", title: "NodeLink", native: "node", list: false, ar: 1 },
  { id: "matrix", title: "Matrix", native: "edge", list: false, ar: 1 / 3 },
  { id: "shells", title: "Shells", native: "node", list: false, ar: 1 / 3 },
  { id: "hops", title: "Hops", native: "node", list: false, ar: 1 / 3 },
] as const;

export type PaneType = (typeof PANES)[number]["id"];

// The row the app opens with. Labels sits between Data and NodeLink, at the
// row's minimum width; two matrices side by side, one per order (matrixPane.ts
// opens them on Proximity and Commonality).
export const DEFAULT_LINEUP: readonly PaneType[] = ["data", "labels", "nodelink", "matrix", "matrix", "shells", "hops"];

// Fit's opening width / height for a type narrower than its `ar` gives: each
// matrix opens slim, at 0.22, and NodeLink takes the room they give up.
export const FIT_OPENING_AR: Partial<Record<PaneType, number>> = { matrix: 0.22 };

// Of that opening width, the part Hops pays instead of NodeLink, as width /
// height per slimmed pane: NodeLink opens as wide as at a 0.2 matrix, and the
// last 0.02 of each matrix comes out of Hops.
export const FIT_OPENING_FROM_HOPS = 0.02;

export const paneInfo = (type: PaneType) => PANES.find((p) => p.id === type)!;
export const paneTitle = (type: PaneType) => paneInfo(type).title;

// The widest a pane may be, as width / height. Data's rows read at portrait
// golden, and a wider list only adds empty room: the menu offers no wider
// shape, and in Fit its width stops there and the other panes take the rest.
export const MAX_AR: Partial<Record<PaneType, number>> = { data: 0.618 };

// What the header menu offers. Data is fixed at the far left: it is never
// offered, and it can only become Help (DATASET_VIEWS).
export const SWAPPABLE = PANES.filter((p) => p.id !== "data");

// What the Data slot's menu offers in place of the types: its list, or the
// Help in the same slot.
export const DATA_VIEWS = [
  { id: "list", title: "Data" },
  { id: "help", title: "Help" },
] as const;

// A slot's title: the Data slot's names what it shows.
export const slotTitle = (type: PaneType, help: boolean) =>
  type === "data" && help ? DATA_VIEWS[1].title : paneTitle(type);

// The shapes the header menu offers, as width / height. `ar` null is the
// narrowest a pane gets: the row's minimum width, whatever the height.
const MINIMUM = { ar: null, glyph: 1 / 6, label: TEXT.shapes.minimum } as const;
const PORTRAIT_GOLDEN = { ar: 0.618, glyph: 0.618, label: TEXT.shapes.portraitGolden } as const;

// In Fit: minimum, portrait golden and square.
export const FIT_SHAPES = [MINIMUM, PORTRAIT_GOLDEN, { ar: 1, glyph: 1, label: TEXT.shapes.square }] as const;

// In Scroll: minimum, tall 3:1 (the opening shape there) and portrait golden,
// the widest: a portrait window has no room for a square at full height.
export const TALL = { ar: 1 / 3, glyph: 1 / 3, label: TEXT.shapes.tall } as const;
export const SCROLL_SHAPES = [MINIMUM, TALL, PORTRAIT_GOLDEN] as const;

// A pane's opening ratio in the Scroll row: tall 3:1, but NodeLink, the row's
// centrepiece, opens at the widest, and Labels at the minimum (null), as in Fit.
export const scrollOpeningAr = (type: PaneType): number | null =>
  (type === "nodelink" ? PORTRAIT_GOLDEN : type === "labels" ? MINIMUM : TALL).ar;

// The tiles a pane's header menu offers. Data has the same three in either
// row, Scroll's (minimum, tall 3:1 where it opens, portrait golden its widest):
// a list gains nothing from a square.
export const shapesFor = (type: PaneType, fit: boolean) => (fit && type !== "data" ? FIT_SHAPES : SCROLL_SHAPES);
